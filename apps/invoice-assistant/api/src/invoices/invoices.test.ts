import { expect, test } from "bun:test";
import type { Invoice } from "../../../shared/types.ts";
import { openInvoices } from "../testing/app.ts";

const { person } = await openInvoices({ today: "2026-11-20" });
const ola = person("ola");
const { companies } = await ola.office();
const idOf = (name: string) => companies.find((company) => company.name === name)!.id;

test("the list goes from the newest Invoice and has nothing from the future", async () => {
  const { invoices } = await ola.list();
  const days = invoices.map(({ issuedOn }) => issuedOn);
  expect(days).toEqual(days.toSorted().reverse());
  expect(days[0]).toBe("2026-11-20");
  expect(days.at(-1)!.slice(0, 7)).toBe("2026-07");
  expect((await ola.office()).months).toEqual(["2026-11", "2026-10", "2026-09", "2026-08", "2026-07"]);
});

test("sales and costs of a Company in a month have sums of their own, in grosze", async () => {
  const { invoices, sums } = await ola.list({ company: idOf("Northdesk"), month: "2026-11" });
  expect(invoices.filter(({ direction }) => direction === "sales").map(({ partner, gross }) => [partner, gross])).toEqual([
    ["Harbourlight Dental Clinic", 485604],
    ["Amber Quay Logistics S.A.", 1981530],
    ["Wilk Consulting", 585480],
  ]);
  expect(sums.sales).toEqual({ net: 2481800, vat: 570814, gross: 3052614 });
});

test("a rejected Invoice is on the list and not in the sums", async () => {
  const { invoices, sums } = await ola.list({ company: idOf("Kwarcowa Piekarnia"), month: "2026-10" });
  expect(invoices.filter(({ state }) => state === "rejected").map(({ partner }) => partner)).toEqual(["Serwis Pieców Żuraw"]);
  expect(sums.cost).toEqual({ net: 730577, vat: 105220, gross: 835797 });
});

test("the list is filtered by Company, month, state and Source, also together", async () => {
  const all = (await ola.list()).invoices;
  const filters = { company: idOf("Northdesk"), month: "2026-10", state: "to_check", source: "northdesk" };
  const has = {
    company: (one: (typeof all)[number]) => one.companyId === filters.company,
    month: (one: (typeof all)[number]) => one.issuedOn.startsWith("2026-10"),
    state: (one: (typeof all)[number]) => one.state === "to_check",
    source: (one: (typeof all)[number]) => one.source === "northdesk",
  };
  for (const name of Object.keys(has) as (keyof typeof has)[]) {
    const { invoices } = await ola.list({ [name]: filters[name] });
    expect(invoices).toEqual(all.filter(has[name]));
    expect(invoices.length).toBeGreaterThan(0);
    expect(invoices.length).toBeLessThan(all.length);
  }
  expect((await ola.list(filters)).invoices.map(({ number }) => number)).toEqual(["ND/2026/10/03"]);
});

test("a filter that means nothing is refused, and an empty one is no filter", async () => {
  for (const query of ["month=2026-13", "month=October", "state=lost", "source=post", "company=1"]) expect([query, await ola.status(`invoices?${query}`)]).toEqual([query, 400]);
  expect((await ola.list({ company: "", month: "", state: "", source: "" })).invoices).toEqual((await ola.list()).invoices);
});

test("an Invoice has its sides, Source and lines, and the lines add up to its sums", async () => {
  const { invoices } = await ola.list({ company: idOf("Kwarcowa Piekarnia"), month: "2026-11", source: "file" });
  const flour = invoices.find(({ partner }) => partner === "Młyn Bystra Sarna")!;
  expect(await ola.ask<Invoice>(`invoices/${flour.id}`)).toEqual({
    ...flour,
    number: "MS 11/2026/215",
    direction: "cost",
    source: "file",
    state: "to_check",
    issuedOn: "2026-11-04",
    soldOn: "2026-11-04",
    dueOn: "2026-11-18",
    seller: { name: "Młyn Bystra Sarna", taxId: "0055979717", address: "ul. Młyńska 33, 00-007 Warszawa" },
    buyer: { name: "Kwarcowa Piekarnia", taxId: "0048757499", address: "ul. Drożdżowa 5, 00-011 Warszawa" },
    lines: [
      { name: "Mąka żytnia typ 720", quantity: 450, unit: "kg", unitPrice: 265, vatRate: "5", net: 119250, vat: 5963, gross: 125213 },
      { name: "Mąka pszenna typ 550", quantity: 600, unit: "kg", unitPrice: 240, vatRate: "5", net: 144000, vat: 7200, gross: 151200 },
    ],
    net: 263250,
    vat: 13163,
    gross: 276413,
    original: null,
    pages: 0,
    texts: ["Mąkę przechowywać w suchym miejscu, w temperaturze do 18 stopni. Zawiera gluten."],
    paidOn: "2026-11-18",
    currency: "PLN",
    outOfScope: [],
    attention: [],
    findings: [],
    ifPaid: [],
    decisions: [],
  });
});

test("the demo data without a Finding about it is right, made up and counted in whole grosze", async () => {
  const { invoices } = await ola.list();
  const taxIds = companies.map(({ taxId }) => taxId);
  for (const { id, attention } of invoices) {
    if (attention.some((kind) => kind !== "unpaid")) continue;
    const { seller, buyer, lines, net, vat, gross } = await ola.ask<Invoice>(`invoices/${id}`);
    taxIds.push(seller.taxId, buyer.taxId);
    for (const part of ["net", "vat", "gross"] as const) expect(lines.reduce((sum, line) => sum + line[part], 0)).toBe({ net, vat, gross }[part]);
    for (const amount of [net, vat, gross, ...lines.map(({ unitPrice }) => unitPrice)]) expect(Number.isInteger(amount)).toBe(true);
    expect(net + vat).toBe(gross);
  }
  for (const taxId of new Set(taxIds)) {
    expect(taxId).toMatch(/^00\d{8}$/);
    const control = [6, 5, 7, 2, 3, 4, 5, 6, 7].reduce((sum, weight, at) => sum + weight * Number(taxId[at]), 0) % 11;
    expect([taxId, control]).toEqual([taxId, Number(taxId[9])]);
  }
});
