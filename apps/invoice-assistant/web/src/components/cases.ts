import { type Finding, type InvoiceSummary } from "../../../shared/types";

/** One thing to settle before a month can be closed: an Invoice, or a Finding that has none, such as a missing one. */
export type Case = { key: string; open: Finding[] } & ({ invoice: InvoiceSummary; finding?: undefined } | { finding: Finding; invoice?: undefined });

/** Open Findings first, in their own order, then values to fill in, then the rest that waits for a decision. */
export function casesOf(invoices: InvoiceSummary[], findings: Finding[]): Case[] {
  const open = findings.filter(({ closed }) => !closed);
  const byId = new Map(invoices.map((one) => [one.id, one]));
  const cases = new Map<string, Case>();
  const add = (invoice: InvoiceSummary) => cases.has(invoice.id) || cases.set(invoice.id, { key: invoice.id, invoice, open: open.filter((one) => one.invoices.includes(invoice.id)) });
  for (const finding of open) {
    const known = finding.invoices.flatMap((id) => byId.get(id) ?? []);
    if (known.length) known.forEach(add);
    else cases.set(finding.id, { key: finding.id, finding, open: [finding] });
  }
  const waiting = invoices.filter(({ state }) => state === "to_check");
  for (const invoice of [...waiting.filter(({ unsure }) => unsure.length), ...waiting]) add(invoice);
  return [...cases.values()];
}
