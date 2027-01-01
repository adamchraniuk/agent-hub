import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { startTestAuth, type TestAuth } from "auth-client/testing";
import { testDatabase } from "database/testing";
import type { HubMessage, WaitingThing } from "../../../lib/contract";
import { answerWith } from "../../../lib/agents/waiting";
import { store } from "../../../lib/store/db";
import northdesk from "../../../testing/recorded/northdesk.json";
import { plotWaits } from "../../../testing/desk";
import { startFakeAgents } from "../../../testing/fakeAgents";
import { GET as own } from "./route";
import { GET as atAgent } from "./[agentId]/route";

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
const ownOf = async (id: string) => (await (await own(new Request("http://127.0.0.1:3040/api/waiting", { headers: headers(id) }))).json()) as WaitingThing[];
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
  agentSays({ things: [DUPLICATE] });
  const { view, ...thing } = DUPLICATE;
  for (const [id, role] of [["ola", "user"], ["gosia", "guest"]] as const) {
    const response = await asked(id, "invoices", role);
    expect([response.status, await response.json()]).toEqual([200, [{ ...thing, opens: { view } }]]);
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
  expect([response.status, await response.json()]).toEqual([200, [{ ...thing, opens: { plot: id, variant } }]]);
  await quietly(async () => {
    agentSays({ plots: [DUPLICATE] });
    expect((await asked("ola", "parcel")).status).toBe(502);
  });
  const answer = answerWith(["plot"]);
  expect(answer.parse({ things: [{ ...thing, plot: id }] })).toEqual({ things: [{ ...thing, opens: { plot: id } }] } as never);
  for (const wrong of [DUPLICATE, { ...plot, kind: "invoices" }, { ...plot, plot: "//example.com" }, { ...plot, variant: -1 }, { ...plot, variant: 0.5 }, thing]) expect(answer.safeParse({ things: [wrong] }).success).toBe(false);
});
