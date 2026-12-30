import { afterAll, expect, test } from "bun:test";
import type { TestPerson } from "auth-client/testing";
import { testDatabase } from "database/testing";
import type { Imports, Invoice } from "../../../shared/types.ts";
import { openInvoices } from "../testing/app.ts";

interface Northdesk {
  url: string;
  order: (input: object) => Promise<{ id: string }>;
  stop: () => Promise<void>;
}
/** The real one. The path is not a literal, so that the types of the other app are not checked with the settings of this one. */
const { startNorthdesk } = (await import(new URL("../../../../northdesk-sales-assistant/api/src/testing/server.ts", import.meta.url).href)) as {
  startNorthdesk: (options: { env: Record<string, string>; now: () => Date }) => Promise<Northdesk>;
};

let now = new Date("2026-12-28T10:00:00Z");
let northdesk!: Northdesk;
const { person, request } = await openInvoices({
  today: "2026-12-30",
  northdesk: async (login) => {
    northdesk = await startNorthdesk({ env: { AUTH_URL: login, DATABASE_URL: await testDatabase() }, now: () => now });
    return northdesk.url;
  },
});
afterAll(() => northdesk.stop());

const admin = person("ada", "admin");
const amberQuay = { customerId: "CUS-0005", proof: "piotr.modrzew@amber-quay-logistics.example.com", delivery: { accountAddress: true } };
const newcomer = { proof: "jan.nowak@example.com", delivery: { recipient: "Jan Nowak", street: "ul. Lipowa 12/3", postalCode: "15-001", city: "Białystok" } };

async function accept(id: string) {
  const answer = await fetch(`${northdesk.url}/api/order-requests/${id}/decide`, {
    method: "POST", headers: { ...admin.session, "Content-Type": "application/json" }, body: JSON.stringify({ decision: "accepted", version: 0 }),
  });
  expect(answer.status).toBe(200);
}
const everything = async (who: ReturnType<typeof person>) => (await who.list()).invoices.map(({ id }) => id).sort();

test("an order that an admin accepts in Northdesk comes to the Office as its sales Invoice", async () => {
  const before = await everything(admin);
  const { id } = await northdesk.order({ ...amberQuay, lines: [{ sku: "PAP-A4-080", quantity: 20 }] });
  expect(await admin.northdesk()).toMatchObject({ imports: [], fresh: 0 });

  await accept(id);
  expect((await admin.northdesk()).fresh).toBe(1);
  const [done] = await admin.settled();
  const number = `ND/2026/12/${id.slice(3)}`;
  expect(done).toMatchObject({ source: "northdesk", state: "done", known: false, name: `ND-2026-12-${id.slice(3)}.json`, invoices: [{ number }] });
  const invoice = await admin.ask<Invoice>(`invoices/${done!.invoices[0]!.id}`);
  expect(invoice).toMatchObject({
    companyId: (await admin.office()).companies[0]!.id,
    direction: "sales", source: "northdesk", state: "to_check", number, partner: "Amber Quay Logistics S.A.",
    issuedOn: "2026-12-28", soldOn: "2026-12-28", dueOn: "2027-01-11",
    seller: { name: "Northdesk", taxId: "0052601817" },
    buyer: { name: "Amber Quay Logistics S.A.", taxId: "0017275368", address: "ul. Elbląska 66, 80-718 Gdańsk" },
    lines: [{ name: "Papier ksero A4 80 g, biały", unit: "ryza (500 ark.)", quantity: 20, unitPrice: 1890, vatRate: "23", net: 37800, vat: 8694, gross: 46494 }],
    net: 37800, vat: 8694, gross: 46494,
  });
  expect(await everything(admin)).toEqual([...before, invoice.id].sort());

  const original = await request(`invoices/${invoice.id}/original`, admin.session);
  expect(await original.json()).toMatchObject({ requestId: id, number, gross: 464.94 });
});

test("importing again adds only what was accepted since then", async () => {
  const before = await everything(admin);
  expect((await admin.northdesk()).fresh).toBe(0);
  await admin.settled();
  expect(await everything(admin)).toEqual(before);

  now = new Date("2026-12-29T10:00:00Z");
  const receipt = await northdesk.order({ ...newcomer, newCustomer: { company: "Lipowa Studio", city: "Kraków", contactName: "Jan Nowak" }, lines: [{ sku: "PAP-A4-080", quantity: 1 }] });
  const wrongNumber = await northdesk.order({ ...newcomer, proof: "ewa@example.com", newCustomer: { company: "Sosnowa Studio", taxId: "0012345678", city: "Kraków", contactName: "Ewa Nowak" }, lines: [{ sku: "PAP-A4-080", quantity: 1 }] });
  for (const { id } of [receipt, wrongNumber]) await accept(id);
  expect((await admin.northdesk()).fresh).toBe(1);
  const [done] = await admin.settled();
  expect(await admin.ask<Invoice>(`invoices/${done!.invoices[0]!.id}`)).toMatchObject({ buyer: { name: "Sosnowa Studio", taxId: "0012345678" }, gross: 2325 });
});

test("a person who is not an admin has the prepared Invoices and sees nothing of the orders", async () => {
  for (const [id, role] of [["ola", "user"], ["gosia", "guest"]] as [string, TestPerson["role"]][]) {
    const who = person(id, role);
    const prepared = await who.list({ source: "northdesk" });
    expect(prepared.invoices.length).toBeGreaterThan(3);
    const refused = await request("imports/northdesk", { ...who.session, "accept-language": "pl" }, "POST");
    expect([refused.status, await refused.json()]).toEqual([403, { error: "Zamówienia z Northdesk importuje tylko administrator. Przygotowane faktury Northdesk są już w biurze." }]);
    expect(await who.list({ source: "northdesk" })).toEqual(prepared);
    expect(await who.ask<Imports>("imports")).toEqual({ imports: [], sources: ["ksef", "file"] });
  }
  expect((await admin.ask<Imports>("imports")).sources).toEqual(["northdesk", "ksef", "file"]);
});

test("the numbers of living Invoices differ from the prepared ones", async () => {
  const numbers = (await admin.list({ source: "northdesk" })).invoices.map(({ number }) => number);
  expect(numbers.filter((number) => /^ND\/2026\/12\/[A-Z2-7]{6}$/.test(number))).toHaveLength(2);
  expect(new Set(numbers).size).toBe(numbers.length);
});
