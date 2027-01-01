import type { SaidFinding, Trail, TrailArtifact, TrailInvoice, TrailOrder, TrailRequest } from "../contract";

export type Moment = { key: string; /** Only a day when the hour is not known, and null when nothing is. */ at: string | null } & (
  | { kind: "request"; request: TrailRequest }
  | { kind: "order"; order: TrailOrder; from: "agent" | "chat" }
  | { kind: "decision"; order: TrailOrder }
  | { kind: "invoice"; invoice: TrailInvoice }
  | { kind: "report"; artifact: Extract<TrailArtifact, { kind: "monthReport" }> }
  | { kind: "message"; artifact: Extract<TrailArtifact, { kind: "companyMessage" }> }
);
/** On one day this is the order of the links. */
const RANK: Record<Moment["kind"], number> = { request: 0, order: 1, decision: 2, invoice: 3, report: 4, message: 5 };

const warsaw = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" });
export const isDay = (at: string) => at.length === 10;
const dayOf = (at: string) => (isDay(at) ? at : warsaw.format(new Date(at)));

/** Adds what an agent said when it was asked again. What the page already has from the others stays. */
export const withPart = (trail: Trail, part: Trail): Trail => ({ ...trail, ...part });

export function momentsOf({ request, placed, invoices = [], artifacts = [] }: Trail): Moment[] {
  const all: Moment[] = [];
  if (request) all.push({ key: "request", kind: "request", at: request.at, request });
  if (placed) {
    all.push({ key: "order", kind: "order", at: placed.now.createdAt, order: placed.now, from: placed.from });
    if (placed.now.status !== "open") all.push({ key: "decision", kind: "decision", at: placed.now.decidedAt ?? null, order: placed.now });
  }
  for (const invoice of invoices) all.push({ key: invoice.id, kind: "invoice", at: invoice.issuedOn, invoice });
  for (const artifact of artifacts) all.push(artifact.kind === "monthReport" ? { key: artifact.id, kind: "report", at: artifact.createdAt, artifact } : { key: artifact.id, kind: "message", at: artifact.content.sentAt ?? artifact.createdAt, artifact });

  const timed = (one: Moment) => one.at !== null && !isDay(one.at);
  const line = all.filter(timed).toSorted((a, b) => Date.parse(a.at!) - Date.parse(b.at!) || RANK[a.kind] - RANK[b.kind]);
  for (const one of all.filter((moment) => !timed(moment)).toSorted((a, b) => RANK[a.kind] - RANK[b.kind])) {
    const isBefore = (other: Moment) => {
      const [day, own] = [other.at && dayOf(other.at), one.at];
      return day && own && day !== own ? day < own : RANK[other.kind] <= RANK[one.kind];
    };
    line.splice(line.findLastIndex(isBefore) + 1, 0, one);
  }
  return line;
}

export const VALUES = ["amount", "quantity", "company"] as const;
export type ValueKind = (typeof VALUES)[number];
/** Where a value stands in a document. The place comes from the role of the field and not from equal numbers. */
export interface Place {
  moment: Moment;
  /** To compare, and not to show. */
  is: string;
  /** False when it is not the same as in the place before. */
  same: boolean;
}

const grosze = (zloty: number) => Math.round(zloty * 100);
const reportRows = ({ artifact }: Extract<Moment, { kind: "report" }>) => artifact.content.invoices;

function valueIn(moment: Moment, kind: ValueKind, invoices: TrailInvoice[]): string | null {
  const one = <T extends string | null>(values: T[]) => [...new Set(values.filter((value) => value))].join(" | ") || null;
  const sum = (gross: number | null, currency: string) => (gross === null ? null : `${gross} ${currency}`);
  switch (moment.kind) {
    case "request": case "decision": return null;
    case "order": return kind === "amount" ? sum(grosze(moment.order.totalGross), "PLN") : kind === "company" ? moment.order.company : one([moment.order.lines.map(({ quantity }) => quantity).join(", ")]);
    case "invoice": {
      const { gross, currency, buyer, lines } = moment.invoice;
      return kind === "amount" ? sum(gross, currency) : kind === "company" ? buyer || null : one([lines.map(({ quantity }) => quantity).join(", ")]);
    }
    case "report":
      if (kind === "amount") return one(reportRows(moment).map(({ gross, currency }) => sum(gross, currency)));
      return kind === "company" ? one(reportRows(moment).map(({ direction, partner }) => (direction === "sales" ? partner : moment.artifact.content.company))) : null;
    case "message":
      return kind === "amount" ? one(amountsIn(moment.artifact.content, invoices).map(({ gross, currency }) => sum(gross, currency))) : null;
  }
}

export function placesOf(moments: Moment[], kind: ValueKind): Place[] {
  const invoices = moments.flatMap((one) => (one.kind === "invoice" ? [one.invoice] : []));
  const found = moments.flatMap((moment) => { const is = valueIn(moment, kind, invoices); return is === null ? [] : [{ moment, is }]; });
  return found.map((place, at) => ({ ...place, same: !at || found[at - 1]!.is === place.is }));
}

export interface Written { from: number; to: number; gross: number; currency: string }
/** The gross amounts of the Invoices that this letter is about, only where it has them exactly as they are formatted. A person may have changed the words. */
export function amountsIn({ body, language, about }: Extract<TrailArtifact, { kind: "companyMessage" }>["content"], invoices: TrailInvoice[]): Written[] {
  const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");
  const text = plain(body);
  const found: Written[] = [];
  for (const { id, gross, currency } of invoices) {
    if (gross === null || !about.some(({ invoice }) => invoice === id)) continue;
    const amount = plain(new Intl.NumberFormat(language === "pl" ? "pl-PL" : "en-GB", { style: "currency", currency }).format(gross / 100));
    for (let from = text.indexOf(amount); from >= 0; from = text.indexOf(amount, from + 1)) {
      const to = from + amount.length;
      // Not the end or the beginning of a longer number.
      if (/\d[ .,]?$/.test(text.slice(0, from)) && /^\d/.test(amount) || /^\d/.test(text.slice(to)) || found.some((other) => from < other.to && other.from < to)) continue;
      found.push({ from, to, gross, currency });
    }
  }
  return found.toSorted((a, b) => a.from - b.from);
}

const FIELDS = ["title", "tag", "detail", "amount"] as const;
const sameWords = (a: SaidFinding, b: SaidFinding) => FIELDS.every((field) => a.said.pl[field] === b.said.pl[field] && a.said.en[field] === b.said.en[field]);
/** Whether this Finding of a saved document would go if the Invoice were paid today: only the same one, said in the same words. */
export const goesIfPaid = (finding: SaidFinding, { id, ifPaid }: TrailInvoice) => finding.invoice === id && ifPaid.some((one) => sameWords(one, finding));
