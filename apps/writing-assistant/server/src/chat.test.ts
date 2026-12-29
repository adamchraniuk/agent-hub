import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "./app.ts";
import { GRAPH } from "./graph.ts";
import { textWithout } from "./harness/command.ts";
import { loadRules } from "./harness/prompt.ts";
import { jsonModel, silentModel } from "./harness/testModel.ts";

const rules = loadRules();
const HUB = { origin: "", require: async () => ({ id: "g", role: "guest" as const, name: "", guests: [], viaHub: true }) };
const LOCAL = { "Content-Type": "application/json", Host: "127.0.0.1:3010" };
const linked = new Set(GRAPH.edges.flatMap((e) => [`${e.from}|${e.to}`, `${e.to}|${e.from}`]));

async function say(answers: unknown[], text: string, last: object | null = null, headers: Record<string, string> = LOCAL) {
  const { model, prompts } = jsonModel(...answers);
  const app = createApp({ auth: HUB, model: { ok: true, model, spec: "test:model" }, rules, log: () => {} });
  const response = await app(new Request("http://127.0.0.1:3010/api/agent/chat", { method: "POST", headers, body: JSON.stringify({ text, last }) }));
  const chunks = (await response.text()).split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
  for (const { data } of chunks.filter((c) => c.type === "data-step")) for (const [i, to] of data.path.slice(1).entries()) expect([data.path[i], to, linked.has(`${data.path[i]}|${to}`)]).toEqual([data.path[i], to, true]);
  return { status: response.status, prompts, card: chunks.find((c) => c.type === "data-text")?.data, text: chunks.filter((c) => c.type === "text-delta").map((c) => c.delta).join(" ") };
}
const command = (rest: object) => ({ action: "translate", target: null, instruction: "", previous: false, ...rest });

test("the request is cut off, the rest is translated and checked", async () => {
  const done = await say([command({ instruction: "Przetłumacz na angielski:" }), { sourceLanguage: "pl", translation: "Meeting at 10, room 5", notes: '""' }], "Przetłumacz na angielski: Spotkanie o 10, sala 5");
  expect(done.card).toMatchObject({ title: "Tłumaczenie na angielski", result: "Meeting at 10, room 5", notes: "", warnings: [] });
  expect(done.prompts[1]).toContain("Spotkanie o 10, sala 5");
  expect(done.prompts[1]).not.toContain("Przetłumacz na angielski");
});

test("a correction keeps blocked changes out of the result and says why", async () => {
  const done = await say([command({ action: "correct", instruction: "Popraw:" }), { language: "pl", segments: ["Tajny plan na jutro"], changes: [{ before: "pln", after: "plan", reason: "literówka" }], notes: "" }], "Popraw: Tajny pln na 2027");
  expect(done.card.result).toBe("Tajny plan na 2027");
  expect(done.card.changes).toEqual([{ before: "pln", after: "plan", reason: "literówka", blocked: "" }, expect.objectContaining({ before: "2027", blocked: expect.stringContaining("liczba „2027”") })]);
});

test("a message about the previous result works on that result", async () => {
  const done = await say([command({ instruction: "a teraz po angielsku", previous: true }), { sourceLanguage: "pl", translation: "Tomorrow", notes: "" }], "a teraz po angielsku", { title: "x", result: "Jutro" });
  expect(done.prompts[1]).toContain("Jutro");
  expect(done.card.result).toBe("Tomorrow");
});

test("without a text or with another request the agent says what it can do", async () => {
  expect((await say([command({ instruction: "Popraw", action: "correct" })], "Popraw")).text).toContain("Wklej tekst");
  expect((await say([command({ action: "other" })], "Napisz wiersz")).text).toContain("Umiem przetłumaczyć");
});

test("the text is cut by code, so the model cannot change it", () => {
  expect(textWithout("Popraw: „Ala ma kota”", "Popraw:")).toBe("Ala ma kota");
  expect(textWithout("Ala ma kota. Przetłumacz to", "Przetłumacz to")).toBe("Ala ma kota.");
  expect(textWithout("Popraw: Ala ma kota", "Popraw tekst:")).toBe("Popraw: Ala ma kota");
  expect(textWithout("„A” oraz „B”", "")).toBe("„A” oraz „B”");
});

test("websites, other hosts and other data are refused", async () => {
  for (const extra of [{ Origin: "https://evil.example" }, { Origin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop" }, { Host: "evil.example" }, { "Content-Type": "text/plain" }])
    expect((await say([command({})], "Tak", null, { ...LOCAL, ...extra } as Record<string, string>)).status).toBe(403);
  expect((await say([command({})], " ")).status).toBe(400);
});

test("a silent model ends with a message", async () => {
  const log = console.error;
  console.error = () => {};
  const app = createApp({ auth: HUB, model: { ok: true, model: silentModel(), spec: "x" }, rules, timeoutMs: 20, log: () => {} });
  const response = await app(new Request("http://127.0.0.1:3010/api/agent/chat", { method: "POST", headers: LOCAL, body: JSON.stringify({ text: "Tak", last: null }) }));
  expect(await response.text()).toContain("nie odpowiedział na czas");
  console.error = log;
});

test("the graph names real files and its boxes do not overlap", () => {
  const { nodes, edges } = GRAPH;
  const ids = new Set(nodes.map((n) => n.id));
  for (const file of nodes.flatMap((n) => n.code ?? [])) expect([file, existsSync(join(import.meta.dir, "../..", file))]).toEqual([file, true]);
  expect(edges.filter((e) => !ids.has(e.from) || !ids.has(e.to))).toEqual([]);
  expect(nodes.flatMap((a, i) => nodes.slice(i + 1).filter((b) => Math.abs(a.x - b.x) < 176 && Math.abs(a.y - b.y) < 48).map((b) => `${a.id}/${b.id}`))).toEqual([]);
});

test("skills from the hub are added to the rules for the text, and not to the reading of the message", async () => {
  const { model, prompts } = jsonModel(command({ instruction: "Przetłumacz:" }), { sourceLanguage: "pl", translation: "Hello", notes: "" });
  const app = createApp({ auth: HUB, model: { ok: true, model, spec: "test:model" }, rules, log: () => {} });
  const send = (content: string) => app(new Request("http://127.0.0.1:3010/api/agent/chat", { method: "POST", headers: LOCAL, body: JSON.stringify({ text: "Przetłumacz: Cześć", last: null, skills: [{ id: "formalnie", version: 2, name: "Formalnie", description: "w listach", content }] }) }));
  await (await send("Write formally.")).text();
  expect(prompts.map((p) => p.includes("Write formally."))).toEqual([false, true]);
  expect(rules.translateSystem).not.toContain("Write formally.");
  expect((await send("x".repeat(6001))).status).toBe(400);
});
