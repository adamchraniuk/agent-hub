import { createHash } from "node:crypto";
import { type Finding, FINDING_KINDS, type InvoiceSummary, type MissingFinding, type Party, type SumsFinding, type Unsure, type VatRate } from "../../../shared/types.ts";
import { vatOf } from "../invoices/vat.ts";

/** What the checks need to know about an Invoice. */
export type Checked = Omit<InvoiceSummary, "attention" | "category"> & {
  seller: Party;
  buyer: Party;
  lines: { name: string; rate: VatRate; net: number; vat: number }[];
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

const monthOf = (day: string) => day.slice(0, 7);
const isDated = ({ unsure }: Checked) => !unsure.includes("issuedOn");
/** An Invoice without a read date holds the day of its import, which says nothing about its month. */
const readMonth = (one: Checked) => (isDated(one) ? monthOf(one.issuedOn) : null);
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
  return grouped(invoices, same).flatMap((group) => {
    if (new Set(group.map(({ source }) => source)).size < 2) return [];
    const copies = group
      .map(({ id, source, issuedOn, gross, currency, state }) => ({ invoiceId: id, source, issuedOn, gross, currency, state }))
      .sort((a, b) => (a.source + a.invoiceId < b.source + b.invoiceId ? -1 : 1));
    const [first] = group as [Checked];
    const about = copies.map(({ state: _, ...values }) => values);
    return finding(first, { kind: "duplicate", month: group.every(isDated) ? monthOf(copies[0]!.issuedOn) : null, number: first.number, copies, invoices: copies.map(({ invoiceId }) => invoiceId) }, about);
  });
}

/** The next ones show when these are corrected. */
const MAX_LINES = 5;
const NEEDED_FOR_SUMS: Unsure[] = ["lines", "net", "vat", "gross"];

/** Programs round VAT of each line or of the whole rate, so up to one grosz for each line is not a difference. The document's own total has no such excuse. */
function sums(one: Checked): Finding[] {
  if (one.unsure.some((name) => NEEDED_FOR_SUMS.includes(name))) return [];
  const netOf = (lines: Checked["lines"]) => lines.reduce((sum, line) => sum + line.net, 0);
  const net = netOf(one.lines);
  const vat = grouped(one.lines, ({ rate }) => rate).reduce((sum, lines) => sum + vatOf(netOf(lines), lines[0]!.rate), 0);
  const ofLines = one.lines.flatMap((line, at): SumsFinding["parts"] => {
    const counted = vatOf(line.net, line.rate);
    return Math.abs(line.vat - counted) > 1 ? [{ part: "vat", stated: line.vat, counted, line: { at: at + 1, name: line.name } }] : [];
  });
  const all: (SumsFinding["parts"][number] & { spare: number })[] = [
    { part: "net", stated: one.net, counted: net, spare: one.lines.length },
    { part: "vat", stated: one.vat, counted: vat, spare: one.lines.length },
    { part: "gross", stated: one.gross, counted: one.net + one.vat, spare: 0 },
  ];
  const parts = [...all.filter(({ stated, counted, spare }) => Math.abs(stated - counted) > spare).map(({ spare: _, ...part }) => part), ...ofLines.slice(0, MAX_LINES)];
  return parts.length ? [finding(one, { kind: "sums", month: readMonth(one), number: one.number, parts, invoices: [one.id] }, [one.id, parts])] : [];
}

const WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7];
/** A number from another country has letters, and there is no rule for it here. A person who buys may have none. */
function wrongTaxId(taxId: string): boolean {
  const digits = taxId.replace(/^PL|[\s-]/g, "");
  if (!/^\d+$/.test(digits)) return false;
  return digits.length !== 10 || WEIGHTS.reduce((sum, weight, at) => sum + weight * Number(digits[at]), 0) % 11 !== Number(digits[9]);
}
const taxIds = (one: Checked): Finding[] =>
  (["seller", "buyer"] as const).flatMap((side) => {
    const { taxId } = one[side];
    return wrongTaxId(taxId) ? [finding(one, { kind: "tax_id", month: readMonth(one), number: one.number, side, taxId, invoices: [one.id] }, [one.id, side, taxId])] : [];
  });

function unpaid(one: Checked, today: string): Finding[] {
  const { id, direction, dueOn, paidOn, number, gross, unsure } = one;
  if (direction !== "cost" || !dueOn || paidOn || dueOn >= today || unsure.includes("gross")) return [];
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
  return grouped(sent.filter(isDated), (one) => JSON.stringify([one.companyId, who(one.seller)])).flatMap((group) => {
    const first = new Map<string, Checked>();
    for (const one of group.toSorted((a, b) => (a.issuedOn + a.id < b.issuedOn + b.id ? -1 : 1))) if (!first.has(monthOf(one.issuedOn))) first.set(monthOf(one.issuedOn), one);
    return [...first.keys()].flatMap((last) => {
      const month = shifted(last, 1);
      const before = Array.from({ length: IN_A_ROW }, (_, ago) => first.get(shifted(last, -ago)));
      if (first.has(month) || !before.every((one) => one !== undefined)) return [];
      if (today < missingFrom(month, Math.max(...before.map(({ issuedOn }) => Number(issuedOn.slice(8)))))) return [];
      if (sent.some((one) => one.companyId === before[0]!.companyId && (!isDated(one) || monthOf(one.issuedOn) === month) && mayBeSame(before[0]!.seller, one))) return [];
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
