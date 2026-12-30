import { createHash } from "node:crypto";
import { type Finding, FINDING_KINDS, type InvoiceSummary, type MissingFinding, type Party, type SumsFinding, type Unsure, type VatRate } from "../../../shared/types.ts";
import { bareTaxId, isPolishTaxId } from "../../../shared/taxId.ts";
import { mayMatch, monthOf } from "../invoices/unread.ts";
import { vatOf } from "../invoices/vat.ts";

/** What the checks need to know about an Invoice. */
export type Checked = Omit<InvoiceSummary, "attention" | "category"> & {
  seller: Party;
  buyer: Party;
  /** `discount` is null when nobody knows whether there is one. */
  lines: { name: string; quantity: number; unitPrice: number; discount: number | null; rate: VatRate; net: number; vat: number }[];
};

type Of<Kind> = Kind extends Finding ? Omit<Kind, "id" | "companyId" | "partner" | "closed"> : never;
type Found = Of<Finding>;

/** An Invoice that comes on another day than usual is not missing yet. */
const DAYS_TO_SPARE = 3;
/** So many months in a row make a monthly Invoice. */
const IN_A_ROW = 3;

function finding(at: Pick<Checked, "companyId" | "partner">, found: Found, about: unknown[]): Finding {
  const id = createHash("sha256").update(JSON.stringify([found.kind, at.companyId, ...about])).digest("hex").slice(0, 32);
  return { id, companyId: at.companyId, partner: at.partner, closed: null, ...found };
}

const readMonth = (one: Checked) => monthOf(one) || null;
export function shifted(month: string, by: number): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, number - 1 + by)).toISOString().slice(0, 7);
}

function grouped<Item>(items: Item[], keyOf: (item: Item) => string): Item[][] {
  const groups = new Map<string, Item[]>();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return [...groups.values()];
}
const who = ({ taxId, name }: Party) => taxId || name;

function duplicates(invoices: Checked[]): Finding[] {
  const same = (one: Checked) => JSON.stringify([one.companyId, one.direction, who(one.seller), one.number.replace(/\s/g, "").toUpperCase()]);
  return grouped(invoices.filter(({ seller, number }) => number && who(seller)), same).flatMap((group) => {
    if (group.length < 2) return [];
    const copies = group
      .map(({ id, source, issuedOn, gross, currency, state }) => ({ invoiceId: id, source, issuedOn, gross, currency, state }))
      .sort((a, b) => (a.source + a.invoiceId < b.source + b.invoiceId ? -1 : 1));
    const [first] = group as [Checked];
    const about = copies.map(({ state: _, ...values }) => values);
    return finding(first, { kind: "duplicate", month: group.every(monthOf) ? copies[0]!.issuedOn.slice(0, 7) : null, number: first.number, copies, invoices: copies.map(({ invoiceId }) => invoiceId) }, about);
  });
}

/** The next ones show when these are corrected. */
const MAX_LINES = 5;
const NEEDED_FOR_SUMS: Unsure[] = ["lines", "net", "vat", "gross"];

/** Half of the last digit that a price in grosze has. One without a part of a grosz may be rounded to a whole one. */
const roundedBy = (unitPrice: number) => 0.5 / 10 ** (/\.(\d*?)0*$/.exec(unitPrice.toFixed(6))![1]!.length);

/** What quantity and price give, when the stated net amount is another one. A lower one may have a discount that nobody told us about. */
function netOfLine({ quantity, unitPrice, discount, net }: Checked["lines"][number]): number | null {
  const whole = quantity * unitPrice;
  const counted = whole - Math.sign(whole) * Math.abs(discount ?? 0);
  const spare = Math.abs(quantity) * roundedBy(unitPrice) + 1;
  if (Math.abs(net - counted) <= spare + 1e-6) return null;
  const isLower = net * counted >= 0 && Math.abs(net) < Math.abs(counted);
  return discount === null && isLower ? null : Math.round(counted);
}

/** Programs round VAT of each line or of the whole rate, so up to one grosz for each line is not a difference. The document's own total has no such excuse. */
function sums(one: Checked): Finding[] {
  if (one.unsure.some((name) => NEEDED_FOR_SUMS.includes(name))) return [];
  const netOf = (lines: Checked["lines"]) => lines.reduce((sum, line) => sum + line.net, 0);
  const net = netOf(one.lines);
  const vat = grouped(one.lines, ({ rate }) => rate).reduce((sum, lines) => sum + vatOf(netOf(lines), lines[0]!.rate), 0);
  const ofLines = one.lines.flatMap((line, at): SumsFinding["parts"] => {
    const which = { at: at + 1, name: line.name };
    const [net, vat] = [netOfLine(line), vatOf(line.net, line.rate)];
    return [
      ...(net === null ? [] : [{ part: "net" as const, stated: line.net, counted: net, line: { ...which, ...(line.discount && { discount: Math.round(Math.abs(line.discount)) }) } }]),
      ...(Math.abs(line.vat - vat) > 1 ? [{ part: "vat" as const, stated: line.vat, counted: vat, line: which }] : []),
    ];
  });
  const all: (SumsFinding["parts"][number] & { spare: number })[] = [
    { part: "net", stated: one.net, counted: net, spare: one.lines.length },
    { part: "vat", stated: one.vat, counted: vat, spare: one.lines.length },
    { part: "gross", stated: one.gross, counted: one.net + one.vat, spare: 0 },
  ];
  const parts = [...all.filter(({ stated, counted, spare }) => Math.abs(stated - counted) > spare).map(({ spare: _, ...part }) => part), ...ofLines.slice(0, MAX_LINES)];
  return parts.length ? [finding(one, { kind: "sums", month: readMonth(one), number: one.number, parts, invoices: [one.id] }, [one.id, parts])] : [];
}

/** A number from another country has letters, and there is no rule for it here. A person who buys may have none. */
function wrongTaxId(taxId: string): boolean {
  const digits = bareTaxId(taxId);
  return /^\d+$/.test(digits) && !isPolishTaxId(digits);
}
const taxIds = (one: Checked): Finding[] =>
  (["seller", "buyer"] as const).flatMap((side) => {
    const { taxId } = one[side];
    return wrongTaxId(taxId) ? [finding(one, { kind: "tax_id", month: readMonth(one), number: one.number, side, taxId, invoices: [one.id] }, [one.id, side, taxId])] : [];
  });

function unpaid(one: Checked, today: string): Finding[] {
  const { id, direction, dueOn, paidOn, number, gross, unsure } = one;
  if (direction !== "cost" || !dueOn || paidOn || dueOn >= today || unsure.includes("gross") || unsure.includes("paidOn")) return [];
  return [finding(one, { kind: "unpaid", month: readMonth(one), number, dueOn, gross, invoices: [id] }, [id, dueOn, gross])];
}

/** The first day on which an Invoice of the month counts as missing. */
function missingFrom(month: string, usualDay: number): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return new Date(Date.UTC(year, number - 1, Math.min(usualDay, last) + DAYS_TO_SPARE + 1)).toISOString().slice(0, 10);
}

/** Also when the side was not read, or only its name or its number was. */
function mayBeSame(supplier: Party, { seller, unsure }: Checked): boolean {
  const [noName, noNumber] = [unsure.includes("seller"), unsure.includes("sellerTaxId")];
  if (noName && noNumber) return true;
  return (!noNumber && !!seller.taxId && seller.taxId === supplier.taxId) || (!noName && seller.name.trim().toLowerCase() === supplier.name.trim().toLowerCase());
}

/** An Invoice whose date was not read proves no month, and it may be the missing one. */
function missing(invoices: Checked[], today: string): Finding[] {
  const sent = invoices.filter(({ direction, outOfScope }) => direction === "cost" && !outOfScope.includes("correction"));
  return grouped(sent.filter(monthOf), (one) => JSON.stringify([one.companyId, who(one.seller)])).flatMap((group) => {
    const first = new Map<string, Checked>();
    for (const one of group.toSorted((a, b) => (a.issuedOn + a.id < b.issuedOn + b.id ? -1 : 1))) if (!first.has(monthOf(one))) first.set(monthOf(one), one);
    return [...first.keys()].flatMap((last) => {
      const month = shifted(last, 1);
      const before = Array.from({ length: IN_A_ROW }, (_, ago) => first.get(shifted(last, -ago)));
      if (first.has(month) || !before.every((one) => one !== undefined)) return [];
      if (today < missingFrom(month, Math.max(...before.map(({ issuedOn }) => Number(issuedOn.slice(8)))))) return [];
      if (sent.some((one) => one.companyId === before[0]!.companyId && mayMatch(one, "issuedOn", monthOf(one) === month) && mayBeSame(before[0]!.seller, one))) return [];
      const earlier: MissingFinding["earlier"] = before.map(({ id, number, issuedOn, gross, currency }) => ({ invoiceId: id, number, issuedOn, gross, currency }));
      return finding(before[0]!, { kind: "missing", month, earlier, invoices: [] }, [who(before[0]!.seller), month]);
    });
  });
}

const inOrder = (a: Finding, b: Finding) =>
  (b.month ?? "").localeCompare(a.month ?? "") || FINDING_KINDS.indexOf(a.kind) - FINDING_KINDS.indexOf(b.kind) || a.partner.localeCompare(b.partner, "pl") || a.id.localeCompare(b.id);

/** Every Finding of an Office on a day, YYYY-MM-DD, from the newest month, and those without one last. Rejected Invoices do not count, as if they never came. */
export function findAll(all: Checked[], today: string): Finding[] {
  const invoices = all.filter(({ state }) => state !== "rejected");
  const inScope = invoices.filter(({ outOfScope }) => !outOfScope.length);
  return [...duplicates(invoices), ...missing(invoices, today), ...inScope.flatMap((one) => [...sums(one), ...taxIds(one), ...unpaid(one, today)])].sort(inOrder);
}
