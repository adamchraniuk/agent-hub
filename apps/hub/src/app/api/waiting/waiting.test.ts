import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { startTestAuth, type TestAuth } from "auth-client/testing";
import { testDatabase } from "database/testing";
import type { HubMessage, WaitingAnswer } from "../../../lib/contract";
import { answerWith } from "../../../lib/agents/waiting";
import { store } from "../../../lib/store/db";
import northdesk from "../../../testing/recorded/northdesk.json";
import { CLEARABLE, plotWaits } from "../../../testing/desk";
import { startFakeAgents } from "../../../testing/fakeAgents";
import { GET as own } from "./route";
import { after, polishDay } from "../../../lib/waiting/later";
import { GET as atAgent } from "./[agentId]/route";
import { POST as settle } from "./[agentId]/[id]/route";
import { POST as later } from "./later/route";

const agents = startFakeAgents();
let login: TestAuth;
const before = { ...process.env };
beforeAll(async () => {
  login = await startTestAuth({ serviceKey: "test-key" });
  Object.assign(globalThis, { hubStore: undefined, hubAuth: undefined, hubTasks: undefined });
  Object.assign(process.env, agents.urls, { AUTH_URL: login.url, AUTH_SERVICE_KEY: "test-key", DATABASE_URL: await testDatabase(), REDIS_URL: "redis://127.0.0.1:1" });
  await card("ola", "c-ola", "2026-12-30T10:00:00.000Z");
});
afterAll(async () => { process.env = before; await agents.stop(); await login.stop(); });
beforeEach(() => agents.reset());

const headers = (id: string, role: "guest" | "user" = "user") => ({ host: "127.0.0.1:3040", "accept-language": "pl", ...login.signIn({ id, role }) });
const ownOf = async (id: string) => ((await (await own(new Request("http://127.0.0.1:3040/api/waiting", { headers: headers(id) }))).json()) as WaitingAnswer).things;
const asked = (id: string, agentId = "invoices", role: "guest" | "user" = "user") => atAgent(new Request(`http://127.0.0.1:3040/api/waiting/${agentId}`, { headers: headers(id, role) }), { params: Promise.resolve({ agentId }) });

/** A conversation with an order that waits for a click. */
async function card(owner: string, conversationId: string, startedAt: string) {
  const run = { id: `r-${conversationId}`, conversationId, messageId: `a-${conversationId}`, agentId: "northdesk" as const, route: null, status: "queued" as const, startedAt, ms: 1, steps: [], request: "Papier" };
  await store().ask(run, { id: `q-${conversationId}`, role: "user", parts: [{ type: "text", text: "Papier" }] }, "Papier", owner);
  const parts = [
    { type: "tool-checkAvailability", toolCallId: "stock", state: "output-available", ...northdesk.checkAvailability },
    { type: "tool-requestOrder", toolCallId: "order", state: "approval-requested", input: northdesk.requestOrder.input, approval: { id: "yes" } },
  ];
  await store().finish({ ...run, status: "waiting" }, { id: run.messageId, role: "assistant", metadata: { agentId: "northdesk", runId: run.id }, parts } as unknown as HubMessage);
}

const DUPLICATE = { id: "f", kind: "blocking", title: "Duplikat: Chmurnik Software", company: "Northdesk", detail: "CS/1", amount: "10,00 zł", action: "Sprawdź uwagę", many: 1, since: "2026-12-01", view: { company: "c", month: "2026-12", invoice: "i" }, invoice: "i" };
const agentSays = (waiting: object) => Object.assign(agents.stats().waiting, waiting);
const quietly = async <T,>(work: () => Promise<T>) => {
  const logged = spyOn(console, "error").mockImplementation(() => {});
  try { return await work(); } finally { logged.mockRestore(); }
};

test("a card without a decision waits with its company, goods and sum, only for its owner, and no agent is asked", async () => {
  const [found, ...others] = await ownOf("ola");
  expect(others).toEqual([]);
  expect(found).toMatchObject({ kind: "order", title: "Zamówienie do potwierdzenia", company: "Testowa Papiernia", since: "2026-12-30T10:00:00.000Z", opens: { conversation: "c-ola" } });
  expect(found!.detail).toStartWith("Papier ksero A4 80 g, biały, 30 ryz");
  expect(found!.amount.replace(/\s/g, " ")).toBe("697,41 zł");
  expect(await ownOf("jan")).toEqual([]);
});

test("a decided card does not wait, and neither does one whose conversation was deleted", async () => {
  await card("ewa", "c-ewa", "2026-12-30T11:00:00.000Z");
  await card("ewa", "c-ewa-2", "2026-12-30T12:00:00.000Z");
  expect(await ownOf("ewa")).toHaveLength(2);
  await store().decide({ id: "r-decided", conversationId: "c-ewa", messageId: "a-c-ewa", agentId: "northdesk", route: null, status: "queued", startedAt: "2026-12-30T13:00:00.000Z", ms: 0, steps: [], request: "Tak", decides: true }, "yes", true);
  expect((await ownOf("ewa")).map(({ opens }) => opens)).toEqual([{ conversation: "c-ewa-2" }]);
  await store().deleteConversation("c-ewa-2");
  expect(await ownOf("ewa")).toEqual([]);
});

test("the things of an agent come with the place where they open, for a guest too", async () => {
  const said = { ...DUPLICATE, matters: ["i1", "i2"] };
  agentSays({ things: [said], matters: 7 });
  const { view, ...thing } = said;
  for (const [id, role] of [["ola", "user"], ["gosia", "guest"]] as const) {
    const response = await asked(id, "invoices", role);
    expect([response.status, await response.json()]).toEqual([200, { things: [{ ...thing, opens: { view } }], matters: 7 }]);
  }
  expect((await asked("ola", "writing")).status).toBe(404);
});

test("an agent that is silent for three seconds, or says something unknown, is an error and not an empty list", async () => {
  await quietly(async () => {
    agentSays({ things: [{ ...DUPLICATE, kind: "order" }] });
    expect((await asked("ola")).status).toBe(502);
    agentSays({ silent: true });
    const began = Date.now();
    expect((await asked("ola")).status).toBe(502);
    expect(Date.now() - began).toBeWithin(2900, 4500);
  });
});

test("the agent of plots names only plots, each with the variant to begin with", async () => {
  const plot = plotWaits();
  const { plot: id, variant, ...thing } = plot;
  agentSays({ plots: [plot] });
  const response = await asked("gosia", "parcel", "guest");
  expect([response.status, await response.json()]).toEqual([200, { things: [{ ...thing, opens: { plot: id, variant } }], matters: 1 }]);
  agentSays({ counting: 1 });
  expect(await (await asked("gosia", "parcel", "guest")).json()).toEqual({ things: [], counting: true });
  await quietly(async () => {
    agentSays({ plots: [DUPLICATE] });
    expect((await asked("ola", "parcel")).status).toBe(502);
  });
  const answer = answerWith(["plot"]);
  expect(answer.parse({ things: [{ ...thing, plot: id }] })).toEqual({ things: [{ ...thing, opens: { plot: id } }] } as never);
  for (const wrong of [DUPLICATE, { ...plot, kind: "invoices" }, { ...plot, plot: "//example.com" }, { ...plot, variant: -1 }, { ...plot, variant: 0.5 }, thing]) expect(answer.safeParse({ things: [wrong] }).success).toBe(false);
});

const sent = (who: string, body: unknown, more = {}) => new Request("http://127.0.0.1:3040/api/waiting/later", { method: "POST", headers: { ...headers(who), "content-type": "application/json", ...more }, body: JSON.stringify(body) });
const putOff = async (who: string, things: object[], until: string | null) => (await later(sent(who, { things, until }))).status;
const fine = async (who: string, id: string, reason: unknown, agentId = "invoices"): Promise<[number, { error?: string }]> => {
  const response = await settle(sent(who, { fine: reason }), { params: Promise.resolve({ agentId, id }) });
  return [response.status, await response.json()];
};
const seen = async (who: string, role: "guest" | "user" = "user") => ((await (await asked(who, "invoices", role)).json()) as WaitingAnswer).things;
const tomorrow = () => after(polishDay(), 1);
const PILE = { ...DUPLICATE, id: "pile", kind: "invoices", many: 5 };

test("what a person puts off is away only for them, and comes back when they say so", async () => {
  agentSays({ things: [DUPLICATE] });
  expect(await putOff("ola", [{ kind: "blocking", id: "f", many: 1 }], tomorrow())).toBe(200);
  expect((await seen("ola"))[0]!.later).toEqual({ until: tomorrow() });
  expect((await seen("jan"))[0]!.later).toBeUndefined();
  await putOff("jan", [{ kind: "blocking", id: "f", many: 1 }], null);
  expect((await seen("ola"))[0]!.later).toEqual({ until: tomorrow() });
  await putOff("ola", [{ kind: "blocking", id: "f", many: 1 }], null);
  expect((await seen("ola"))[0]!.later).toBeUndefined();
  expect(agents.stats().bodies).toEqual([]);

  const [order] = await ownOf("ola");
  await putOff("ola", [order!].map(({ kind, id, many }) => ({ kind, id, many })), tomorrow());
  expect((await ownOf("ola"))[0]).toEqual({ ...order!, later: { until: tomorrow() } });
  await putOff("ola", [order!].map(({ kind, id, many }) => ({ kind, id, many })), null);
});

test("a Finding with other values, and a row that now stands for more, come back at once", async () => {
  agentSays({ things: [DUPLICATE, PILE] });
  await putOff("iza", [{ kind: "blocking", id: "f", many: 1 }, { kind: "invoices", id: "pile", many: 5 }], after(polishDay(), 7));
  expect((await seen("iza")).every(({ later }) => later)).toBe(true);
  agentSays({ things: [{ ...DUPLICATE, id: "f2" }, { ...PILE, many: 4 }] });
  expect((await seen("iza")).map(({ later }) => !!later)).toEqual([false, true]);
  agentSays({ things: [{ ...PILE, many: 6 }] });
  expect((await seen("iza")).map(({ later }) => !!later)).toEqual([false]);
});

test("a day that has passed, one too far away, an empty list, a foreign page and a visit without a session put nothing off", async () => {
  const one = [{ kind: "blocking", id: "f", many: 1 }];
  for (const until of [polishDay(), after(polishDay(), 367), "2027-02-30", "jutro"]) expect(await putOff("ola", one, until)).toBe(400);
  for (const things of [[], [{ ...one[0], kind: "other" }], [{ ...one[0], many: 0 }], [{ ...one[0], id: "x".repeat(501) }]]) expect(await putOff("ola", things, tomorrow())).toBe(400);
  expect((await later(sent("ola", { things: one, until: tomorrow() }, { origin: "https://example.com" }))).status).toBe(401);
  expect((await settle(sent("ola", { fine: "Znam" }, { origin: "https://example.com" }), { params: Promise.resolve({ agentId: "invoices", id: "f" }) })).status).toBe(401);
  agentSays({ things: [DUPLICATE] });
  expect((await seen("ola"))[0]!.later).toBeUndefined();
});

test("what a guest put off goes to their account, where the choice of the account counts more", async () => {
  await putOff("visit", [{ kind: "blocking", id: "f", many: 1 }, { kind: "invoices", id: "pile", many: 5 }], after(polishDay(), 7));
  await putOff("ula", [{ kind: "invoices", id: "pile", many: 5 }], tomorrow());
  await store().adopt({ id: "ula", role: "user", guests: ["visit"] });
  expect((await store().later.of("ula")).map(({ id, until }) => [id, until]).toSorted()).toEqual([["f", after(polishDay(), 7)], ["pile", tomorrow()]]);
  expect(await store().later.of("visit")).toEqual([]);
});

test("only a thing that the agent lets a person close is closed on the desk, and the agent can open it again", async () => {
  agentSays({ things: CLEARABLE.map((thing) => ({ ...thing })).concat(DUPLICATE as never), closed: [] });
  expect(await fine("ola", "alone", "  Znam sprawę  ")).toEqual([200, {}]);
  expect(agents.stats().bodies).toMatchObject([{ path: "/invoices/api/agent/waiting/alone", body: { fine: "Znam sprawę" } }]);
  expect((await seen("ola")).some(({ id }) => id === "alone")).toBe(false);
  expect((await fine("ola", "alone", null))[0]).toBe(200);
  expect((await seen("ola")).some(({ id }) => id === "alone")).toBe(true);
  const before = agents.stats().bodies.length;
  for (const id of ["f", "not-there", "../order"]) expect(await fine("ola", id, "Znam")).toEqual([404, { error: "Tej rzeczy już tu nie ma albo nie można jej zamknąć na biurku." }]);
  for (const reason of ["", "  ", "x".repeat(501), 1, undefined]) expect((await fine("ola", "alone", reason))[0]).toBe(400);
  for (const agentId of ["parcel", "writing", "hub"]) expect((await fine("ola", "alone", "Znam", agentId))[0]).toBe(404);
  expect(agents.stats().bodies).toHaveLength(before);
});

test("the desk takes the new fields within their limits, and an agent from before them works as it did", () => {
  const answer = answerWith(["blocking", "finding", "invoices"]);
  const [alone] = CLEARABLE.filter(({ id }) => id === "asked");
  const { view, alike, ...thing } = alone!;
  const { view: queue, ...rest } = alike!;
  expect(answer.parse({ things: [alone] })).toEqual({ things: [{ ...thing, invoice: undefined, alike: { ...rest, opens: { view: queue } }, opens: { view } }] } as never);
  const { view: old, ...older } = DUPLICATE;
  expect(answer.parse({ things: [DUPLICATE] })).toEqual({ things: [{ ...older, opens: { view: old } }] } as never);
  const wrong = [{ fine: { reasons: Array(6).fill("a") } }, { fine: { reasons: ["x".repeat(101)] } }, { fine: { reasons: [""] } }, { answer: { asked: "wczoraj", until: "2027-01-06" } }, { alike: { ...alike, key: "" } }];
  for (const over of wrong) expect(answer.safeParse({ things: [{ ...alone, ...over }] }).success).toBe(false);
});
