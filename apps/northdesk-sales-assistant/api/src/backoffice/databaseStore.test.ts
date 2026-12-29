import { describe, expect, test } from "bun:test";
import type { Database } from "database";
import type { AgentTools, Customer } from "../../../shared/types.ts";
import { countingBytes, createDeps, CUSTOMERS, PRODUCTS, STOCK } from "../agent/fixtures.ts";
import { type AgentDeps, createTools } from "../agent/tools.ts";
import { sharedDatabase } from "../testing/programs.ts";
import { type BackofficeOptions, type BackofficeSeed, openBackofficeStore } from "./databaseStore.ts";
import type { OrderRequestDraft } from "./types.ts";

const NOW = new Date("2026-12-15T09:30:00Z");
const NEW_CUSTOMER: Omit<Customer, "id"> = {
  company: "Lipowa Studio",
  taxId: "5261040828",
  city: "Kraków",
  contact: { name: "Jan Nowak", email: "jan.nowak@example.com", phone: "" },
  customerSince: "2026-12-15",
  createdFromChat: "2026-12-15T09:30:00.000Z",
};

function draft(customer: Customer): OrderRequestDraft {
  return {
    customer: { id: customer.id, company: customer.company, city: customer.city },
    contact: { name: customer.contact.name, email: customer.contact.email },
    verification: "new_customer",
    delivery: { recipient: customer.contact.name, street: "ul. Lipowa 12/3", postalCode: "15-001", city: "Białystok" },
    lines: [
      { sku: "PAP-A3-080", name: "Copy paper A3 80 g, white", namePl: "Papier ksero A3 80 g, biały", unitPl: "ryza (500 ark.)", quantity: 2, unitPrice: 38.9, fromStock: 2, toOrder: 0 },
    ],
    total: 77.8,
    totalGross: 95.69,
    expectedDate: "2026-12-15",
    deliveryDate: "2026-12-16",
  };
}

const open = (database: Database, seed: Partial<BackofficeSeed> = {}, options?: BackofficeOptions) =>
  openBackofficeStore(database, { customers: CUSTOMERS, products: PRODUCTS, stock: STOCK, ...seed }, options);

test("accounts created in the chat and order requests survive a reopen; seed accounts are not stored", async () => {
  const database = await sharedDatabase();
  const [one, two] = [database(), database()];
  const first = await open(one, {}, { randomBytes: countingBytes() });
  const second = await open(two, {}, { randomBytes: countingBytes() });
  const created = await first.customers.add(NEW_CUSTOMER);
  expect(created.id).toBe("CUS-0004");
  expect((await second.customers.search("lipowa", 5)).map((customer) => customer.id)).toEqual(["CUS-0004"]);
  const request = await second.orderRequests.add(draft(created), NOW);
  // Both programs count their ids from the start here, so the second request finds its first id taken.
  await first.orderRequests.add(draft(CUSTOMERS[0]!), new Date("2026-12-15T09:31:00Z"));
  expect((await first.orderRequests.decide(request.id, "accepted", new Date("2026-12-15T10:00:00Z"))).ok).toBe(true);
  await Promise.all([one.close(), two.close()]);

  const three = database();
  const reopened = await open(three);
  expect(await reopened.customers.get("cus-0004")).toEqual(created);
  expect(await reopened.customers.list()).toHaveLength(CUSTOMERS.length + 1);
  expect((await reopened.orderRequests.list()).map((item) => [item.id, item.customer.id, item.status, item.verification])).toEqual([
    ["OR-AAAAAA", "CUS-0004", "accepted", "new_customer"],
    ["OR-AAAAAB", "CUS-0001", "open", "new_customer"],
  ]);
  expect((await reopened.orderRequests.ofCustomer("cus-0001")).map((item) => item.id)).toEqual(["OR-AAAAAB"]);
  expect((await reopened.customers.add({ ...NEW_CUSTOMER, taxId: "1111111111" })).id).toBe("CUS-0005");
  expect(await three.all("SELECT id FROM customers ORDER BY number")).toEqual([{ id: "CUS-0004" }, { id: "CUS-0005" }]);
  expect(await three.all("SELECT id, customer_id FROM order_requests ORDER BY number")).toEqual([
    { id: "OR-AAAAAA", customer_id: "CUS-0004" },
    { id: "OR-AAAAAB", customer_id: "CUS-0001" },
  ]);
});

test("seed accounts come from the data on every start, so a fix there reaches a saved database", async () => {
  const database = await sharedDatabase();
  await (await open(database())).customers.add(NEW_CUSTOMER);

  const renamed = CUSTOMERS.map((customer) => (customer.id === "CUS-0001" ? { ...customer, city: "Sopot" } : customer));
  const reopened = await open(database(), { customers: renamed });
  expect((await reopened.customers.get("CUS-0001"))?.city).toBe("Sopot");
  expect((await reopened.customers.get("CUS-0004"))?.company).toBe("Lipowa Studio");

  const clashing = [...CUSTOMERS, { ...CUSTOMERS[0]!, id: "CUS-0004", taxId: "2222222222" }];
  await expect(open(database(), { customers: clashing })).rejects.toThrow("Two customers have the id CUS-0004");
});

test("an empty database starts from the seed alone", async () => {
  const store = await open((await sharedDatabase())(), {}, { randomBytes: countingBytes() });
  expect(await store.customers.list()).toEqual(CUSTOMERS);
  expect(await store.orderRequests.list()).toEqual([]);
  const request = await store.orderRequests.add(draft(CUSTOMERS[2]!), NOW);
  expect(request.id).toBe("OR-AAAAAA");
  expect(await store.orderRequests.cancel("or-aaaaaa", new Date("2026-12-15T09:40:00Z"))).toMatchObject({ ok: true, request: { status: "cancelled" } });
  expect((await store.orderRequests.get(request.id))?.status).toBe("cancelled");
  expect(await store.orderRequests.cancel("OR-404", NOW)).toEqual({ ok: false, reason: "not_found" });
});

test("a stock recount survives a restart, next to accounts and order requests, until the seed has a newer count", async () => {
  const database = await sharedDatabase();
  const today = () => new Date("2026-12-16T09:00:00Z");
  const first = await open(database(), {}, { today });
  const request = await first.inventory.requestUpdate("PAP-A3-080", "Różnica na półce");
  await first.inventory.resolveRequest(request.id, 7);
  await first.customers.add(NEW_CUSTOMER);

  const store = await open(database(), {}, { today });
  expect((await store.inventory.stock()).get("PAP-A3-080")).toMatchObject({ onHand: 7, lastCountedAt: "2026-12-16" });
  expect(await store.inventory.listRequests()).toMatchObject([{ id: request.id, status: "resolved" }]);
  expect((await store.customers.get("CUS-0004"))?.company).toBe("Lipowa Studio");
  const stock = STOCK.map((record) => (record.sku === "PAP-A3-080" ? { ...record, onHand: 90, lastCountedAt: "2026-12-20" } : record));
  expect((await (await open(database(), { stock }, { today })).inventory.stock()).get("PAP-A3-080")?.onHand).toBe(90);
});

test("a count made in one program is what the other one sells from, and the latest count wins", async () => {
  const database = await sharedDatabase();
  const [one, two] = [await open(database()), await open(database())];
  for (const counted of [7, 12]) await one.inventory.resolveRequest((await two.inventory.requestUpdate("PAP-A3-080", "?")).id, counted);
  expect((await two.inventory.stock()).get("PAP-A3-080")?.onHand).toBe(12);
  expect((await two.inventory.listRequests()).map((item) => item.resolution?.previousOnHand)).toEqual([50, 7]);
});

describe("two programs at once", () => {
  async function programs() {
    const database = await sharedDatabase();
    const { orders, patterns, supply } = createDeps();
    const start = async () => {
      const deps: AgentDeps = { ...(await open(database())), orders, patterns, supply };
      return { deps, tools: createTools(deps, undefined, NOW) };
    };
    return [await start(), await start()] as const;
  }
  type Program = Awaited<ReturnType<typeof programs>>[number];

  function call<Name extends "requestOrder" | "amendOrderRequest">({ tools }: Program, name: Name, input: AgentTools[Name]["input"]) {
    const execute = tools[name].execute as unknown as (input: unknown, options: object) => Promise<AgentTools[Name]["output"]>;
    return execute(input, { toolCallId: "call-1", messages: [], context: {} });
  }
  const eightTimes = <Result>(all: readonly Program[], work: (program: Program, index: number) => Promise<Result>) =>
    Promise.all(Array.from({ length: 8 }, (_, index) => work(all[index % all.length]!, index)));

  const delivery = { recipient: "Jan Nowak", street: "ul. Lipowa 12/3", postalCode: "15-001", city: "Białystok" };
  const known = { customerId: "CUS-0001", proof: "office@cus-0001.example.com", delivery };
  const paper = [{ sku: "PAP-A3-080", quantity: 2 }];
  const newCustomer = { company: "Lipowa Studio", taxId: "5261040828", city: "Kraków", contactName: "Jan Nowak" };

  test("one click that arrives many times makes one order request", async () => {
    const all = await programs();
    const sent = await eightTimes(all, (program) => call(program, "requestOrder", { ...known, lines: paper }));
    expect(new Set(sent.map((output) => output.request.id)).size).toBe(1);
    expect(await all[0].deps.orderRequests.list()).toHaveLength(1);
  });

  test("a new customer's click that arrives many times opens one account with one request", async () => {
    const all = await programs();
    await eightTimes(all, (program) => call(program, "requestOrder", { newCustomer, proof: "jan.nowak@example.com", delivery, lines: paper }));
    expect((await all[1].deps.customers.list()).map((customer) => customer.id)).toEqual([...CUSTOMERS.map((customer) => customer.id), "CUS-0004"]);
    expect(await all[1].deps.orderRequests.list()).toMatchObject([{ customer: { id: "CUS-0004" }, verification: "new_customer" }]);
  });

  test("different new customers get accounts of their own, each with its request", async () => {
    const all = await programs();
    const sent = await eightTimes(all, (program, index) =>
      call(program, "requestOrder", {
        newCustomer: { ...newCustomer, company: `Pracownia ${"ABCDEFGH"[index]}lfa`, taxId: `526104082${index}` },
        proof: `biuro${index}@example.com`,
        delivery,
        lines: paper,
      }),
    );
    expect(sent.map((output) => output.createdCustomer?.id).sort()).toEqual(Array.from({ length: 8 }, (_, index) => `CUS-${String(index + 4).padStart(4, "0")}`));
    expect(await all[0].deps.orderRequests.list()).toHaveLength(8);
  });

  test("two products added at once both stay on the request, and the same one is added once", async () => {
    const all = await programs();
    const { request } = await call(all[0], "requestOrder", { ...known, lines: paper });
    const add = (program: Program, sku: string) => call(program, "amendOrderRequest", { requestId: request.id, proof: known.proof, lines: [{ sku, quantity: 1 }] });
    const results = await Promise.allSettled([add(all[0], "WRI-BP-BLU"), add(all[1], "TON-LJ-BLK"), add(all[1], "WRI-BP-BLU")]);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    const saved = await all[0].deps.orderRequests.get(request.id);
    expect(saved?.lines.map((line) => line.sku).sort()).toEqual(["PAP-A3-080", "TON-LJ-BLK", "WRI-BP-BLU"]);
    expect(saved?.total).toBe(77.8 + 39 + 189);
  });

  test("a request that staff decide while the customer withdraws it ends one way", async () => {
    const [one, two] = await programs();
    for (let round = 0; round < 10; round += 1) {
      const { id } = await one.deps.orderRequests.add(draft(CUSTOMERS[0]!), NOW);
      const [decided, cancelled] = await Promise.all([one.deps.orderRequests.decide(id, "accepted", NOW), two.deps.orderRequests.cancel(id, NOW)]);
      expect([decided.ok, cancelled.ok].filter(Boolean)).toHaveLength(1);
      expect((await one.deps.orderRequests.get(id))?.status).toBe(decided.ok ? "accepted" : "cancelled");
    }
  });

  test("a request that fails takes the new account back with it", async () => {
    const [one, two] = await programs();
    await expect(
      one.deps.openingAccount(async (desk) => {
        await desk.customers.add(NEW_CUSTOMER);
        throw new Error("the lights went out");
      }),
    ).rejects.toThrow("the lights went out");
    expect(await two.deps.customers.list()).toHaveLength(CUSTOMERS.length);
  });

  test("a recount asked for at once is one request, and other products get their own numbers", async () => {
    const all = await programs();
    const skus = ["PAP-A3-080", "PAP-A3-080", "WRI-BP-BLU", "PAP-A3-080"];
    const asked = await eightTimes(all, ({ deps }, index) => deps.inventory.requestUpdate(skus[index % 4]!, "?"));
    expect(new Set(asked.map((request) => request.id)).size).toBe(2);
    expect((await all[0].deps.inventory.listRequests()).map((request) => request.id)).toEqual(["SR-001", "SR-002"]);
  });
});

test("when the database is away, the customer reads a plain sentence and the log gets the reason", async () => {
  const database = (await sharedDatabase())();
  const deps: AgentDeps = { ...createDeps(), ...(await open(database)) };
  const failures: unknown[] = [];
  const tools = createTools({ ...deps, customers: { ...deps.customers, list: () => database.all("SELECT * FROM nowhere") } }, (trace) => failures.push(trace.failure), NOW);
  const execute = tools.identifyCustomer.execute as unknown as (input: unknown, options: object) => Promise<unknown>;
  await expect(execute({ company: "Baltic" }, { toolCallId: "call-1", messages: [], context: {} })).rejects.toThrow("Nie udało się tego teraz zrobić.");
  expect(String(failures[0])).toContain("nowhere");
});
