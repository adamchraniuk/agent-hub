import { expect, test } from "bun:test";
import type { Finding, InvoiceSummary, StartSums } from "../../../shared/types.ts";
import { openInvoices } from "../testing/app.ts";
import { type Facts, startOf } from "./start.ts";

const TODAY = "2027-01-02";
let made = 0;
const invoice = (rest: Partial<InvoiceSummary> = {}): InvoiceSummary => ({
  id: `i${++made}`, companyId: "k1", direction: "cost", number: `F/${made}`, partner: "Papiernia", state: "to_check", source: "file", issuedOn: "2026-12-10", dueOn: "2027-01-08", paidOn: null,
  currency: "PLN", outOfScope: [], category: "materials", byModel: false, corrected: false, unsure: [], attention: [], net: 100, vat: 23, gross: 123, ...rest,
});
const duplicate = (...copies: InvoiceSummary[]) => ({ id: "d", kind: "duplicate", companyId: "k1", month: "2026-12", partner: "Papiernia", number: copies[0]!.number, invoices: copies.map(({ id }) => id), copies: [], closed: null }) as Finding;
const start = (invoices: InvoiceSummary[], rest: Partial<Facts> = {}) => startOf({ invoices, findings: [], imported: [], today: TODAY, ...rest });

test("only a cost that is counted and not paid is on the line of payments, by its day, and one due today is not late", () => {
  const late = invoice({ dueOn: "2026-12-10", gross: 500 });
  const today = invoice({ dueOn: TODAY, gross: 50 });
  const [small, large] = [invoice({ gross: 10 }), invoice({ gross: 20, state: "approved" })];
  const { payments } = start([
    large, small, today, late, invoice({ direction: "sales", dueOn: "2026-12-01" }), invoice({ paidOn: "2026-12-20" }), invoice({ state: "rejected" }),
    invoice({ outOfScope: ["currency"], currency: "EUR" }), invoice({ dueOn: null }), invoice({ unsure: ["dueOn"], dueOn: null }),
  ]);
  expect(payments).toMatchObject({ late: 500, undated: 1, waiting: 1, outside: [{ currency: "EUR", gross: 123, invoices: 1 }], twice: [] });
  expect(payments.days.map(({ dueOn, gross, invoices }) => [dueOn, gross, invoices.map(({ id }) => id)])).toEqual([["2026-12-10", 500, [late.id]], [TODAY, 50, [today.id]], ["2027-01-08", 30, [large.id, small.id]]]);
});

test("the costs are of the newest month that is over, or of the asked one, by company and category", () => {
  const all = [
    invoice({ gross: 100, category: "rent" }), invoice({ gross: 300 }), invoice({ gross: 50 }), invoice({ companyId: "k2", gross: 900, category: "fuel" }),
    invoice({ issuedOn: "2027-01-01", gross: 7 }), invoice({ issuedOn: "2026-11-30", gross: 8, paidOn: "2026-12-01" }), invoice({ direction: "sales", category: null }), invoice({ issuedOn: "2026-12-31", unsure: ["issuedOn"] }),
  ];
  expect(start(all).costs).toEqual({
    month: "2026-12", months: ["2027-01", "2026-12", "2026-11"], gross: 1350, waiting: 1, outside: [], twice: [],
    companies: [{ id: "k2", gross: 900, categories: [{ category: "fuel", gross: 900 }] }, { id: "k1", gross: 450, categories: [{ category: "materials", gross: 350 }, { category: "rent", gross: 100 }] }],
  });
  expect(start(all, { month: "2026-11" }).costs).toMatchObject({ month: "2026-11", gross: 8 });
  expect(start(all, { month: "2020-01" }).costs).toMatchObject({ month: "2020-01", gross: 0, companies: [] });
  expect(start([invoice({ issuedOn: "2027-01-01" })]).costs.month).toBe("2027-01");
  expect(start([])).toMatchObject({ payments: { days: [], late: 0 }, costs: { month: null, months: [], gross: 0 }, added: [] });
});

test("other currencies are never added to the sums or to each other, and an amount that was not read has no currency", () => {
  const other = (currency: string, gross: number, rest: Partial<InvoiceSummary> = {}) => invoice({ currency, gross, outOfScope: ["currency"], ...rest });
  const all = [invoice({ gross: 100 }), other("USD", 7), other("EUR", 5), other("EUR", 6, { paidOn: TODAY }), other("EUR", 9, { state: "rejected" }), other("USD", 0, { unsure: ["gross"] }), other("EUR", 50, { issuedOn: "2026-11-02" })];
  const unread = { currency: null, gross: 0, invoices: 1 };
  const { payments, costs } = start(all, { month: "2026-12" });
  expect(payments.outside).toEqual([{ currency: "EUR", gross: 55, invoices: 2 }, { currency: "USD", gross: 7, invoices: 1 }, unread]);
  expect(costs).toMatchObject({ gross: 100, outside: [{ currency: "EUR", gross: 11, invoices: 2 }, { currency: "USD", gross: 7, invoices: 1 }, unread] });
  expect(payments.days.flatMap(({ invoices }) => invoices)).toHaveLength(1);
});

test("a sum that may hold an Invoice twice names it, until a person rejects one, closes the Finding, or it is in another sum", () => {
  const [one, two] = [invoice({ number: "FV/1" }), invoice({ number: "FV/1", source: "ksef" })];
  const findings = [duplicate(one, two)];
  const named = [{ id: one.id, partner: "Papiernia", number: "FV/1" }];
  expect(start([one, two], { findings })).toMatchObject({ payments: { twice: named }, costs: { twice: named } });
  expect(start([one, { ...two, paidOn: TODAY }], { findings })).toMatchObject({ payments: { twice: [] }, costs: { twice: named } });
  expect(start([one, { ...two, state: "rejected" }], { findings })).toMatchObject({ payments: { twice: [] }, costs: { twice: [] } });
  expect(start([one, two], { findings: [{ ...findings[0]!, closed: { reason: "Dwie różne", at: TODAY } }] })).toMatchObject({ costs: { twice: [] } });
});

test("the last added are the five newest that came from outside, and not those of the demo data", () => {
  const all = Array.from({ length: 8 }, () => invoice());
  const imported = all.slice(1).map(({ id }) => id).reverse();
  expect(start(all, { imported: ["gone", ...imported] }).added.map(({ id }) => id)).toEqual(imported.slice(0, 5));
});

const app = await openInvoices({ today: TODAY });
test("the start of an Office agrees with its list, and a Company of somebody else looks like one that does not exist", async () => {
  const [ola, jan] = [app.person("ola"), app.person("jan")];
  const [{ companies }, { companies: foreign }] = await Promise.all([ola.office(), jan.office()]);
  const all = await ola.ask<StartSums>("start");
  const { sums } = await ola.list({ month: all.costs.month! });
  expect(all.today).toBe(TODAY);
  expect(all.costs.gross).toBe(sums.cost.gross);
  const each = await Promise.all(companies.map(({ id }) => ola.ask<StartSums>(`start?company=${id}&month=${all.costs.month}`)));
  expect(each.reduce((sum, { costs }) => sum + costs.gross, 0)).toBe(all.costs.gross);
  expect(each.reduce((sum, { payments }) => sum + payments.late, 0)).toBe(all.payments.late);
  expect(all.costs.twice).toMatchObject([{ partner: "Regały Łasica Sp. z o.o.", number: "FV/2026/12/1187" }]);
  expect(all.payments.twice).toEqual([]);
  expect(all.added).toEqual([]);
  await expect(ola.ask(`start?company=${foreign[0]!.id}`)).rejects.toThrow("404");
  await expect(ola.ask("start?month=2026-13")).rejects.toThrow("400");
});

test("four hundred payments of an Office are counted in time", async () => {
  const all = Array.from({ length: 400 }, (_, at) => invoice({ dueOn: `2027-0${1 + (at % 9)}-1${at % 10}` }));
  const began = performance.now();
  expect(start(all).payments.days.flatMap(({ invoices }) => invoices)).toHaveLength(400);
  expect(performance.now() - began).toBeLessThan(200);
});
