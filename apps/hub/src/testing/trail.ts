import type { CompanyMessageData, MonthReportData, SaidFinding, TrailInvoice, TrailOrder } from "../lib/contract";

export const ORDER = "OR-OR3MOT";
export const SALE = "0a1b2c3d-0000-4000-8000-000000000001";
export const COST = "0a1b2c3d-0000-4000-8000-000000000002";
const BUYER = "Testowa Papiernia";
const NUMBER = "ND/2026/12/OR3MOT";

export const order = (over: Partial<TrailOrder> = {}): TrailOrder => ({
  id: ORDER, status: "accepted", createdAt: "2026-12-10T08:14:00.000Z", decidedAt: "2026-12-10T10:40:00.000Z", company: BUYER, total: 567, totalGross: 697.41,
  lines: [{ name: "Copy paper A4 80 g, white", namePl: "Papier ksero A4 80 g, biały", unitPl: "ryza (500 ark.)", quantity: 30, unitPrice: 18.9 }], ...over,
});
const finding = (invoice: string, tag: string, tagEn: string): SaidFinding => ({
  said: { pl: { title: "Northdesk", tag, detail: `${NUMBER} · termin 24 gru 2026`, amount: "697,41 zł" }, en: { title: "Northdesk", tag: tagEn, detail: `${NUMBER} · due 24 Dec 2026`, amount: "PLN 697.41" } }, invoice,
});
export const unpaid = finding(COST, "Niezapłacona po terminie", "Unpaid after the due date");
export const other: SaidFinding = { said: { pl: { title: "Telekom", tag: "Brak faktury", detail: "grudzień 2026", amount: "158,67 zł" }, en: { title: "Telekom", tag: "Missing invoice", detail: "December 2026", amount: "PLN 158.67" } } };

export const sale = (over: Partial<TrailInvoice> = {}): TrailInvoice => ({
  id: SALE, company: "Northdesk", direction: "sales", state: "approved", number: NUMBER, seller: "Northdesk", buyer: BUYER, issuedOn: "2026-12-10", dueOn: "2026-12-24", paidOn: null, currency: "PLN", net: 56_700, vat: 13_041, gross: 69_741,
  lines: [{ name: "Papier ksero A4 80 g, biały", quantity: 30, unit: "ryza", unitPrice: 1890, net: 56_700 }], decisions: [{ before: "to_check", after: "approved", by: "Ola", at: "2026-12-11T09:00:00.000Z" }], findings: [], ifPaid: [], view: { company: "northdesk", month: "2026-12", invoice: SALE }, ...over,
});
export const cost = (over: Partial<TrailInvoice> = {}): TrailInvoice => sale({ id: COST, company: BUYER, direction: "cost", findings: [unpaid], ifPaid: [unpaid], view: { company: "papiernia", month: "2026-12", invoice: COST }, ...over });

export const report = (invoices: TrailInvoice[] = [cost()], findings: SaidFinding[] = [unpaid, other]): MonthReportData => ({
  company: BUYER, month: "2026-12", totals: [{ direction: "cost", invoices: 4, net: 300_000, vat: 69_000, gross: 369_000 }], categories: [], rates: [], findings, waiting: 0, undated: 0, uncounted: 0, view: { company: "papiernia", month: "2026-12" },
  invoices: [...invoices.map(({ id, number, seller, buyer, direction, issuedOn, gross, currency }) => ({ id, number, partner: direction === "cost" ? seller : buyer, direction, issuedOn, gross, currency, counted: true, about: { pl: "Do sprawdzenia", en: "To check" } })),
    { id: "0a1b2c3d-0000-4000-8000-000000000009", number: "TS/9", partner: "Telekom", direction: "cost", issuedOn: "2026-12-02", gross: 15_867, currency: "PLN", counted: true, about: { pl: "Zatwierdzona", en: "Approved" } }],
});
export const letter = (over: Partial<CompanyMessageData> = {}): CompanyMessageData => ({
  company: BUYER, to: "testowa-papiernia@example.com", language: "pl", subject: "Niezapłacona faktura", body: `Dzień dobry,\n\nfaktura ${NUMBER} na 697,41 zł czeka na zapłatę od 24 grudnia.\n\nPozdrawiamy`, about: [unpaid], edited: false, sentAt: null, view: { company: "papiernia", month: "2026-12", message: "0a1b2c3d-0000-4000-8000-0000000000aa" }, ...over,
});
