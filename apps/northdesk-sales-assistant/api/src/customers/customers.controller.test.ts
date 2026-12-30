import { expect, test } from "bun:test";
import type { CustomerDetail, CustomerRef } from "../../../shared/types.ts";
import { createDeps } from "../agent/fixtures.ts";
import { BACKOFFICE } from "../backoffice/tokens.ts";
import { openApp } from "../testing/app.ts";

const [ACCOUNT, OTHER] = await createDeps().customers.list() as [CustomerDetail["customer"], CustomerDetail["customer"]];

test("the list names every company in Polish order, without contact details", async () => {
  const { send } = await openApp();
  const { status, body } = await send<CustomerRef[]>("GET", "customers");
  expect(status).toBe(200);
  expect(body).toHaveLength((await createDeps().customers.list()).length);
  expect(body.map(({ company }) => company)).toEqual(body.map(({ company }) => company).sort((a, b) => a.localeCompare(b, "pl")));
  expect(body).toContainEqual({ id: ACCOUNT.id, company: ACCOUNT.company, city: ACCOUNT.city });
});

test("the search reads company and city together, without case or Polish letters", async () => {
  const deps = createDeps();
  const { id: _, ...draft } = ACCOUNT;
  const added = await deps.customers.add({ ...draft, company: "Żółta Łódka", city: "Świnoujście" });
  const { send } = await openApp(new Map([[BACKOFFICE, deps]]));
  const ids = async (q: string) => (await send<CustomerRef[]>("GET", `customers?q=${encodeURIComponent(q)}`)).body.map((item) => item.id);
  expect(await ids("zolta")).toEqual([added.id]);
  expect(await ids("SWINOUJSCIE łódka")).toEqual([added.id]);
  expect(await ids("łódka Gdynia")).toEqual([]);
  expect(await ids(ACCOUNT.contact.email)).toEqual([]);
  expect(await ids("  ")).toHaveLength((await deps.customers.list()).length);
  expect((await send("GET", `customers?q=${"a".repeat(101)}`)).status).toBe(400);
});

test("one account comes with its own orders and chat requests, newest first", async () => {
  const deps = createDeps();
  const request = (customer: typeof ACCOUNT, day: string) =>
    deps.orderRequests.add(
      {
        customer: { id: customer.id, company: customer.company, city: customer.city },
        contact: { name: "Anna Zielny", email: "anna@example.com" },
        verification: "registered_email",
        delivery: { recipient: "Anna Zielny", street: "ul. Lipowa 1", postalCode: "70-001", city: "Szczecin" },
        lines: [],
        total: 0,
        totalGross: 0,
        expectedDate: day,
        deliveryDate: day,
      },
      new Date(`${day}T10:00:00Z`),
    );
  const older = await request(ACCOUNT, "2026-12-14");
  await request(OTHER, "2026-12-15");
  const newer = await request(ACCOUNT, "2026-12-16");

  const { send } = await openApp(new Map([[BACKOFFICE, deps]]));
  const { status, body } = await send<CustomerDetail>("GET", `customers/${ACCOUNT.id.toLowerCase()}`);
  expect(status).toBe(200);
  expect(body.customer).toEqual(ACCOUNT);
  expect(body.orders).toEqual(deps.orders.recent(ACCOUNT.id, 1000));
  expect(body.orders.length).toBeGreaterThan(0);
  expect(body.orderRequests.map((item) => item.id)).toEqual([newer.id, older.id]);
});

test("an unknown account answers 404", async () => {
  const { send } = await openApp(undefined, [], "en");
  expect(await send("GET", "customers/CUS-9999")).toEqual({ status: 404, body: { error: "Not found: customer CUS-9999" } });
});

test("the list stops at 100 accounts, and the search finds the others", async () => {
  const deps = createDeps();
  const { id: _, ...draft } = ACCOUNT;
  for (let index = 0; index < 110; index += 1) await deps.customers.add({ ...draft, taxId: String(3_000_000_000 + index), company: `Zakład ${index}` });
  const { send } = await openApp(new Map([[BACKOFFICE, deps]]));
  expect((await send<CustomerRef[]>("GET", "customers")).body).toHaveLength(100);
  expect((await send<CustomerRef[]>("GET", "customers?q=zaklad+109")).body).toMatchObject([{ company: "Zakład 109" }]);
});
