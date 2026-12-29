import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RunRecord } from "../contract";
import { HubStore } from "./db";

test("conversations saved by the previous version keep their messages and an open card", () => {
  const folder = mkdtempSync(join(tmpdir(), "hub-db-"));
  const path = join(folder, "hub.sqlite");
  const old = new DatabaseSync(path);
  old.exec(`CREATE TABLE conversations (id TEXT PRIMARY KEY, title TEXT NOT NULL, updated_at TEXT NOT NULL, messages_json TEXT NOT NULL);
    CREATE TABLE runs (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, agent_id TEXT NOT NULL, started_at TEXT NOT NULL, mark TEXT, record_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ok');
    CREATE TABLE decisions (key TEXT PRIMARY KEY, run_id TEXT NOT NULL, conversation_id TEXT NOT NULL); PRAGMA user_version = 2;`);
  const run = { id: "r1", conversationId: "c1", agentId: "northdesk", route: null, status: "waiting", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [] };
  const messages = [{ id: "u", role: "user", parts: [{ type: "text", text: "Zamawiam" }] }, { id: "a", role: "assistant", metadata: { agentId: "northdesk", runId: "r1" }, parts: [{ type: "tool-requestOrder", toolCallId: "t", state: "approval-requested", input: {}, approval: { id: "x" } }] }];
  old.prepare("INSERT INTO conversations VALUES ('c1', 'T', '2026-12-29', ?)").run(JSON.stringify(messages));
  old.prepare("INSERT INTO runs VALUES (?, 'c1', 'northdesk', '2026-12-29', 'good', ?, 'waiting')").run("r1", JSON.stringify(run));
  old.prepare("INSERT INTO runs VALUES (?, 'c1', 'northdesk', '2026-12-29', NULL, ?, 'waiting')").run("lost", JSON.stringify({ ...run, id: "lost" }));
  old.close();
  const store = new HubStore(path);
  expect(store.messages("c1")).toEqual(messages as never);
  expect(store.run("lost")!.status).toBe("ok");
  store.decide({ ...run, id: "r2", messageId: "a", decides: true, status: "queued" } as never, "x", true);
  expect(store.run("r1")).toMatchObject({ status: "ok", mark: "good" });
  expect(store.active("c1").map((r) => r.id)).toEqual(["r2"]);
  rmSync(folder, { recursive: true, force: true });
});

test("a bad answer stays on the list to fix until it is fixed, and a changed mark forgets the reason", () => {
  const store = new HubStore(":memory:");
  const run = { id: "r1", conversationId: "c1", messageId: "a", agentId: "northdesk", route: null, status: "queued", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [] } as never;
  store.ask(run, { id: "u", role: "user", parts: [{ type: "text", text: "papier" }] }, "T", "ola");
  store.review("r1", { reason: "za wcześnie" });
  expect(store.run("r1")!.review).toBeUndefined();
  store.mark("r1", "bad");
  store.review("r1", { reason: "pominął ilość" });
  store.mark("r1", "bad");
  store.review("r1", { caseAt: "dziś" });
  expect(store.toFix().map((r) => r.review)).toEqual([{ reason: "pominął ilość", caseAt: "dziś" }]);
  expect(store.fixed("r1")).toBe(true);
  expect(store.toFix()).toEqual([]);
  store.mark("r1", "good");
  expect(store.run("r1")!.review).toBeUndefined();
  expect(store.fixed("r1")).toBe(false);
});

test("a conversation belongs to who began it, also when somebody else sends its id", () => {
  const store = new HubStore(":memory:");
  const ask = (id: string, owner: string) => store.ask({ id, conversationId: "c1", messageId: `a${id}`, agentId: "northdesk", route: null, status: "queued", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [] }, { id: `q${id}`, role: "user", parts: [] }, "T", owner);
  ask("r1", "ola");
  expect(() => ask("r2", "jan")).toThrow("Nie ma takiej rozmowy.");
  expect(store.messages("c1")).toHaveLength(2);
  expect([store.conversations("ola").length, store.conversations("jan").length]).toEqual([1, 0]);
  expect([store.runs({ owner: "ola" }).length, store.runs({ owner: "jan" }).length, store.activeOf("jan").length]).toEqual([1, 0, 0]);
  expect(() => store.mustOwn("c1", "jan")).toThrow("Nie ma takiej rozmowy.");
  expect(() => store.mustOwn("c1", "ola")).not.toThrow();
});

test("a guest's work goes to their account, and what is older than accounts goes to an admin only", () => {
  const folder = mkdtempSync(join(tmpdir(), "hub-db-"));
  const path = join(folder, "hub.sqlite");
  const store = new HubStore(path);
  const ask = (n: string) => store.ask({ id: n, conversationId: n, messageId: `a${n}`, agentId: "hub", route: null, status: "ok", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [] }, { id: `q${n}`, role: "user", parts: [] }, "T", "guest-1");
  ask("new"); ask("old");
  const raw = new DatabaseSync(path);
  raw.exec("UPDATE conversations SET owner = NULL WHERE id = 'old'");
  raw.close();
  store.adopt({ id: "ola", role: "user", guests: ["guest-1", "guest-2"] });
  expect([store.ownerOf("new"), store.ownerOf("old")]).toEqual(["ola", null]);
  store.adopt({ id: "boss", role: "admin", guests: [] });
  expect([store.ownerOf("new"), store.ownerOf("old")]).toEqual(["ola", "boss"]);
  rmSync(folder, { recursive: true, force: true });
});

test("an answer and the end of its task are saved together or not at all", () => {
  const store = new HubStore(":memory:");
  const run = { id: "r1", conversationId: "c1", messageId: "a", agentId: "northdesk", route: null, status: "queued", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [] } as never as RunRecord;
  store.ask(run, { id: "u", role: "user", parts: [{ type: "text", text: "papier" }] }, "T", "ola");
  const answer = { ...store.message("c1", "a")!, parts: [{ type: "text" as const, text: "Mamy papier." }] };
  expect(() => store.finish({ ...run, status: "ok", ms: 1n as never }, answer)).toThrow();
  expect(store.talk("c1")).toMatchObject({ messages: [{ id: "u" }, { id: "a", parts: [] }], runs: [{ id: "r1" }] });
  store.finish({ ...run, status: "ok" }, answer);
  expect(store.talk("c1")).toEqual({ messages: [expect.objectContaining({ id: "u" }), answer], runs: [] });
  expect(store.talk("none")).toBeNull();
});
