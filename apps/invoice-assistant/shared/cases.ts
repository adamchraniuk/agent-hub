import type { Finding, InvoiceSummary } from "./types.ts";

/** One thing to settle before a month can be closed: an Invoice, or a Finding that has none, such as a missing one. */
type Known = Pick<InvoiceSummary, "id" | "state" | "unsure">;
export type Case<One extends Known = InvoiceSummary> = { key: string; open: Finding[] } & ({ invoice: One; finding?: undefined } | { finding: Finding; invoice?: undefined });

/** Open Findings first, in their own order, then values to fill in, then the rest that waits for a decision. */
export function casesOf<One extends Known>(invoices: One[], findings: Finding[]): Case<One>[] {
  const open = findings.filter(({ closed }) => !closed);
  const byId = new Map(invoices.map((one) => [one.id, one]));
  const cases = new Map<string, Case<One>>();
  const add = (invoice: One) => cases.has(invoice.id) || cases.set(invoice.id, { key: invoice.id, invoice, open: open.filter((one) => one.invoices.includes(invoice.id)) });
  for (const finding of open) {
    const known = finding.invoices.flatMap((id) => byId.get(id) ?? []);
    if (known.length) known.forEach(add);
    else cases.set(finding.id, { key: finding.id, finding, open: [finding] });
  }
  const waiting = invoices.filter(({ state }) => state === "to_check");
  for (const invoice of [...waiting.filter(({ unsure }) => unsure.length), ...waiting]) add(invoice);
  return [...cases.values()];
}
