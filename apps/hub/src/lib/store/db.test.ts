import { expect, test } from "bun:test";
import type { HubMessage, RunRecord } from "../contract";
import { openDatabase } from "database";
import { testDatabase } from "database/testing";
import { emptyStore, hubDatabase } from "../../testing/store";
import { HubStore, MIGRATIONS, openHubDatabase } from "./db";

test("a bad answer stays on the list to fix until it is fixed, and a changed mark forgets the reason", async () => {
  const store = await emptyStore();
  const run = { id: "r1", conversationId: "c1", messageId: "a", agentId: "northdesk", route: null, status: "queued", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [] } as never;
  await store.ask(run, { id: "u", role: "user", parts: [{ type: "text", text: "papier" }] }, "T", "ola");
  await store.review("r1", { reason: "za wcześnie" });
  expect((await store.run("r1"))!.review).toBeUndefined();
  await store.mark("r1", "bad");
  await store.review("r1", { reason: "pominął ilość" });
  await store.mark("r1", "bad");
  await store.review("r1", { caseAt: "dziś" });
  expect((await store.toFix()).map((r) => r.review)).toEqual([{ reason: "pominął ilość", caseAt: "dziś" }]);
  expect(await store.fixed("r1")).toBe(true);
  expect(await store.toFix()).toEqual([]);
  await store.mark("r1", "good");
  expect((await store.run("r1"))!.review).toBeUndefined();
  expect(await store.fixed("r1")).toBe(false);
});

test("a conversation belongs to who began it, also when somebody else sends its id", async () => {
  const store = await emptyStore();
  const ask = (id: string, owner: string) => store.ask({ id, conversationId: "c1", messageId: `a${id}`, agentId: "northdesk", route: null, status: "queued", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [] }, { id: `q${id}`, role: "user", parts: [] }, "T", owner);
  await ask("r1", "ola");
  await expect(ask("r2", "jan")).rejects.toThrow("Nie ma takiej rozmowy.");
  expect(await store.messages("c1")).toHaveLength(2);
  expect([(await store.conversations("ola")).length, (await store.conversations("jan")).length]).toEqual([1, 0]);
  expect([(await store.runs({ owner: "ola" })).length, (await store.runs({ owner: "jan" })).length, (await store.activeOf("jan")).length]).toEqual([1, 0, 0]);
  await expect(store.mustOwn("c1", "jan")).rejects.toThrow("Nie ma takiej rozmowy.");
  await store.mustOwn("c1", "ola");
});

test("a guest's work goes to their account, and what is older than accounts goes to an admin only", async () => {
  const store = await emptyStore();
  const ask = (n: string) => store.ask({ id: n, conversationId: n, messageId: `a${n}`, agentId: "hub", route: null, status: "ok", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [] }, { id: `q${n}`, role: "user", parts: [] }, "T", "guest-1");
  await ask("new"); await ask("old");
  await (await hubDatabase()).run("UPDATE conversations SET owner = NULL WHERE id = 'old'");
  await store.adopt({ id: "ola", role: "user", guests: ["guest-1", "guest-2"] });
  expect([await store.ownerOf("new"), await store.ownerOf("old")]).toEqual(["ola", null]);
  await store.adopt({ id: "boss", role: "admin", guests: [] });
  expect([await store.ownerOf("new"), await store.ownerOf("old")]).toEqual(["ola", "boss"]);
});

const question = (n: string, conversationId = "c1", rest: Partial<RunRecord> = {}): [RunRecord, HubMessage, string, string] => [
  { id: n, conversationId, messageId: `a${n}`, agentId: "northdesk", route: { decision: "stay", agentId: "northdesk", by: "rule", reason: "", ms: 0 }, status: "queued", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [], ...rest },
  { id: `q${n}`, role: "user", parts: [] }, "T", "ola",
];

test("messages sent at the same moment to one new conversation all find their own place", async () => {
  const store = await emptyStore();
  await Promise.all(Array.from({ length: 12 }, (_, i) => store.ask(...question(`r${i}`))));
  const messages = (await store.messages("c1"))!;
  expect(messages).toHaveLength(24);
  for (let i = 0; i < 24; i += 2) expect([messages[i]!.role, messages[i + 1]!.id]).toEqual(["user", messages[i]!.id.replace("q", "a")]);
});

test("many clicks on one card make one decision", async () => {
  const store = await emptyStore();
  const [run] = question("r1");
  await store.ask(...question("r1"));
  const card = { ...(await store.message("c1", "ar1"))!, parts: [{ type: "tool-requestOrder", toolCallId: "t", state: "approval-requested", input: { z: 1, a: 2 }, approval: { id: "x" } }] } as unknown as HubMessage;
  await store.finish({ ...run, status: "waiting" }, card);
  const clicks = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => store.decide({ ...run, id: `d${i}`, decides: true }, "x", i % 2 === 0)));
  expect(clicks.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(await store.active("c1")).toHaveLength(1);
  // An agent may sign what it asked for, so the fields keep their order.
  expect(JSON.stringify((await store.message("c1", "ar1"))!.parts[0])).toContain('"input":{"z":1,"a":2}');
});

test("a card whose answer does not wait any more takes no decision, also one saved before failed answers closed their cards", async () => {
  const store = await emptyStore();
  const [run] = question("r1");
  await store.ask(...question("r1"));
  await store.finish({ ...run, status: "error" }, null);
  await store.saveMessage("c1", { ...(await store.message("c1", "ar1"))!, parts: [{ type: "tool-requestOrder", toolCallId: "t", state: "approval-requested", input: {}, approval: { id: "x" } }] } as unknown as HubMessage);
  await expect(store.decide({ ...run, id: "d1", decides: true }, "x", true)).rejects.toThrow("nie czeka już");
  expect(await store.active("c1")).toHaveLength(0);
});

test("of two tasks that ask for the same agent at once only one goes in, and the other follows it", async () => {
  const store = await emptyStore();
  const runs = ["r1", "r2"].map((n) => question(n));
  for (const one of runs) await store.ask(...one);
  expect(await Promise.all([store.claim("r1"), store.claim("r1"), store.claim("r2")]).then((all) => all.filter(Boolean))).toHaveLength(2);
  const entries = await Promise.all(runs.map(([run]) => store.enter(run)));
  expect(entries.filter((e) => e === "go").length).toBeLessThanOrEqual(1);
  const order: string[] = [];
  for (let i = 0; i < 4 && order.length < 2; i++) {
    for (const [run] of runs) if ((await store.run(run.id))!.status === "running") { order.push(run.id); await store.finish({ ...run, status: "ok" }, null); }
    for (const id of await store.release("c1")) if (await store.claim(id)) await store.enter(runs.find(([run]) => run.id === id)![0]);
  }
  expect(order.toSorted()).toEqual(["r1", "r2"]);
});

test("work in one conversation does not wait for another", async () => {
  const store = await emptyStore();
  await store.ask(...question("r1", "busy"));
  await (await hubDatabase()).together(async () => {
    expect(await Promise.race([store.ask(...question("r2", "free")).then(() => "done"), Bun.sleep(2000).then(() => "held up")])).toBe("done");
  }, { lock: "conversation:busy" });
});

test("an answer and the end of its task are saved together or not at all", async () => {
  const store = await emptyStore();
  const run = { id: "r1", conversationId: "c1", messageId: "a", agentId: "northdesk", route: null, status: "queued", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [] } as never as RunRecord;
  await store.ask(run, { id: "u", role: "user", parts: [{ type: "text", text: "papier" }] }, "T", "ola");
  const answer = { ...(await store.message("c1", "a"))!, parts: [{ type: "text" as const, text: "Mamy papier." }] };
  await expect(store.finish({ ...run, status: "ok", ms: 1n as never }, answer)).rejects.toThrow();
  expect(await store.talk("c1")).toMatchObject({ messages: [{ id: "u" }, { id: "a", parts: [] }], runs: [{ id: "r1" }] });
  await store.finish({ ...run, status: "ok" }, answer);
  expect(await store.talk("c1")).toEqual({ messages: [expect.objectContaining({ id: "u" }), answer], runs: [] });
  expect(await store.talk("none")).toBeNull();
});

test("a conversation is in the list of each agent that answered in it, and of no other", async () => {
  const store = await emptyStore();
  const listed = async (...asked: Parameters<typeof store.conversations>) => (await store.conversations(...asked)).map(({ id }) => id).sort();
  const invoices = { agentId: "invoices" } as const;
  await store.ask(...question("r1", "mixed"));
  await store.ask(...question("r2", "mixed", invoices));
  await store.ask(...question("r3", "orders"));
  const unknown = { ...question("r4", "chosen")[0], agentId: "hub", route: null } as RunRecord;
  await store.ask(unknown, { id: "q", role: "user", parts: [] }, "T", "ola");
  expect(await listed("ola", "invoices")).toEqual(["mixed"]);
  await store.saveRun({ ...unknown, ...invoices });
  await store.saveRun({ ...unknown, ...invoices });
  expect(await listed("ola", "invoices")).toEqual(["chosen", "mixed"]);
  expect(await listed("ola", "northdesk")).toEqual(["mixed", "orders"]);
  expect(await listed("ola")).toEqual(["chosen", "mixed", "orders"]);
  expect(await listed("jan", "invoices")).toEqual([]);
  expect((await store.conversations("ola")).find(({ id }) => id === "chosen")!.agents).toEqual(["invoices"]);
});

test("conversations from before get their agents from their answers, and nothing else of them changes", async () => {
  const url = await testDatabase();
  const old = openDatabase({ schema: "hub", migrations: MIGRATIONS.slice(0, 3), url });
  const talk = (id: string) => old.run("INSERT INTO conversations VALUES ($1, 'T', '2026-12-01T10:00:00Z', 'ola')", [id]);
  const run = (id: string, conversation: string, agent: string, status = "ok") => old.run("INSERT INTO runs (id, conversation_id, agent_id, started_at, status, place, record) VALUES ($1, $2, $3, now(), $4, 1, '{}')", [id, conversation, agent, status]);
  for (const id of ["mixed", "asked", "failed", "continued", "empty", "wordless"]) await talk(id);
  for (const [id, conversation, agent] of [["1", "mixed", "invoices"], ["2", "mixed", "parcel"], ["3", "mixed", "invoices"], ["4", "mixed", "hub"], ["5", "asked", "hub"]] as const) await run(id, conversation, agent);
  await old.run("INSERT INTO messages VALUES ('continued', 'a', 0, 0, $1)", [JSON.stringify({ id: "a", role: "assistant", metadata: { agentId: "invoices", runId: "", continued: true }, parts: [] })]);
  for (const [id, agent, status] of [["6", "invoices", "error"], ["7", "northdesk", "interrupted"], ["8", "hub", "error"]] as const) await run(id, "failed", agent, status);
  await old.run("INSERT INTO messages VALUES ('wordless', 'u', 0, 0, $1), ('wordless', 'n', 1, 0, $2)", [JSON.stringify({ id: "u", role: "user", parts: [] }), JSON.stringify({ id: "n", role: "assistant", metadata: null, parts: [] })]);
  // The conversation was continued from it.
  await old.run("INSERT INTO artifacts (id, owner, agent_id, kind, key, name, version, updated_at) VALUES ('gone', 'ola', 'invoices', 'monthReport', 'k/m', 'R', 1, now())");
  await old.run("INSERT INTO artifact_versions VALUES ('gone', 1, '{}', 'continued', NULL, now())");
  await old.run("DELETE FROM artifacts");
  await old.close();
  await openHubDatabase(url).close();
  const now = openHubDatabase(url);
  const rows = await new HubStore(now).conversations("ola");
  expect(await now.one("SELECT count(*)::int AS done FROM migrations")).toEqual({ done: MIGRATIONS.length });
  expect(Object.fromEntries(rows.map(({ id, agents }) => [id, agents]))).toEqual({ mixed: ["invoices", "parcel"], asked: [], failed: ["invoices", "northdesk"], continued: ["invoices"], empty: [], wordless: [] });
  expect(new Set(rows.map(({ updatedAt }) => updatedAt))).toEqual(new Set(["2026-12-01T10:00:00.000Z"]));
  await now.close();
});
