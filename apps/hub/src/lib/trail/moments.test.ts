import { expect, test } from "bun:test";
import { COST, cost, letter, ORDER, order, other, report, sale, unpaid } from "../../testing/trail";
import type { Trail, TrailArtifact, TrailInvoice } from "../contract";
import { amountsIn, goesIfPaid, momentsOf, placesOf, withPart } from "./moments";

const artifact = (rest: object): TrailArtifact => ({ id: "a", version: 1, last: 1, others: [], createdAt: "2026-12-31T07:05:00.000Z", ...rest }) as unknown as TrailArtifact;
/** The hub leaves only the rows of the Trail in a report. */
const rows = (...of: TrailInvoice[]) => ({ ...report(of), invoices: report(of).invoices.slice(0, of.length) });
const whole = (over: Partial<Trail> = {}): Trail => ({
  order: ORDER, silent: [], request: { text: "Zamawiam 30 ryz", at: "2026-12-10T08:12:00.000Z", conversation: { id: "c", title: "Papier" } }, placed: { from: "agent", now: order() }, invoices: [sale(), cost()],
  artifacts: [artifact({ id: "letter", kind: "companyMessage", createdAt: "2026-12-31T07:06:00.000Z", content: letter() }), artifact({ id: "report", kind: "monthReport", content: rows(cost()) })], ...over,
});
const kinds = (trail: Trail) => momentsOf(trail).map(({ kind }) => kind);

test("an invoice has only a day, so on that day it stands after the decision of its order", () => {
  expect(kinds(whole())).toEqual(["request", "order", "decision", "invoice", "invoice", "report", "message"]);
  expect(momentsOf(whole()).find(({ kind }) => kind === "invoice")!.at).toBe("2026-12-10");
});

test("a day without an hour does not break the order of hours that are known, also just after midnight in Warsaw", () => {
  const placed = { from: "agent" as const, now: order({ createdAt: "2026-12-09T22:50:00.000Z", decidedAt: "2026-12-09T23:30:00.000Z" }) };
  expect(kinds(whole({ request: null, placed, invoices: [sale()], artifacts: [] }))).toEqual(["order", "decision", "invoice"]);
  const early = artifact({ kind: "companyMessage", createdAt: "2026-12-10T07:00:00.000Z", content: letter() });
  const late = artifact({ id: "b", kind: "monthReport", createdAt: "2026-12-10T12:00:00.000Z", content: report() });
  expect(kinds(whole({ request: null, placed: null, invoices: [], artifacts: [late, early] }))).toEqual(["message", "report"]);
});

test("moments without any date stand where their link does", () => {
  expect(kinds(whole({ request: null, placed: { from: "chat", now: order({ status: "cancelled", decidedAt: undefined }) }, invoices: [sale({ issuedOn: null })] }))).toEqual(["order", "decision", "invoice", "report", "message"]);
  expect(kinds(whole({ request: null, placed: { from: "agent", now: order({ status: "open", decidedAt: undefined }) }, invoices: [], artifacts: [] }))).toEqual(["order"]);
});

test("a value is followed by the role of its field, and a change breaks the thread there", () => {
  const places = (trail: Trail, kind: "amount" | "quantity" | "company") => placesOf(momentsOf(trail), kind).map(({ moment, same }) => `${moment.kind}${same ? "" : " !"}`);
  expect(places(whole(), "amount")).toEqual(["order", "invoice", "invoice", "report", "message"]);
  expect(places(whole(), "quantity")).toEqual(["order", "invoice", "invoice"]);
  expect(places(whole(), "company")).toEqual(["order", "invoice", "invoice", "report"]);
  const less = cost({ gross: 60_000 });
  expect(places(whole({ invoices: [less], artifacts: [artifact({ kind: "monthReport", content: rows(less) })] }), "amount")).toEqual(["order", "invoice !", "report"]);
  expect(places(whole({ invoices: [cost({ gross: null, lines: [], buyer: "" })], artifacts: [] }), "amount")).toEqual(["order"]);
});

test("a letter has the amount only where it is written exactly, and only about its own invoice", () => {
  const marked = (body: string, over = {}) => amountsIn(letter({ body, ...over }), [cost()]).map(({ from, to }) => body.slice(from, to));
  expect(marked("Do zapłaty 697,41 zł, czyli 697,41\u00a0zł.")).toEqual(["697,41 zł", "697,41\u00a0zł"]);
  for (const body of ["Do zapłaty 12 697,41 zł.", "Do zapłaty 1697,41 zł.", "Do zapłaty 697 zł.", "Do zapłaty PLN 697.41."]) expect(marked(body)).toEqual([]);
  expect(marked("To pay: PLN 697.41.", { language: "en" })).toEqual(["PLN 697.41"]);
  expect(marked("Do zapłaty 697,41 zł.", { about: [other] })).toEqual([]);
});

test("a trial takes away only the same finding of the same invoice", () => {
  const invoice = cost();
  expect([unpaid, other].map((one) => goesIfPaid(one, invoice))).toEqual([true, false]);
  expect(goesIfPaid({ ...unpaid, invoice: "another" }, invoice)).toBe(false);
  expect(goesIfPaid({ ...unpaid, said: { ...unpaid.said, pl: { ...unpaid.said.pl, amount: "600,00 zł" } } }, invoice)).toBe(false);
  expect(goesIfPaid({ invoice: COST, said: { en: { ...unpaid.said.en }, pl: { ...unpaid.said.pl } } }, invoice)).toBe(true);
});

test("a part that comes later takes its place among the others, whichever agent was silent", () => {
  const { request, placed, invoices, artifacts } = whole();
  const all = momentsOf(whole());
  const withoutInvoices: Trail = { order: ORDER, silent: ["invoices"], request, placed, invoices: [], artifacts: [] };
  const withoutOrder: Trail = { order: ORDER, silent: ["northdesk"], request, placed: { from: "chat", now: order({ status: "open", decidedAt: undefined }) }, invoices, artifacts };
  expect(kinds(withoutInvoices)).toEqual(["request", "order", "decision"]);
  expect(kinds(withoutOrder)).not.toContain("decision");
  const later = [withPart(withoutInvoices, { order: ORDER, silent: [], invoices, artifacts }), withPart(withoutOrder, { order: ORDER, silent: [], request, placed })];
  for (const trail of later) {
    expect(trail.silent).toEqual([]);
    expect(momentsOf(trail)).toEqual(all);
    for (const kind of ["amount", "quantity", "company"] as const) expect(placesOf(momentsOf(trail), kind)).toEqual(placesOf(all, kind));
  }
  const still = withPart(withoutInvoices, withoutInvoices);
  expect([still.silent, kinds(still)]).toEqual([["invoices"], ["request", "order", "decision"]]);
});
