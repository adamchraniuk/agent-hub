import { afterAll, expect, test } from "bun:test";
import type { TestPerson } from "auth-client/testing";
import type { FollowedInvoice, FollowedInvoices, Invoice, Joined } from "../../../shared/types.ts";
import { openInvoicesDatabase } from "../core/database.ts";
import { openInvoices } from "../testing/app.ts";

const party = (name: string, taxId: string) => ({ name, taxId, address: "ul. Testowa 1, 00-001 Warszawa" });
const [NORTHDESK, BAKERY, OWL] = [party("Northdesk", "0052601817"), party("Kwarcowa Piekarnia", "0048757499"), party("Pracownia Cicha Sowa", "0051203316")];
const invoiceOf = (id: string, buyer: typeof BAKERY) => {
  const sums = { net: 408, vat: 93.84, gross: 501.84 };
  return {
    requestId: id, number: `ND/2026/12/${id.slice(3)}`, issuedOn: "2026-12-10", dueOn: "2026-12-24", seller: NORTHDESK, buyer, ...sums,
    lines: [{ name: "Papier z recyklingu A4", unit: "ryza", quantity: 20, unitPrice: 20.4, vatRate: 0.23, ...sums }],
  };
};
/** The buyer of the first one is a Company of every Office, and of the second one is not. */
const [KNOWN, OTHER, NOBODY] = ["OR-KNWNAA", "OR-STRNGE", "OR-ZZZZZZ"];
const standIn = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => Response.json({ items: [invoiceOf(KNOWN, BAKERY), invoiceOf(OTHER, OWL)] }) });
const app = await openInvoices({ today: "2026-12-31", northdesk: async () => standIn.url.origin });
const db = openInvoicesDatabase(app.database);
afterAll(async () => { await db.close(); await standIn.stop(true); });

type Person = ReturnType<typeof app.person>;
async function office(id: string): Promise<Person> {
  const who = app.person(id, "admin");
  await who.northdesk();
  await who.settled();
  return who;
}
async function follow(who: Person, query: Record<string, string>) {
  const [status, body] = await who.viaHub(`agent/trail?${new URLSearchParams(query)}`);
  return { status, body: body as FollowedInvoices & { error?: string } };
}
const tags = (said: FollowedInvoice["findings"]) => said.map(({ said: { en } }) => en.tag);

test("an order leads to its sale and to the cost of the buyer, each in its own books, and each of them leads back", async () => {
  const ada = await office("ada");
  const { status, body } = await follow(ada, { order: KNOWN });
  expect(status).toBe(200);
  expect(body.order).toBe(KNOWN);
  const values = { number: "ND/2026/12/KNWNAA", seller: "Northdesk", buyer: "Kwarcowa Piekarnia", source: "northdesk", state: "to_check", issuedOn: "2026-12-10", dueOn: "2026-12-24", paidOn: null, net: 40800, vat: 9384, gross: 50184, currency: "PLN", decisions: [], lines: [{ name: "Papier z recyklingu A4", quantity: 20, unit: "ryza", unitPrice: 2040, net: 40800 }] };
  expect(body.invoices).toMatchObject([{ ...values, company: "Northdesk", direction: "sales", findings: [], ifPaid: [] }, { ...values, company: "Kwarcowa Piekarnia", direction: "cost" }]);
  const [sale, cost] = body.invoices as [FollowedInvoice, FollowedInvoice];
  expect(cost.view).toEqual({ company: expect.any(String), month: "2026-12", invoice: cost.id });
  expect(tags(cost.findings)).toEqual(tags(cost.ifPaid));
  expect(cost.ifPaid).toHaveLength(1);
  for (const { id } of [sale, cost]) expect((await follow(ada, { invoice: id })).body).toEqual(body);
});

test("a Company that comes later gets its cost of the same order", async () => {
  const ewa = await office("ewa");
  expect((await follow(ewa, { order: OTHER })).body.invoices.map(({ company }) => company)).toEqual(["Northdesk"]);
  const xml = (await Bun.file(new URL("../../../samples/cost-bakery.xml", import.meta.url)).text()).replace(BAKERY.name, OWL.name).replace(BAKERY.taxId, OWL.taxId);
  await ewa.add("sowa.xml", xml);
  const file = (await ewa.settled()).find(({ name }) => name === "sowa.xml")!;
  expect((await ewa.send<Joined>(`imports/${file.id}/company`, { side: "buyer", name: OWL.name, taxId: OWL.taxId }))[0]).toBe(201);
  expect((await follow(ewa, { order: OTHER })).body.invoices.map(({ company, direction }) => [company, direction])).toEqual([["Northdesk", "sales"], [OWL.name, "cost"]]);
});

test("an Invoice without an order, or whose import is gone, is followed alone", async () => {
  const iga = await office("iga");
  const prepared = (await iga.list({ source: "northdesk" })).invoices.find(({ number }) => !number.includes("KNWNAA") && !number.includes("STRNGE"))!;
  expect((await follow(iga, { invoice: prepared.id })).body).toMatchObject({ order: null, invoices: [{ id: prepared.id }] });
  const [sale] = (await follow(iga, { order: KNOWN })).body.invoices as [FollowedInvoice];
  await db.run("DELETE FROM imports WHERE owner = 'iga' AND key = $1", [KNOWN]);
  expect((await follow(iga, { invoice: sale.id })).body).toMatchObject({ order: null, invoices: [{ id: sale.id }] });
  expect((await follow(iga, { order: KNOWN })).status).toBe(404);
});

test("somebody else's order and Invoice look like ones that do not exist, for a guest, a user and an admin", async () => {
  const ola = await office("ola");
  const { id } = (await follow(ola, { order: KNOWN })).body.invoices[0]!;
  const nothing = await follow(ola, { order: NOBODY });
  expect(nothing.status).toBe(404);
  expect(await follow(ola, { invoice: crypto.randomUUID() })).toEqual(nothing);
  for (const [name, role] of [["gosia", "guest"], ["basia", "user"], ["szef", "admin"]] as [string, TestPerson["role"]][]) {
    const who = app.person(name, role);
    expect(await follow(who, { order: KNOWN })).toEqual(nothing);
    expect(await follow(who, { invoice: id })).toEqual(nothing);
  }
  for (const wrong of [{}, { order: "ORD-1001" }, { order: KNOWN.toLowerCase() }, { invoice: "1" }, { order: KNOWN, invoice: id }] as Record<string, string>[]) expect((await follow(ola, wrong)).status).toBe(400);
});

test("a rejected Invoice stays with its decision, without Findings and without a trial, and another import does not bring it again", async () => {
  const ula = await office("ula");
  const [sale, cost] = (await follow(ula, { order: KNOWN })).body.invoices as [FollowedInvoice, FollowedInvoice];
  await ula.send("invoices/decide", { ids: [cost.id], state: "rejected" });
  await ula.northdesk();
  await ula.settled();
  const { invoices } = (await follow(ula, { order: KNOWN })).body;
  expect(invoices.map(({ id }) => id)).toEqual([sale.id, cost.id]);
  expect(invoices[1]).toMatchObject({ state: "rejected", decisions: [{ before: "to_check", after: "rejected", by: "admin", at: "2026-12-31T12:00:00.000Z" }], findings: [], ifPaid: [] });
});

test("the trial says what a real payment does, keeps the other Findings, and changes nothing in the database", async () => {
  const jan = await office("jan");
  const [, cost] = (await follow(jan, { order: KNOWN })).body.invoices as [FollowedInvoice, FollowedInvoice];
  await db.run("UPDATE invoices SET vat = vat + 1000 WHERE id = $1", [cost.id]);
  const tables = (await db.all<{ name: string }>("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() ORDER BY 1")).map(({ name }) => name);
  expect(tables).toContain("invoices");
  const everything = () => Promise.all(tables.map((name) => db.one(`SELECT '${name}' AS name, count(*) AS rows, md5(COALESCE(string_agg(one::text, '|' ORDER BY one::text), '')) AS content FROM ${name} AS one`)));
  const before = await everything();
  const followed = (await follow(jan, { order: KNOWN })).body.invoices[1]!;
  const opened = await jan.ask<Invoice>(`invoices/${cost.id}`);
  expect(await everything()).toEqual(before);
  const ofTrial = opened.findings.filter(({ id }) => opened.ifPaid.includes(id));
  expect(ofTrial.map(({ kind }) => kind)).toEqual(["unpaid"]);
  expect(ofTrial.map(({ id }) => id)).toEqual(opened.ifPaid);
  expect(tags(followed.ifPaid)).toEqual(["Overdue"]);
  expect(followed.paidOn).toBeNull();
  expect(followed.findings).toHaveLength(2);
  expect(followed.ifPaid).toHaveLength(1);

  await jan.ask<Invoice>(`invoices/${cost.id}/paid`, "POST", JSON.stringify({ paid: true }), { "content-type": "application/json" });
  const paid = (await follow(jan, { order: KNOWN })).body.invoices[1]!;
  expect(paid.paidOn).toBe("2026-12-31");
  expect(paid.findings).toEqual(followed.findings.filter((one) => !Bun.deepEquals(one, followed.ifPaid[0])));
  expect(paid.ifPaid).toEqual([]);
  expect((await jan.ask<Invoice>(`invoices/${cost.id}`)).ifPaid).toEqual([]);
});

test("a trial has nothing to take away before the day of payment, and a closed Finding is not in it", async () => {
  const ela = await office("ela");
  const cost = async () => (await follow(ela, { order: KNOWN })).body.invoices[1]!;
  app.setToday("2026-12-24");
  expect(await cost()).toMatchObject({ findings: [], ifPaid: [] });
  app.setToday("2026-12-31");
  const { findings } = await ela.ask<Invoice>(`invoices/${(await cost()).id}`);
  await ela.send(`findings/${findings[0]!.id}/close`, { reason: "Zapłacone gotówką" });
  expect(await cost()).toMatchObject({ findings: [], ifPaid: [] });
});
