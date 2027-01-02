import type { Category, DueDay, Finding, InvoiceSummary, Outside, StartSums, Twice } from "../../../shared/types.ts";
import { doubledIn } from "../findings/findingRow.ts";
import { isCounted, isWaiting } from "../invoices/sums.ts";
import { isAmountUnread, mayMatch, monthOf } from "../invoices/unread.ts";

const ADDED = 5;

export interface Facts {
  invoices: InvoiceSummary[];
  /** Of the whole Office. */
  findings: Finding[];
  /** The ids of those that came with an import, from the newest. */
  imported: string[];
  today: string;
  /** The month of the costs. Without it the newest one that is over, because the first days of a month say little about its costs. */
  month?: string;
}

const total = (invoices: Pick<InvoiceSummary, "gross">[]) => invoices.reduce((sum, { gross }) => sum + gross, 0);
function outsideOf(invoices: InvoiceSummary[]): Outside[] {
  const currencies = new Map<string | null, InvoiceSummary[]>();
  for (const one of invoices) {
    if (one.state === "rejected" || !one.outOfScope.length) continue;
    const currency = isAmountUnread(one, "gross") ? null : one.currency;
    currencies.set(currency, [...(currencies.get(currency) ?? []), one]);
  }
  return [...currencies].map(([currency, those]) => ({ currency, gross: currency ? total(those) : 0, invoices: those.length })).sort((a, b) => Number(!a.currency) - Number(!b.currency) || (a.currency ?? "").localeCompare(b.currency ?? ""));
}
const brief = ({ id, companyId, partner, number, gross }: InvoiceSummary) => ({ id, companyId, partner, number, gross });

/** What the start shows, counted from the Invoices by the same rules as the list and the Month Report. */
export function startOf({ invoices, findings, imported, today, month: asked }: Facts): StartSums {
  const costs = invoices.filter(({ direction }) => direction === "cost");
  const counted = costs.filter(isCounted);
  const unread = costs.filter(isWaiting);
  const twiceIn = (sum: InvoiceSummary[]): Twice[] => doubledIn(sum, invoices, findings).map(({ invoice: { id, partner, number } }) => ({ id, partner, number }));

  const unpaid = counted.filter(({ paidOn }) => !paidOn);
  const days = new Map<string, InvoiceSummary[]>();
  for (const one of unpaid) if (one.dueOn) days.set(one.dueOn, [...(days.get(one.dueOn) ?? []), one]);
  const line: DueDay[] = [...days].sort(([a], [b]) => a.localeCompare(b)).map(([dueOn, those]) => ({ dueOn, gross: total(those), invoices: those.toSorted((a, b) => b.gross - a.gross).map(brief) }));

  const months = [...new Set(counted.map(monthOf))].sort().reverse();
  const month = asked ?? months.find((one) => one < today.slice(0, 7)) ?? months[0] ?? null;
  const mayBeOfMonth = (one: InvoiceSummary) => !month || mayMatch(one, "issuedOn", monthOf(one) === month);
  const ofMonth = counted.filter((one) => monthOf(one) === month);
  const companies = [...new Set(ofMonth.map(({ companyId }) => companyId))].map((id) => {
    const own = ofMonth.filter(({ companyId }) => companyId === id);
    const categories = new Map<Category, number>();
    for (const { category, gross } of own) if (category) categories.set(category, (categories.get(category) ?? 0) + gross);
    return { id, gross: total(own), categories: [...categories].map(([category, gross]) => ({ category, gross })).sort((a, b) => b.gross - a.gross) };
  });

  const known = new Map(invoices.map((one) => [one.id, one]));
  return {
    today,
    payments: {
      days: line, late: line.reduce((sum, { dueOn, gross }) => (dueOn < today ? sum + gross : sum), 0),
      undated: unpaid.filter(({ dueOn }) => !dueOn).length, waiting: unread.filter(({ paidOn }) => !paidOn).length, outside: outsideOf(costs.filter(({ paidOn }) => !paidOn)), twice: twiceIn(unpaid.filter(({ dueOn }) => dueOn)),
    },
    costs: {
      month, months, companies: companies.sort((a, b) => b.gross - a.gross), gross: total(ofMonth),
      waiting: unread.filter(mayBeOfMonth).length, outside: outsideOf(costs.filter(mayBeOfMonth)), twice: twiceIn(ofMonth),
    },
    added: imported.flatMap((id) => known.get(id) ?? []).slice(0, ADDED).map((one) => ({ ...brief(one), source: one.source, currency: one.currency, unsure: one.unsure })),
  };
}
