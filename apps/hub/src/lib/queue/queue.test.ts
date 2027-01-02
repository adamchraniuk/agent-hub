import { modelCall } from "agent-models";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { Queue } from "bullmq";
import type { Database } from "database";
import { Redis } from "ioredis";
import { openUsageDatabase, tracked, usageOfRun, useUsageDatabase } from "model-usage";
import { testDatabase } from "database/testing";
import { startTestAuth, type TestAuth } from "auth-client/testing";
import { startFakeAgents } from "../../testing/fakeAgents";
import { startRedis } from "../../testing/redis";
import type { HubMessage, TaskView } from "../contract";
import { valueOf } from "../model/resolve";
import { route } from "../router";
import { HubStore, openHubDatabase } from "../store/db";
import { ALIVE, connect, QUEUE } from "./redis";
import { Tasks } from "./tasks";
import { startWorker } from "./work";

const agents = startFakeAgents();
let DATABASE_URL: string;
let db: Database;
let usage: Database;
let login: TestAuth;
let redis: Awaited<ReturnType<typeof startRedis>>;
let store: HubStore;
let tasks: Tasks;
let conversation = 0;
const open: { close: () => Promise<void> }[] = [];
const children: Bun.Subprocess[] = [];

beforeAll(async () => {
  redis = await startRedis();
  login = await startTestAuth({ serviceKey: "test-key" });
  login.signIn({ role: "user", id: "ola" });
  Object.assign(process.env, agents.urls, { AUTH_URL: login.url, AUTH_SERVICE_KEY: "test-key", ROUTER_MODEL: "rules", REDIS_URL: redis.url });
  DATABASE_URL = await testDatabase();
  db = openHubDatabase(DATABASE_URL);
  usage = openUsageDatabase(DATABASE_URL);
  useUsageDatabase(usage);
  store = new HubStore(db);
  tasks = new Tasks(store);
});
afterEach(async () => {
  await Promise.all(open.splice(0).map((w) => w.close()));
  for (const child of children.splice(0)) { child.kill("SIGKILL"); await child.exited; }
  const client = connect({ patient: true });
  await client.del(ALIVE);
  client.disconnect();
  agents.reset();
});
afterAll(async () => {
  await tasks.close();
  agents.stop();
  await login.stop();
  await redis.stop();
  await db.close();
  await usage.close();
});

const work = async (...args: Parameters<typeof startWorker> extends [unknown, ...infer R] ? R : never) => { const w = await startWorker(store, ...args); open.push(w); return w; };
const program = async () => {
  const child = Bun.spawn(["bun", "--no-env-file", "src/worker.ts"], { env: { ...process.env, DATABASE_URL }, stdout: "pipe", stderr: "ignore" });
  children.push(child);
  const reader = child.stdout.getReader();
  await reader.read();
  reader.releaseLock();
  return child;
};
const fresh = () => `c${++conversation}`;
const ask = (id: string, text: string) => tasks.ask({ id, text, context: {}, owner: "ola" });
const until = async (done: () => unknown) => { for (let i = 0; i < 400 && !(await done()); i++) await Bun.sleep(20); expect(await done()).toBeTruthy(); };
const ends = (runId: string, status: string) => until(async () => (await store.run(runId))?.status === status);
const last = async (id: string) => (await store.messages(id))!.at(-1)!;
const confirm = async (id: string, messageId?: string) => tasks.decide({ conversationId: id, messageId: messageId ?? (await last(id)).id, approvalId: "approval-1", approved: true });
const said = (message: HubMessage) => message.parts.flatMap((p) => (p.type === "text" ? [p.text] : p.type === "data-problem" ? [p.data.text] : [])).join(" ");
/** An open page: keeps the newest picture of the conversation. */
function page(id: string) {
  const closed = new AbortController();
  const events = tasks.watch(id, closed.signal);
  const view: { messages: HubMessage[]; tasks: TaskView[]; events: number } = { messages: [], tasks: [], events: 0 };
  const over = (async () => {
    for await (const e of events) {
      view.events++;
      if (e.type === "state") Object.assign(view, { messages: e.messages, tasks: e.tasks });
      else {
        view.messages = view.messages.map((m) => (m.id === e.message.id ? e.message : m));
        view.tasks = view.tasks.map((t) => (t.id === e.task.id ? e.task : t));
      }
    }
  })();
  return { view, close: () => { closed.abort(); return over; } };
}

test("without the worker nothing is accepted or saved", async () => {
  const id = fresh();
  await expect(ask(id, "papier")).rejects.toThrow("Program wykonujący zadania nie działa");
  expect(await store.messages(id)).toBeNull();
});

test("the load says whether the worker lives and how many places are taken", async () => {
  expect(await tasks.load()).toEqual({ redis: true, worker: false, places: { agents: { taken: 0, of: 2 }, hub: { taken: 0, of: 2 } } });
  await work();
  const runId = await ask(fresh(), "papier wolno");
  await until(async () => (await tasks.load()).places.agents.taken === 1);
  expect(await tasks.load()).toMatchObject({ worker: true, places: { agents: { taken: 1 }, hub: { taken: 0 } } });
  await tasks.stop(runId);
  await ends(runId, "aborted");
  await until(async () => (await tasks.load()).places.agents.taken === 0);
});

test("without Redis the load says so and does not fail", async () => {
  const away = new Tasks(store, new Redis("redis://127.0.0.1:1", { lazyConnect: true, enableOfflineQueue: false, retryStrategy: () => null, maxRetriesPerRequest: null }).on("error", () => {}));
  expect(await away.load()).toMatchObject({ redis: false, worker: false, places: { agents: { taken: 0 } } });
});

test("the work goes on without a page, and a page opened later gets the whole answer", async () => {
  await work();
  const id = fresh();
  const runId = await ask(id, "Potrzebuję papieru");
  await ends(runId, "ok");
  const { view, close } = page(id);
  await until(() => view.events);
  expect(view).toMatchObject({ messages: (await store.messages(id))!, tasks: [] });
  expect(await store.run(runId)).toMatchObject({ agentId: "northdesk", request: "Potrzebuję papieru", result: "Mamy ten papier na zamówienie." });
  await close();
});

test("an open page sees the question, the work and the answer", async () => {
  await work();
  const id = fresh();
  const slow = await ask(id, "papier wolno");
  const { view, close } = page(id);
  await until(() => view.tasks[0]?.note.includes("agent pracuje"));
  expect(view.messages).toHaveLength(2);
  const pc = await ask(id, "Komputer do gier do 9000 zł");
  await ends(pc, "ok");
  await until(() => view.messages.length === 4 && view.tasks.length === 1);
  expect(view.messages[3]!.parts.some((p) => p.type === "data-pcBuilds")).toBe(true);
  expect(view.tasks[0]!.id).toBe(slow);
  await tasks.stop(slow);
  await until(() => !view.tasks.length && view.messages[1]!.metadata!.stopped);
  await close();
});

test("closing the page does not stop the agent, and Stop does", async () => {
  await work();
  const id = fresh();
  const runId = await ask(id, "papier wolno");
  const { view, close } = page(id);
  await until(() => view.events && agents.stats().bodies.length === 1);
  await close();
  await Bun.sleep(50);
  expect(agents.stats().aborted).toBe(0);
  expect(await tasks.stop(runId)).toBe(true);
  await until(() => agents.stats().aborted === 1);
  await ends(runId, "aborted");
  expect((await last(id)).metadata).toMatchObject({ stopped: true });
});

test("a message written in an app goes to its agent without the router, and nothing of another agent goes with it", async () => {
  let chosen = 0;
  await work({ choose: async (...asked) => { chosen++; return route(...asked); } });
  const id = fresh();
  // The words alone are an order of paper and a plot.
  const runId = await tasks.ask({ id, text: "Zamów papier i pokaż działkę", context: { agentId: "parcel" }, owner: "ola", app: "invoices" });
  await ends(runId, "ok");
  expect(chosen).toBe(0);
  expect((await last(id)).metadata).toMatchObject({ agentId: "invoices", runId });
  expect(await store.messages(id)).toHaveLength(2);
  expect((await store.conversations("ola", "invoices")).map((one) => one.id)).toContain(id);
  const repeated = await tasks.again(runId);
  await ends(repeated, "ok");
  expect(chosen).toBe(0);
  expect((await last(id)).metadata).toMatchObject({ agentId: "invoices", runId: repeated });
  const act = { agentId: "pc-builder" as const, data: {} };
  await expect(tasks.ask({ id, text: "Weź", act, context: {}, owner: "ola", app: "invoices" })).rejects.toThrow("innego agenta");
  await expect(tasks.ask({ id, text: "Czytaj", files: [{ agentId: "parcel", id: "f", name: "a.pdf" }], context: {}, owner: "ola", app: "invoices" })).rejects.toThrow("innego agenta");
  expect(await store.messages(id)).toHaveLength(2);
  await ends(await tasks.ask({ id, text: "Potrzebuję 30 ryz papieru A4", context: {}, owner: "ola" }), "ok");
  expect(chosen).toBe(1);
  expect((await last(id)).metadata).toMatchObject({ agentId: "northdesk" });
});

test("two matters in one message: two answers in its order, each agent reads only its part", async () => {
  await work();
  const id = fresh();
  await ask(id, "Zamów 10 ryz papieru i złóż komputer do biura do 5000 zł");
  await until(async () => (await store.messages(id))!.length === 3 && !(await store.active(id)).length);
  expect((await store.messages(id))!.slice(1).map((m) => [m.metadata!.agentId, m.metadata!.asked])).toEqual([["northdesk", "Zamów 10 ryz papieru"], ["pc-builder", "złóż komputer do biura do 5000 zł"]]);
  const { bodies } = agents.stats();
  expect(JSON.stringify(bodies.find((b) => b.path === "/northdesk/api/chat"))).not.toContain("komputer");
  expect(bodies.find((b) => b.path === "/pc/api/agent/chat")!.body.text).toBe("złóż komputer do biura do 5000 zł");
});

test("stopping one matter leaves the other alone", async () => {
  await work();
  const id = fresh();
  const first = await ask(id, "Zamów papier wolno i złóż komputer do gier do 9000 zł");
  await until(async () => (await store.messages(id))!.length === 3 && (await store.active(id)).length === 1);
  expect((await store.run(first))!.status).toBe("running");
  await tasks.stop(first);
  await ends(first, "aborted");
  expect((await last(id)).metadata!.stopped).toBeUndefined();
  expect((await last(id)).parts.some((p) => p.type === "data-pcBuilds")).toBe(true);
});

test("the same agent does one thing at a time in a conversation, in the order of the messages, and does not hold up others", async () => {
  await work();
  const id = fresh();
  const first = await ask(id, "papier wolno");
  await until(() => agents.stats().bodies.length === 1);
  const second = await ask(id, "A ile kosztuje papier A3?");
  const third = await ask(id, "Jeszcze toner proszę");
  await until(async () => await store.parked(second) && await store.parked(third));
  const other = await ask(id, "Komputer do gier do 9000 zł");
  await ends(other, "ok");
  expect((await store.run(second))!.status).toBe("queued");
  await tasks.stop(first);
  await ends(third, "ok");
  await ends(second, "ok");
  const chats = agents.stats().bodies.filter((b) => b.path === "/northdesk/api/chat").map((b) => b.body.messages.at(-1).parts[0].text);
  expect(chats).toEqual(["papier wolno", "A ile kosztuje papier A3?", "Jeszcze toner proszę"]);
});

test("two tasks run at once, and the one that waits can be stopped before it starts", async () => {
  await work();
  const ids = [fresh(), fresh(), fresh()];
  const runs: string[] = [];
  for (const id of ids) runs.push(await ask(id, "papier wolno"));
  await until(() => agents.stats().bodies.length === 2);
  await Bun.sleep(100);
  const statuses = await Promise.all(runs.map(async (r) => (await store.run(r))!.status));
  expect(statuses.toSorted()).toEqual(["queued", "running", "running"]);
  const waits = statuses.indexOf("queued");
  await tasks.stop(runs[waits]!);
  expect((await last(ids[waits]!)).metadata).toMatchObject({ stopped: true });
  await Promise.all(runs.filter((_, i) => i !== waits).map((r) => tasks.stop(r)));
  await until(async () => !(await store.active()).length);
  expect(agents.stats().bodies).toHaveLength(2);
});

test("the hub answers while both places for agents are taken, and its Stop reaches a task of another conversation", async () => {
  const chosen = (text: string) => (text === "papier wolno" ? "northdesk" as const : null);
  await work({ choose: async (messages) => { const agentId = chosen(said(messages.at(-1)!)); return [{ route: { decision: agentId ? "handoff" as const : "self" as const, agentId, by: "model" as const, reason: "", ms: 0 } }]; }, hubCall: (async () => ({ answer: "Już.", delegate: [], start: [], stop: [1] })) as never });
  const [one, two] = [await ask(fresh(), "papier wolno"), await ask(fresh(), "papier wolno")];
  await until(() => agents.stats().bodies.length === 2);
  const third = await ask(fresh(), "papier wolno");
  const id = fresh();
  await ends(await ask(id, "Zatrzymaj pierwsze zamówienie"), "ok");
  expect(said((await last(id)))).toStartWith("Zatrzymuję: **Zamówienia z hurtowni**");
  await until(async () => (await Promise.all([one, two].map((r) => store.run(r)))).filter((r) => r!.status === "aborted").length === 1);
  await until(async () => (await store.run(third))!.status === "running" && agents.stats().bodies.length === 3);
  await Promise.all([one, two, third].map((r) => tasks.stop(r)));
  await until(async () => !(await store.active()).length);
});

test("work that the hub begins itself gets its own answer under the hub's, and the agent reads the hub's words", async () => {
  await work({ choose: async () => [{ route: { decision: "self", agentId: null, by: "model", reason: "", ms: 0 } }], hubCall: (async () => ({ answer: "Już.", delegate: [], stop: [], start: [{ agentId: "pc-builder", send: "Komputer do gier do 9000 zł" }] })) as never });
  const id = fresh();
  await ask(id, "Tak, zrób to");
  await until(async () => (await store.messages(id))!.length === 3 && !(await store.active(id)).length);
  expect((await store.messages(id))!.map((m) => m.metadata?.agentId)).toEqual([undefined, "hub", "pc-builder"] as never);
  expect(agents.stats().bodies.at(-1)!.body.text).toBe("Komputer do gier do 9000 zł");
  expect((await last(id)).parts.some((p) => p.type === "data-pcBuilds")).toBe(true);
});

test("two pieces of work for one agent in one message: each task reads its own words", async () => {
  await work({ choose: async () => [{ route: { decision: "self", agentId: null, by: "model", reason: "", ms: 0 } }], hubCall: (async () => ({ answer: "Już.", delegate: [], stop: [], start: [{ agentId: "pc-builder", send: "Komputer do gier do 9000 zł" }, { agentId: "pc-builder", send: "nowy komputer do biura do 3000 zł" }] })) as never });
  const id = fresh();
  await ask(id, "Złóż dwa komputery");
  await until(async () => (await store.messages(id))!.length === 4 && !(await store.active(id)).length);
  expect(agents.stats().bodies.map((b) => b.body.text)).toEqual(["Komputer do gier do 9000 zł", "nowy komputer do biura do 3000 zł"]);
});

test("the hub's part of a split message is written again alone", async () => {
  const matters = [{ route: { decision: "self", agentId: null, by: "model", reason: "", ms: 0 }, text: "co umiesz" }, { route: { decision: "handoff", agentId: "pc-builder", by: "model", reason: "", ms: 0 }, text: "Komputer do gier do 9000 zł" }];
  await work({ choose: async () => matters as never, hubCall: (async () => ({ answer: "Umiem.", delegate: [], stop: [], start: [] })) as never });
  const id = fresh();
  const mine = await ask(id, "co umiesz i Komputer do gier do 9000 zł");
  await until(async () => (await store.messages(id))!.length === 3 && !(await store.active(id)).length);
  const again = await tasks.again(mine);
  await ends(again, "ok");
  await until(async () => !(await store.active(id)).length);
  expect((await store.messages(id))!.map((m) => m.metadata?.agentId)).toEqual([undefined, "hub", "pc-builder"] as never);
  expect((await store.run(again))!.request).toBe("co umiesz");
  expect(agents.stats().bodies).toHaveLength(1);
});

test("a card of an answer that failed takes no decision, and the conversation goes on without it", async () => {
  await work();
  const id = fresh();
  await ends(await ask(id, "Zamawiam ten papier, awaria"), "error");
  const failed = await last(id);
  expect(failed.parts.find((p) => p.type === ("tool-requestOrder" as string))).toMatchObject({ state: "output-error", errorText: expect.stringContaining("nic nie zostało wysłane") });
  await expect(confirm(id, failed.id)).rejects.toThrow("już wysłana");
  await ends(await ask(id, "A macie papier?"), "ok");
  expect(JSON.stringify(agents.stats().bodies.at(-1)!.body)).not.toContain("approval");
  expect(agents.stats().orders).toBe(0);
});

test("one confirmation sends one order, even when it is sent again or delivered again", async () => {
  await work();
  const id = fresh();
  const first = await ask(id, "Zamawiam ten papier");
  await ends(first, "waiting");
  const card = (await last(id)).id;
  const both = await Promise.allSettled([confirm(id, card), confirm(id, card)]);
  expect(both.map((r) => r.status).toSorted()).toEqual(["fulfilled", "rejected"]);
  const runId = (both.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<string>).value;
  await ends(runId, "ok");
  expect((await last(id)).id).toBe(card);
  await expect(confirm(id, card)).rejects.toThrow("już wysłana");
  const connection = connect({ patient: true });
  const queue = new Queue(QUEUE, { connection });
  const repeated = await queue.add("turn", { runId }, { jobId: "again" });
  await until(() => repeated.isFailed());
  await queue.close();
  connection.disconnect();
  expect(agents.stats().orders).toBe(1);
  expect((await store.run(runId))!.ref).toStartWith("OR-");
  expect((await store.run(first))!.status).toBe("ok");
  await expect(tasks.again(runId, "pc-builder")).rejects.toThrow("już wysłane");
  expect((await last(id)).parts.some((p) => "state" in p && p.state === "output-available")).toBe(true);
});

test("one person cannot fill the queue, and others still can write", async () => {
  await work({ concurrency: 1, choose: async (_messages, _context, signal) => { signal.throwIfAborted(); return new Promise<never>((_, no) => signal.addEventListener("abort", () => no(signal.reason))); } });
  const sent = await Promise.allSettled(Array.from({ length: 40 }, () => tasks.ask({ id: fresh(), text: "papier", context: {}, owner: "busy" })));
  const many = sent.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  expect(many).toHaveLength(12);
  await expect(tasks.ask({ id: fresh(), text: "papier", context: {}, owner: "busy" })).rejects.toThrow("12 zadań w toku");
  const other = await tasks.ask({ id: fresh(), text: "papier", context: {}, owner: "calm" });
  await tasks.stop(many[0]!);
  await ends(many[0]!, "aborted");
  many.push(await tasks.ask({ id: fresh(), text: "papier", context: {}, owner: "busy" }));
  await expect(tasks.again(many[0]!)).rejects.toThrow("12 zadań w toku");
  for (const runId of [...many, other]) await tasks.stop(runId);
  for (const runId of many) await ends(runId, "aborted");
  await ends(await tasks.ask({ id: fresh(), text: "papier", context: {}, owner: "busy" }).then(async (runId) => { await tasks.stop(runId); return runId; }), "aborted");
});

test("a card holds only its own agent, and takes no place in the queue", async () => {
  await work({ concurrency: 1 });
  const id = fresh();
  await ends(await ask(id, "Zamawiam ten papier"), "waiting");
  const card = (await last(id)).id;
  await ends(await ask(id, "Komputer do gier do 9000 zł"), "ok");
  await ends(await ask(id, "A macie toner?"), "ok");
  expect(said((await last(id)))).toContain("czeka na Twoją decyzję");
  expect(agents.stats().bodies.filter((b) => b.path === "/northdesk/api/chat")).toHaveLength(1);
  await ends(await confirm(id, card), "ok");
  expect(agents.stats().orders).toBe(1);
  await ends(await ask(id, "A macie toner?"), "ok");
  expect(said((await last(id)))).toContain("Mamy ten papier");
});

test("an answer can be written again by the same agent or by another one, but not while it waits for a decision", async () => {
  await work();
  const id = fresh();
  const failed = await ask(id, "papier awaria");
  await ends(failed, "error");
  const again = await tasks.again(failed);
  await ends(again, "error");
  const other = await tasks.again(again, "pc-builder");
  await ends(other, "ok");
  expect(await store.messages(id)).toHaveLength(2);
  expect((await last(id)).metadata).toMatchObject({ agentId: "pc-builder", runId: other });
  const waiting = await ask(id, "Zamawiam ten papier");
  await ends(waiting, "waiting");
  await expect(tasks.again(waiting)).rejects.toThrow("czeka na Twoją decyzję");
});

test("Stop before the router has chosen an agent leaves a conversation that goes on", async () => {
  let hold = true;
  let choosing = false;
  await work({ choose: (messages, context, signal) => ((choosing = true), hold ? new Promise<never>((_, no) => signal.addEventListener("abort", () => no(signal.reason))) : route(messages, context, signal)) });
  const id = fresh();
  const runId = await ask(id, "Potrzebuję papieru");
  // The task is "running" a moment before the hub starts to choose.
  await until(() => choosing);
  hold = false;
  const next = await ask(id, "Jednak potrzebuję papieru");
  await until(async () => await store.parked(next));
  await tasks.stop(runId);
  await ends(next, "ok");
  expect((await store.messages(id))![1]).toMatchObject({ parts: [], metadata: { agentId: "hub", stopped: true } });
});

test("a worker killed while an order is being sent: the order goes out once and the user is told", async () => {
  const first = await program();
  const id = fresh();
  await ends(await ask(id, "Zamawiam ten papier wolno"), "waiting");
  const card = (await last(id)).id;
  const runId = await confirm(id, card);
  await until(() => agents.stats().orders === 1);
  const { view, close } = page(id);
  first.kill("SIGKILL");
  await first.exited;
  expect((await store.run(runId))!.status).toBe("running");
  await program();
  await ends(runId, "interrupted");
  await until(() => view.messages.length && said(view.messages.at(-1)!).includes("mogła już dotrzeć"));
  expect(said((await last(id)))).toContain("mogła już dotrzeć");
  await expect(confirm(id, card)).rejects.toThrow("już wysłana");
  await expect(tasks.again(runId)).rejects.toThrow("Nie wiadomo, czy zamówienie");
  await expect(tasks.again(runId, "pc-builder")).rejects.toThrow("Nie wiadomo, czy zamówienie");
  await Bun.sleep(300);
  expect(agents.stats().orders).toBe(1);
  await close();
}, 30_000);

test("a task that waited for its agent when the worker died is done by the next worker", async () => {
  const first = await program();
  const id = fresh();
  const slow = await ask(id, "papier wolno");
  await until(() => agents.stats().bodies.length === 1);
  const parked = await ask(id, "Potrzebuję papieru");
  await until(async () => await store.parked(parked));
  first.kill("SIGKILL");
  await first.exited;
  await program();
  await ends(parked, "ok");
  expect((await store.run(slow))!.status).toBe("interrupted");
}, 30_000);

test("closing the worker marks its task as interrupted, not as stopped by the user", async () => {
  const worker = await work();
  const runId = await ask(fresh(), "papier wolno");
  await until(() => agents.stats().bodies.length === 1);
  await worker.close();
  open.splice(0);
  expect((await store.run(runId))!.status).toBe("interrupted");
});

test("only one worker runs at a time", async () => {
  await work();
  await expect(startWorker(store)).rejects.toThrow("already running");
});

test("deleting a conversation while two agents work leaves nothing behind", async () => {
  await work();
  const id = fresh();
  const runId = await ask(id, "papier wolno");
  await until(() => agents.stats().bodies.length === 1);
  await ask(id, "toner");
  await tasks.stopAll(id);
  await store.deleteConversation(id);
  await Bun.sleep(150);
  expect(await store.messages(id)).toBeNull();
  expect(await store.run(runId)).toBeNull();
  expect(agents.stats().bodies).toHaveLength(1);
});

test("an answer cut in the middle of an emoji still ends its task", async () => {
  await work();
  const id = fresh();
  const runId = await ask(id, "papier");
  await ends(runId, "ok");
  const run = (await store.run(runId))!;
  await store.finish({ ...run, result: `${"x".repeat(599)}😀`.slice(0, 600) }, await last(id));
  expect((await store.run(runId))!.result).toBe("x".repeat(599));
});

/** The same store, whose given method fails once, as when the database goes away for a moment. */
const failingOnce = (method: "finish" | "claim") => {
  const flaky = new HubStore(db);
  const real = flaky[method].bind(flaky) as (...args: unknown[]) => Promise<unknown>;
  let failed = false;
  Object.assign(flaky, { [method]: async (...args: unknown[]) => { if (!failed) { failed = true; throw new Error("the database is away"); } return real(...args); } });
  return flaky;
};

test("without a restart, a task whose end could not be saved is closed, and one that could not start waits for the database", async () => {
  for (const method of ["finish", "claim"] as const) {
    const worker = await startWorker(failingOnce(method), { tidyMs: 100 });
    open.push(worker);
    const id = fresh();
    const lost = await ask(id, "papier");
    await ends(lost, method === "claim" ? "ok" : "interrupted");
    expect(said(await last(id))).not.toBe("");
    const next = await ask(id, "toner");
    await ends(next, "ok");
    await worker.close();
    open.pop();
  }
});

test("tidying leaves the work in progress alone", async () => {
  await work({ tidyMs: 20, concurrency: 1 });
  const runs = await Promise.all(Array.from({ length: 6 }, () => ask(fresh(), "papier")));
  for (const runId of runs) await ends(runId, "ok");
});

test("a Stop that comes while the chosen agent is being saved ends the task, and the agent never hears of it", async () => {
  const slow = new HubStore(db);
  const save = slow.saveRun.bind(slow);
  let stopped: Promise<unknown> | undefined;
  slow.saveRun = async (run) => {
    if (run.status === "queued" && !stopped) { stopped = tasks.stop(run.id); await stopped; await Bun.sleep(100); }
    await save(run);
  };
  open.push(await startWorker(slow));
  const id = fresh();
  const runId = await ask(id, "papier");
  await ends(runId, "aborted");
  await Bun.sleep(200);
  expect((await store.run(runId))!.status).toBe("aborted");
  expect(agents.stats().bodies).toEqual([]);
});

test("a worker that cannot reach the database gives its place back at once", async () => {
  const away = new HubStore(db);
  away.active = async () => { throw new Error("the database is away"); };
  await expect(startWorker(away)).rejects.toThrow("away");
  await work();
});

test("a task over its limit frees the place in the queue", async () => {
  await work({ concurrency: 1, limitMs: 400 });
  const [slow, next] = [fresh(), fresh()];
  const first = await ask(slow, "Potrzebuję papieru, wolno");
  await until(() => agents.stats().bodies.length);
  const second = await ask(next, "Potrzebuję papieru");
  await ends(first, "error");
  await ends(second, "ok");
});

const answering = (purpose: string, answer: object | null) => valueOf(modelCall(tracked(new MockLanguageModelV4({
  modelId: "claude-haiku-5-5",
  doGenerate: ({ abortSignal }) => answer
    ? Promise.resolve({ content: [{ type: "text", text: JSON.stringify(answer) }], finishReason: { unified: "stop", raw: "stop" }, usage: { inputTokens: { total: 40, noCache: 40, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 4, text: 4, reasoning: undefined } }, warnings: [] })
    : new Promise((_, refuse) => abortSignal!.addEventListener("abort", () => refuse(abortSignal!.reason))),
}), { app: "hub", model: "anthropic:claude-haiku-5-5", purpose })));
const calls = (run: string) => usage.all<object>("SELECT purpose, outcome, output, person, source FROM calls WHERE run_id = $1 ORDER BY at", [run]);

test("the model calls of a task are saved with it, also after Stop, and stay when the conversation is deleted", async () => {
  const toHub = answering("router", { matters: [{ target: "hub", reason: "x", text: "Opowiedz coś ciekawego" }], question: null });
  await work({ choose: (messages, context, signal) => route(messages, context, signal, toHub), hubCall: answering("answer", null) });
  const id = fresh();
  const run = await ask(id, "Opowiedz coś ciekawego");
  await until(async () => (await calls(run)).length === 1 && (await store.run(run))?.agentId === "hub");
  await until(async () => (await store.run(run))?.status === "running");
  await Bun.sleep(100);
  await tasks.stop(run);
  await ends(run, "aborted");
  await until(async () => (await calls(run)).length === 2);
  await store.deleteConversation(id);
  expect(await store.run(run)).toBeNull();
  expect(await calls(run)).toEqual([{ purpose: "router", outcome: "ok", output: 4, person: "ola", source: "web" }, { purpose: "answer", outcome: "aborted", output: 0, person: "ola", source: "web" }]);
  expect(await usageOfRun(run)).toMatchObject([{ app: "hub", calls: 2, cutOff: 1, output: 4 }]);
});
