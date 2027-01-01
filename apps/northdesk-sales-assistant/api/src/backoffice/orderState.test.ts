import { expect, spyOn, test } from "bun:test";
import type { Identity } from "auth-client";
import { countingBytes, createDeps, CUSTOMERS, PRODUCTS, STOCK } from "../agent/fixtures.ts";
import { type AgentDeps, createTools } from "../agent/tools.ts";
import { logAndSave } from "../chat/observer.ts";
import { AUTH } from "../core/tokens.ts";
import { stored } from "../core/stored.ts";
import { createMemoryQualityStore } from "../quality/store.ts";
import { openApp } from "../testing/app.ts";
import { sharedDatabase } from "../testing/programs.ts";
import type { AgentTools, OrderState } from "../../../shared/types.ts";
import { openBackofficeStore } from "./databaseStore.ts";
import { BACKOFFICE } from "./tokens.ts";

const NOW = new Date("2026-12-15T09:30:00Z");
const SENDER = "login-of-ola";
const proof = "office@cus-0001.example.com";
const asked = {
  customerId: "CUS-0001", proof,
  delivery: { recipient: "Jan Nowak", street: "ul. Lipowa 12/3", postalCode: "70-001", city: "Szczecin" },
  lines: [{ sku: "PAP-A3-080", quantity: 2 }],
} satisfies AgentTools["requestOrder"]["input"];
const as = (id: string, role: Identity["role"], guests: string[] = []): Identity => ({ id, role, guests, name: id, viaHub: true });

for (const kind of ["memory", "database"] as const) {
  async function northdesk() {
    const saved = kind === "database" && (await openBackofficeStore((await sharedDatabase())(), { customers: CUSTOMERS, products: PRODUCTS, stock: STOCK }, { randomBytes: countingBytes() }));
    const deps: AgentDeps = { ...createDeps(), ...saved };
    let who = as("staff", "admin");
    const { send } = await openApp(new Map<symbol, unknown>([[BACKOFFICE, deps], [AUTH, { origin: "http://127.0.0.1:3050", identify: async () => who }]]));
    const { onToolCall } = logAndSave(stored(createMemoryQualityStore()));
    const tools = createTools(deps, onToolCall, NOW, { sentBy: SENDER });
    async function call<Name extends "requestOrder" | "amendOrderRequest" | "cancelOrderRequest" | "getRecentOrders">(name: Name, input: AgentTools[Name]["input"]) {
      const execute = tools[name].execute as unknown as (input: AgentTools[Name]["input"], options: object) => Promise<AgentTools[Name]["output"]>;
      return execute(input, { toolCallId: crypto.randomUUID(), messages: [], context: {} });
    }
    return { deps, call, get: <Body = unknown>(person: Identity, path: string) => { who = person; return send<Body>("GET", path); } };
  }

  test(`an order is for its sender, also after signing in, and for an admin; for others it does not exist (${kind})`, async () => {
    const { deps, call, get } = await northdesk();
    const { id } = (await call("requestOrder", asked)).request;
    const path = `agent/order?id=${id}`;
    const { status, body } = await get<OrderState>(as(SENDER, "guest"), path);
    expect(status).toBe(200);
    expect(body).toEqual({
      id, status: "open", createdAt: NOW.toISOString(), total: 77.8, totalGross: 95.69, company: "Baltic Print Sp. z o.o.",
      lines: [{ name: expect.any(String), namePl: "Papier ksero A3 80 g, biały", unitPl: "ryza (500 ark.)", quantity: 2, unitPrice: 38.9 }],
    });
    expect((await get(as("ola", "user", [SENDER]), path)).body).toEqual(body);

    await call("amendOrderRequest", { requestId: id, proof, lines: [{ sku: "WRI-BP-BLU", quantity: 1 }] });
    await deps.orderRequests.decide(id, "accepted", new Date("2026-12-15T10:00:00Z"));
    for (const who of [as(SENDER, "user"), as("boss", "admin")]) {
      expect((await get<OrderState>(who, path)).body).toMatchObject({ status: "accepted", amendedAt: NOW.toISOString(), decidedAt: "2026-12-15T10:00:00.000Z", lines: [{}, {}] });
    }

    const unknown = "OR-ZZZZZZ";
    const nothing = await get<{ error: string }>(as("basia", "user"), `agent/order?id=${unknown}`);
    expect(nothing.status).toBe(404);
    for (const who of [as("basia", "user"), as("gosia", "guest")]) {
      const refused = await get<{ error: string }>(who, path);
      expect([refused.status, refused.body.error.replace(id, unknown)]).toEqual([404, nothing.body.error]);
    }
    for (const wrong of ["", "or-aaaaaa", "ORD-1001", `${id}x`]) expect((await get(as("boss", "admin"), `agent/order?id=${wrong}`)).status).toBe(400);
  });

  test(`an order from before the sender was kept is only for an admin (${kind})`, async () => {
    const { deps, get } = await northdesk();
    const execute = createTools(deps, undefined, NOW).requestOrder.execute as unknown as (input: object, options: object) => Promise<AgentTools["requestOrder"]["output"]>;
    const { id } = (await execute(asked, { toolCallId: "old", messages: [], context: {} })).request;
    expect(await Promise.all([await get(as(SENDER, "user"), `agent/order?id=${id}`), await get(as("boss", "admin"), `agent/order?id=${id}`)].map(({ status }) => status))).toEqual([404, 200]);
  });

  test(`no tool, list of the staff or log tells the login of the sender (${kind})`, async () => {
    const log = spyOn(console, "log").mockImplementation(() => {});
    const { deps, call, get } = await northdesk();
    const told: unknown[] = [];
    const sent = await call("requestOrder", asked);
    const { id } = sent.request;
    told.push(sent, await call("requestOrder", asked), await call("getRecentOrders", { customerId: "CUS-0001", proof }), await call("amendOrderRequest", { requestId: id, proof, lines: [{ sku: "WRI-BP-BLU", quantity: 1 }] }));
    const admin = as("boss", "admin");
    told.push(await get(admin, "order-requests"), await get(admin, `agent/order?id=${id}`), await call("cancelOrderRequest", { requestId: id, proof }), await get(admin, "order-requests/decided"), await get(admin, "customers/CUS-0001"));
    told.push(await deps.orderRequests.list(), log.mock.calls);
    log.mockRestore();
    expect(JSON.stringify(told)).toContain(id);
    expect(JSON.stringify(told)).not.toContain(SENDER);
    expect(JSON.stringify(told)).not.toContain("sentBy");
    expect(await deps.orderRequests.sentBy(id)).toBe(SENDER);
  });
}
