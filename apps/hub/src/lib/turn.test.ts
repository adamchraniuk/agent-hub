import { afterAll, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startFakeAgents } from "../testing/fakeAgents";
import { asOla, BOSS, OLA } from "../testing/people";
import { aboutAgent } from "./agents/protocol";
import { agentById, statusOf } from "./agents/registry";
import { type AgentCase, caseFrom, type RouterCase, saveCase, savedCases } from "./cases";
import type { HubMessage, RunRecord, TurnContext } from "./contract";
import { hops, runGraph } from "./graphs";
import { hubGraph, hubSteps } from "./graphs/hub";
import { route } from "./router";
import { HubStore } from "./store/db";
import { threadOf, untilQuestion } from "./stream/thread";
import { chatRequest, turnStream } from "./turn";

const agents = startFakeAgents();
Object.assign(process.env, agents.urls, { ROUTER_MODEL: "rules" });
afterAll(() => agents.stop());
let store = new HubStore(":memory:");
beforeEach(() => { agents.reset(); store = new HubStore(":memory:"); });

const signal = () => new AbortController().signal;
const create = (rest: Partial<RunRecord>): RunRecord => ({ id: crypto.randomUUID(), conversationId: "c1", messageId: crypto.randomUUID(), agentId: "hub", route: null, status: "queued", startedAt: new Date().toISOString(), ms: 0, steps: [], ...rest });
/** Does what the worker does with one task, but without the queue. */
async function perform(run: RunRecord): Promise<HubMessage[]> {
  expect(store.claim(run.id)).toBe(true);
  const [first] = run.route ? [{ route: run.route }] : await route(untilQuestion(store.messages("c1")!, run.messageId!), run.context ?? {}, signal());
  const mine = { ...run, route: first!.route, agentId: first!.route.agentId ?? ("hub" as const) };
  store.saveRun(mine);
  store.saveMessage("c1", { ...store.message("c1", run.messageId!)!, metadata: { agentId: mine.agentId, runId: run.id } });
  for await (const _ of turnStream({ run: mine, messages: store.messages("c1")!, person: asOla }, signal(), store) as unknown as AsyncIterable<unknown>);
  return store.messages("c1")!;
}
function send(said: string, context: TurnContext = {}): Promise<HubMessage[]> {
  const run = create({ context, request: said });
  store.ask(run, { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text: said }] }, "Test", OLA.id);
  return perform(run);
}
function decide(approved: boolean): Promise<HubMessage[]> {
  const card = store.messages("c1")!.findLast((m) => m.parts.some((p) => "state" in p && p.state === "approval-requested"))!;
  const run = create({ messageId: card.id, agentId: "northdesk", decides: true, route: { decision: "stay", agentId: "northdesk", by: "rule", reason: "", ms: 0 } });
  store.decide(run, "approval-1", approved);
  return perform(run);
}
const text = (messages: HubMessage[]) => messages.at(-1)!.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join(" ");
const find = (messages: HubMessage[], type: string) => messages.at(-1)!.parts.find((p) => p.type === type) as any;
const paths = () => agents.stats().bodies.map((b) => b.path);

test("northdesk: the stream passes through, and the turn is saved", async () => {
  const messages = await send("Potrzebuję papieru");
  expect(find(messages, "tool-checkAvailability").state).toBe("output-available");
  expect(find(messages, "data-route").data).toMatchObject({ agentId: "northdesk", decision: "handoff" });
  const [run] = store.runs();
  expect(run).toMatchObject({ agentId: "northdesk", status: "ok", conversationId: "c1" });
  expect(run!.steps.map((s) => s.title)).toContain("checkAvailability");
  expect(messages.at(-1)!.metadata).toEqual({ agentId: "northdesk", runId: run!.id });
  expect(store.messages("c1")).toHaveLength(2);
});

test("northdesk: an approval runs the tool once, in the same message, and a denial never does", async () => {
  await send("Zamawiam ten papier");
  expect(find(await decide(false), "tool-requestOrder").state).toBe("output-denied");
  expect(agents.stats().orders).toBe(0);
  const asked = await send("Jednak zamawiam");
  const done = await decide(true);
  expect(find(done, "tool-requestOrder").state).toBe("output-available");
  expect(done.at(-1)!.id).toBe(asked.at(-1)!.id);
  expect(agents.stats().orders).toBe(1);
  expect(() => store.decide(create({ messageId: done.at(-1)!.id }), "approval-1", true)).toThrow("już wysłana");
  const sent = agents.stats().bodies.at(-1)!.body.messages;
  expect(JSON.stringify(sent)).not.toContain("data-route");
  expect(sent.every((m: object) => !("metadata" in m))).toBe(true);
});

test("each agent gets only its own part of the conversation", async () => {
  await send("Potrzebuję papieru");
  await send("Komputer do gier do 9000 zł");
  const messages = await send("A ile było tego papieru?");
  const words = agents.stats().bodies.findLast((b) => b.path === "/northdesk/api/chat")!.body.messages.filter((m: HubMessage) => m.role === "user").map((m: any) => m.parts[0].text);
  expect(words).toEqual(["Potrzebuję papieru", "A ile było tego papieru?"]);
  expect(threadOf(messages, "pc-builder")).toHaveLength(2);
});

test("an error in the stream and an agent that is down are shown and saved", async () => {
  expect(find(await send("papier awaria"), "data-problem").data.text).toContain("nie dokończył");
  process.env.NORTHDESK_URL = "http://127.0.0.1:1";
  expect(find(await send("papier"), "data-problem").data.text).toContain("nie odpowiada");
  process.env.NORTHDESK_URL = agents.urls.NORTHDESK_URL;
  expect(store.runs().map((r) => r.status)).toEqual(["error", "error"]);
});

test("Stop reaches the agent", async () => {
  const run = create({ agentId: "northdesk", route: { decision: "handoff", agentId: "northdesk", by: "rule", reason: "", ms: 0 } });
  store.ask(run, { id: "u", role: "user", parts: [{ type: "text", text: "papier wolno" }] }, "Test", OLA.id);
  const stop = new AbortController();
  const read = (async () => { for await (const _ of turnStream({ run, messages: store.messages("c1")!, person: asOla }, stop.signal, store) as unknown as AsyncIterable<unknown>); })();
  while (!agents.stats().bodies.length) await Bun.sleep(5);
  await Bun.sleep(20);
  stop.abort();
  await read;
  for (let i = 0; i < 100 && !agents.stats().aborted; i++) await Bun.sleep(10);
  expect(agents.stats().aborted).toBe(1);
  expect(store.runs()[0]!.status).toBe("aborted");
  expect(store.messages("c1")!.at(-1)!.metadata).toMatchObject({ agentId: "northdesk", stopped: true });
});

test("an old approval without a result never reaches the agent again", async () => {
  await send("Zamawiam ten papier");
  const card = store.messages("c1")!.at(-1)!;
  store.decide(create({ messageId: card.id, agentId: "northdesk" }), "approval-1", true);
  await send("A czy zamówienie na papier wyszło?");
  expect(JSON.stringify(agents.stats().bodies.at(-1)!.body)).not.toContain("approval-responded");
});

const sent = () => agents.stats().bodies.at(-1)!;
const problem = (messages: HubMessage[]) => find(messages, "data-problem").data.text as string;

test("pc-builder: the agent gets back its last card and the chosen build, and its cards come ready", async () => {
  let messages = await send("Komputer do gier");
  expect(sent()).toEqual({ path: "/pc/api/agent/chat", body: { text: "Komputer do gier", last: null } });
  expect(find(messages, "data-pcBuilds").data).toMatchObject({ cards: [], question: "Ile możesz wydać?" });
  messages = await send("do 9000 zł");
  expect(sent().body.last).toMatchObject({ text: "Komputer do gier", needs: { use: "gaming" } });
  const { cards, proposals } = find(messages, "data-pcBuilds").data;
  expect(cards).toHaveLength(2);
  expect(cards[0]).toMatchObject({ ok: true, total: expect.stringContaining("zł") });
  messages = await send("Zrób to ciszej", { pcVariant: cards[1].name });
  expect(sent().body).toMatchObject({ text: "Zrób to ciszej", selected: cards[1].name, last: { proposals } });
  expect(store.runs()[0]!.steps.map((s) => s.title)).toContain("Kod sprawdza zestaw");
  expect(messages.at(-1)!.parts.map((p) => p.type)).not.toContain("data-step");
});

test("parcel: a plot is named once, and the open layout goes with each message", async () => {
  let messages = await send("Ułóż na działce dom");
  expect(find(messages, "data-map").data).toEqual({ label: "", at: null, zoom: 6 });
  messages = await send("Pokaż działkę 206101_1.0002.506/19");
  expect(messages.at(-1)!.parts.filter((p) => p.type === "data-parcel")).toHaveLength(1);
  await send("Przesuń taras bliżej domu", { parcelVariant: 1 });
  expect(sent().body).toMatchObject({ selected: 1, last: { parcelId: "206101_1.0002.506/19" } });
  expect(store.runs()[0]!.ref).toBe("206101_1.0002.506/19");
});

test("writing: the text goes to the agent letter for letter, and the next message can be about its result", async () => {
  const said = "Przetłumacz na angielski: Zamów 10 ryz papieru,\nproszę — na działkę 206101_1.0002.506/19!";
  const messages = await send(said);
  expect(sent()).toEqual({ path: "/writing/api/agent/chat", body: { text: said, last: null } });
  const card = find(messages, "data-text").data;
  await send("a teraz popraw tekst");
  expect(sent().body.last).toEqual(card);
});

test("local agents: an error, a broken answer, an old version and strange data are shown in words", async () => {
  expect(problem(await send("Komputer usterka"))).toBe("Model nie odpowiedział.");
  const breaking = createServer((_, answer) => { answer.write(`data: {"type":"text-start","id":"t"}\n\n`, () => setTimeout(() => answer.destroy(), 20)); });
  await new Promise<void>((done) => breaking.listen(0, "127.0.0.1", done));
  process.env.PC_BUILDER_URL = `http://127.0.0.1:${(breaking.address() as AddressInfo).port}`;
  expect(problem(await send("Komputer"))).toContain("przerwał odpowiedź");
  breaking.close();
  const strange = Bun.serve({ port: 0, fetch: (request) => (request.url.includes("/old/") ? new Response("", { status: 404 }) : new Response(`data: {"type":"data-pcBuilds","data":{"cards":"<b>"}}\n\n`))});
  process.env.PC_BUILDER_URL = `http://127.0.0.1:${strange.port}/old`;
  expect(problem(await send("Komputer"))).toContain("starej wersji");
  expect(await statusOf(agentById("pc-builder"), OLA)).toMatchObject({ up: false });
  process.env.PC_BUILDER_URL = `http://127.0.0.1:${strange.port}/new`;
  expect(problem(await send("Komputer"))).toContain("nieznanym formacie");
  process.env.PC_BUILDER_URL = agents.urls.PC_BUILDER_URL;
  strange.stop(true);
  expect(store.runs().every((r) => r.status === "error")).toBe(true);
});

test("marks survive a later save of the conversation, and deleting it removes its runs", async () => {
  await send("papier");
  const { id } = store.runs()[0]!;
  expect(store.mark(id, "bad")).toBe(true);
  expect(store.run(id)!.mark).toBe("bad");
  store.deleteConversation("c1");
  expect(store.runs()).toEqual([]);
  expect(store.messages("c1")).toBeNull();
});

test("the request schema limits what the user can send", () => {
  const ok = (text: string) => chatRequest.safeParse({ id: "x", text }).success;
  expect([ok("ok"), ok("  "), ok("x".repeat(4001))]).toEqual([true, false, false]);
});

test("every graph keeps its boxes on the canvas, and its links join boxes that exist", () => {
  const { nodes, edges, width, height } = hubGraph;
  const ids = new Set(nodes.map((n) => n.id));
  expect(ids.size).toBe(nodes.length);
  expect(edges.filter((e) => !ids.has(e.from) || !ids.has(e.to))).toEqual([]);
  expect(nodes.filter((n) => n.x < 88 || n.x > width - 88 || n.y < 24 || n.y > height - 24)).toEqual([]);
  expect(nodes.flatMap((a, i) => nodes.slice(i + 1).filter((b) => Math.abs(a.x - b.x) < 176 && Math.abs(a.y - b.y) < 48).map((b) => `${a.id}/${b.id}`))).toEqual([]);
  for (const file of nodes.flatMap((n) => n.code ?? [])) expect([file, existsSync(file)]).toEqual([file, true]);
});

test("a replay loses no link: every step walks along the graph that the agent sent", async () => {
  await send("Jaka jest jutro pogoda?");
  await send("Komputer do gier do 9000 zł");
  await send("Popraw błędy: Wczoraj poszłem");
  await send("Ułóż na działce 206101_1.0002.506/19 dom wolnostojący");
  agents.stats().plan = "confirmed";
  await send("Ułóż na działce warianty");
  await send("Przesuń taras bliżej domu");
  const runs = store.runs();
  expect(new Set(runs.map((r) => r.agentId))).toEqual(new Set(["pc-builder", "parcel", "writing", "hub"]));
  for (const run of runs) {
    if (run.agentId !== "hub" && run.agentId !== "northdesk") {
      expect(run.steps.length).toBeGreaterThan(0);
      const view = runGraph(store, run.agentId, `run:${run.id}`, await aboutAgent(agentById(run.agentId), BOSS));
      expect(view.steps.map((s) => s.hops)).toEqual(run.steps.map((s) => hops(s.path)));
    }
    expect(runGraph(store, "hub", `run:${run.id}`).steps.map((s) => s.hops)).toEqual(hubSteps(run).map((s) => hops(s.path)));
  }
});

test("an agent with a recorded example shows it before the first run", async () => {
  const view = runGraph(store, "pc-builder", null, await aboutAgent(agentById("pc-builder"), BOSS));
  expect(view.source).toBe("example");
  expect(view.steps.length).toBeGreaterThan(5);
  expect(runGraph(store, "parcel", null, await aboutAgent(agentById("parcel"), BOSS))).toMatchObject({ source: "", steps: [] });
});

test("a bad answer becomes a case: for the router when another agent should answer, else for its agent", async () => {
  await send("Komputer do gier do 9000 zł");
  await send("Zrób to ciszej", { pcVariant: "Cichy i z zapasem" });
  const [run] = store.runs({ agentId: "pc-builder" });
  const messages = store.messages("c1")!;
  store.mark(run!.id, "bad");
  store.review(run!.id, { reason: "nic nie zmienił" });
  const own = caseFrom(store.run(run!.id)!, messages)!;
  expect(own.name).toBe("pc-builder");
  expect(own.value).toMatchObject({ text: "Zrób to ciszej", selected: "Cichy i z zapasem", wrong: "nic nie zmienił", last: { needs: { use: "gaming" } } });
  expect((own.value as AgentCase).before.map((m) => m.role)).toEqual(["user", "assistant"]);
  store.review(run!.id, { rightAgent: "parcel" });
  const routed = caseFrom(store.run(run!.id)!, messages)!;
  expect(routed).toEqual({ name: "router", value: { id: run!.id, kind: "yours", text: "Zrób to ciszej", active: "pc-builder", expected: "parcel" } });
  const folder = mkdtempSync(join(tmpdir(), "hub-cases-"));
  process.env.HUB_DB = join(folder, "hub.sqlite");
  saveCase(routed);
  saveCase(routed);
  expect(savedCases<RouterCase>("router")).toEqual([routed.value as RouterCase]);
  delete process.env.HUB_DB;
  rmSync(folder, { recursive: true });
});

test("an agent gets its skills, the run keeps their versions, and an agent from before the skills works without them", async () => {
  const skill = { name: "Zwięźle", description: "zawsze", content: "Pisz krótko.", note: "" };
  const id = store.skills.create(skill, { enabled: true, shared: true, agents: ["northdesk", "writing", "parcel"] }, BOSS);
  await send("Potrzebuję papieru");
  expect(agents.stats().bodies.at(-1)!.body.skills).toEqual([{ id, version: 1, name: "Zwięźle", description: "zawsze", content: "Pisz krótko." }]);
  store.skills.publish(id, 1, { ...skill, content: "Pisz jednym zdaniem." }, BOSS);
  await send("Popraw błędy: Wczoraj poszłem do sklepu", { agentId: "writing" });
  expect(agents.stats().bodies.at(-1)!.body.skills).toMatchObject([{ version: 2, content: "Pisz jednym zdaniem." }]);
  await send("Pokaż działkę 206101_1.0002.506/19", { agentId: "parcel" });
  expect(agents.stats().bodies.at(-1)!.body).not.toHaveProperty("skills");
  const [parcel, writing, northdesk] = ["parcel", "writing", "northdesk"].map((agentId) => store.runs({ agentId })[0]!);
  expect([northdesk!.skills, writing!.skills, parcel!.skills]).toEqual([[{ id, version: 1, name: "Zwięźle" }], [{ id, version: 2, name: "Zwięźle" }], undefined]);
  expect(parcel!.steps[0]!.title).toBe("Agent nie przyjmuje skilli");
});
