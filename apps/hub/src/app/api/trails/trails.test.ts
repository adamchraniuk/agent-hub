import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { startTestAuth, type TestAuth } from "auth-client/testing";
import { testDatabase } from "database/testing";
import type { HubMessage, MonthReportData, Trail, TrailInvoice } from "../../../lib/contract";
import { auth } from "../../../lib/access";
import { store } from "../../../lib/store/db";
import { hubDatabase } from "../../../testing/store";
import { COST, cost, letter, ORDER, order, report, SALE, sale } from "../../../testing/trail";

const FOREIGN = "OR-AAAAAA";
const LONELY = "0a1b2c3d-0000-4000-8000-000000000003";
/** What the agents have, by its owner. An agent answers for the person in the token, as the real ones do. */
let orders: Record<string, { owner: string; now: object }>;
let books: { owner: string; order: string | null; invoices: TrailInvoice[] }[];
let silent: string[];
let asked: string[];
const agent = Bun.serve({
  port: 0, hostname: "127.0.0.1",
  async fetch(request) {
    const { pathname, searchParams } = new URL(request.url);
    const name = pathname.split("/")[1]!;
    asked.push(name);
    if (silent.includes(name)) return Response.json({ error: "Awaria" }, { status: 500 });
    const who = await auth().identify(request.headers);
    const none = () => Response.json({ error: "Nie ma" }, { status: 404 });
    if (!who) return Response.json({ error: "Zaloguj się." }, { status: 401 });
    if (name === "northdesk") {
      const found = orders[searchParams.get("id")!];
      return found && (found.owner === who.id || who.role === "admin") ? Response.json(found.now) : none();
    }
    const found = books.find((one) => one.owner === who.id && (searchParams.has("order") ? one.order === searchParams.get("order") : one.invoices.some(({ id }) => id === searchParams.get("invoice"))));
    return found ? Response.json({ order: found.order, invoices: found.invoices }) : none();
  },
});
const NAMES = ["AUTH_URL", "AUTH_SERVICE_KEY", "DATABASE_URL", "NORTHDESK_URL", "INVOICES_URL"];
const before = { ...process.env };
const people: Record<string, Record<string, string>> = {};
let login: TestAuth;
const forget = () => Object.assign(globalThis, { hubStore: undefined, hubAuth: undefined });

const card = (id: string, over: object = {}) => ({ type: "tool-requestOrder", toolCallId: "t", state: "output-available", input: {}, output: { request: { ...order({ status: "open", decidedAt: undefined }), id, customer: { id: "C", company: "Testowa Papiernia", city: "Łódź" }, ...over } } });
/** A question, the card, and the decision on it, as the task log keeps them. */
async function talk(owner: string, conversationId: string, id: string) {
  const run = { id: `${conversationId}-1`, conversationId, messageId: `${conversationId}-a`, agentId: "northdesk" as const, route: null, status: "ok" as const, startedAt: "2026-12-10T08:12:00.000Z", ms: 1, steps: [] };
  await store().ask({ ...run, status: "waiting", request: "Zamawiam 30 ryz papieru" }, { id: `${conversationId}-q`, role: "user", parts: [] }, "Papier", owner);
  await store().saveMessage(conversationId, { id: run.messageId, role: "assistant", parts: [{ ...card(id), state: "approval-requested", output: undefined, approval: { id: "ok" } }] } as unknown as HubMessage);
  const decision = { ...run, id: `${conversationId}-2`, decides: true, request: "Potwierdzenie na karcie", startedAt: "2026-12-10T08:14:00.000Z" };
  await store().decide(decision, "ok", true);
  await store().finish({ ...decision, ref: id }, { id: run.messageId, role: "assistant", parts: [card(id)] } as unknown as HubMessage);
}
const keep = (owner: string, kind: "monthReport" | "companyMessage", content: object, key = "k") => store().artifacts.save({ owner, agentId: "invoices", kind, key, name: kind, content });

beforeAll(async () => {
  login = await startTestAuth({ serviceKey: "test-key" });
  forget();
  const base = `http://127.0.0.1:${agent.port}`;
  Object.assign(process.env, { AUTH_URL: login.url, AUTH_SERVICE_KEY: "test-key", DATABASE_URL: await testDatabase(), NORTHDESK_URL: `${base}/northdesk`, INVOICES_URL: `${base}/invoices` });
  for (const [id, role] of [["ola", "user"], ["jan", "user"], ["gosc", "guest"], ["boss", "admin"]] as const) people[id] = login.signIn({ role, id });
});
beforeEach(async () => {
  for (const id of ["ola", "jan", "gosc", "boss"]) {
    for (const one of await store().conversations(id)) await store().deleteConversation(one.id);
    for (const one of await store().artifacts.list(id)) await store().artifacts.remove(one.id, id);
  }
  orders = { [ORDER]: { owner: "ola", now: order() }, [FOREIGN]: { owner: "jan", now: order({ id: FOREIGN }) } };
  books = [{ owner: "ola", order: ORDER, invoices: [sale(), cost()] }];
  silent = [];
  asked = [];
});
afterAll(async () => {
  await agent.stop(true);
  await login.stop();
  for (const name of NAMES) if (before[name] === undefined) delete process.env[name]; else process.env[name] = before[name];
  forget();
});

async function get(who: string, kind: "order" | "invoice", id: string, query = "") {
  const { GET } = (await import(`./${kind}/[id]/route.ts`)) as typeof import("./order/[id]/route");
  const response = await GET(new Request(`http://127.0.0.1:3040/api/trails/${kind}/${id}${query}`, { headers: people[who] }), { params: Promise.resolve({ id }) });
  return { status: response.status, body: (await response.json()) as Trail & { error?: string } };
}
const quietly = async <T,>(work: () => Promise<T>) => {
  const logged = spyOn(console, "error").mockImplementation(() => {});
  try { return await work(); } finally { logged.mockRestore(); }
};

test("a trail has the request, the order, both invoices with their books, the report and the letter", async () => {
  await talk("ola", "c1", ORDER);
  await keep("ola", "monthReport", report());
  await keep("ola", "companyMessage", letter());
  const { status, body } = await get("ola", "order", ORDER);
  expect(status).toBe(200);
  expect(body).toMatchObject({ order: ORDER, silent: [], request: { text: "Zamawiam 30 ryz papieru", at: "2026-12-10T08:12:00.000Z", conversation: { id: "c1", title: "Papier" } }, placed: { from: "agent", now: { status: "accepted" } } });
  expect(body.invoices!.map(({ direction, company }) => [direction, company])).toEqual([["sales", "Northdesk"], ["cost", "Testowa Papiernia"]]);
  expect(body.artifacts!.map(({ kind }) => kind).toSorted()).toEqual(["companyMessage", "monthReport"]);
  const kept = body.artifacts!.find(({ kind }) => kind === "monthReport")!.content as MonthReportData;
  expect(kept.invoices.map(({ id }) => id)).toEqual([COST]);
  for (const id of [SALE, COST]) expect((await get("ola", "invoice", id)).body).toEqual(body);
});

test("somebody else's order and invoice look like ones that do not exist, for a guest and a user", async () => {
  await talk("ola", "c1", ORDER);
  await keep("ola", "monthReport", report());
  for (const who of ["jan", "gosc"]) {
    const none = await get(who, "order", "OR-ZZZZZZ");
    expect(none.status).toBe(404);
    expect(await get(who, "order", ORDER)).toEqual(none);
    for (const id of [COST, LONELY, "x", "..%2F.."]) expect(await get(who, "invoice", id)).toEqual(none);
    expect(await get(who, "order", "or-or3mot")).toEqual(none);
  }
});

test("an admin sees somebody else's order from the order on, without the request, the invoices and the artifacts", async () => {
  await talk("ola", "c1", ORDER);
  await keep("ola", "monthReport", report());
  const { body } = await get("boss", "order", ORDER);
  expect(body).toMatchObject({ request: null, placed: { from: "agent" }, invoices: [], artifacts: [], silent: [] });
  expect(JSON.stringify(body)).not.toContain("Zamawiam");
  expect((await get("boss", "invoice", COST)).status).toBe(404);
});

test("a badly written address never reaches an agent", async () => {
  await get("boss", "order", "OR-OR3MO");
  await get("boss", "invoice", "1 OR 1=1");
  expect(asked).toEqual([]);
  expect((await get("ola", "order", ORDER, "?ask=writing")).status).toBe(400);
});

test("a silent agent leaves the rest, and trying again asks only this one", async () => {
  await talk("ola", "c1", ORDER);
  silent = ["northdesk"];
  const first = await quietly(() => get("ola", "order", ORDER));
  expect(first.body).toMatchObject({ silent: ["northdesk"], placed: { from: "chat", now: { status: "open", company: "Testowa Papiernia" } } });
  expect(first.body.invoices).toHaveLength(2);
  silent = [];
  asked = [];
  const again = (await get("ola", "order", ORDER, "?ask=northdesk")).body;
  expect(asked).toEqual(["northdesk"]);
  expect(again).toMatchObject({ silent: [], placed: { from: "agent" } });
  expect("invoices" in again).toBe(false);

  silent = ["invoices"];
  expect((await quietly(() => get("ola", "order", ORDER))).body).toMatchObject({ silent: ["invoices"], placed: { from: "agent" }, invoices: [] });
  silent = ["northdesk", "invoices"];
  const stranger = await quietly(() => get("jan", "order", ORDER));
  expect(stranger.body).toEqual({ order: ORDER, silent: ["northdesk", "invoices"], request: null, placed: null, invoices: [], artifacts: [] });
});

test("an order from before its sender was kept is shown as the conversation has it", async () => {
  await talk("ola", "c1", ORDER);
  delete orders[ORDER];
  expect((await get("ola", "order", ORDER)).body).toMatchObject({ silent: [], placed: { from: "chat" } });
  await store().deleteConversation("c1");
  expect((await get("ola", "order", ORDER)).body).toMatchObject({ request: null, placed: null });
});

test("an invoice without an order has a trail of its own, and a rejected one stays", async () => {
  books.push({ owner: "ola", order: null, invoices: [cost({ id: LONELY, state: "rejected", findings: [], ifPaid: [] })] });
  expect((await get("ola", "invoice", LONELY)).body).toMatchObject({ order: null, silent: [], invoices: [{ state: "rejected", findings: [], ifPaid: [] }] });
  expect(asked).toEqual(["invoices"]);
});

test("a report counts by the newest version that has the invoice, and the message by its newest words", async () => {
  await keep("ola", "monthReport", report());
  await keep("ola", "monthReport", { ...report(), waiting: 1 });
  await keep("ola", "monthReport", report([]));
  await keep("ola", "companyMessage", letter());
  await keep("ola", "companyMessage", letter({ body: "Prosimy o zapłatę.", edited: true }));
  const { artifacts } = (await get("ola", "order", ORDER)).body;
  expect(artifacts!.find(({ kind }) => kind === "monthReport")).toMatchObject({ version: 2, last: 3, others: [1], content: { waiting: 1 } });
  expect(artifacts!.find(({ kind }) => kind === "companyMessage")).toMatchObject({ version: 2, last: 2, others: [1], content: { body: "Prosimy o zapłatę.", edited: true } });
});

test("reading a trail with what would be if it were paid changes nothing in the database, and nobody learns who sent the order", async () => {
  await talk("ola", "c1", ORDER);
  await keep("ola", "monthReport", report());
  orders[ORDER]!.now = { ...order(), sentBy: "ola-secret" };
  const db = store() as unknown as { db: Awaited<ReturnType<typeof hubDatabase>> };
  const rows = async () => JSON.stringify(await Promise.all(["conversations", "messages", "runs", "artifacts", "artifact_versions"].map((table) => db.db.all(`SELECT * FROM ${table} ORDER BY 1, 2`))));
  const was = await rows();
  const { body } = await get("ola", "order", ORDER);
  expect(body.invoices![1]!.ifPaid).toHaveLength(1);
  expect(JSON.stringify(body)).not.toMatch(/sentBy|ola-secret/);
  expect(await rows()).toBe(was);
});
