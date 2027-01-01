import { say, spoken } from "language";
import { quantityPl } from "@/lib/agents/vendor/northdesk/format";
import type { TrailInvoice, TrailOrder } from "@/lib/contract";
import { amountsIn, isDay, type Moment, type ValueKind } from "@/lib/trail/moments";
import { dated } from "../api";
import { dayName, money } from "../MonthReportCard";

export const zloty = (amount: number) => money(Math.round(amount * 100));
/** Northdesk keeps the unit of an ordered line only in Polish. */
export const orderQuantity = ({ quantity, unitPl }: TrailOrder["lines"][number]) => (spoken() === "pl" ? quantityPl(quantity, { unitPl }) : String(quantity));
export const invoiceQuantity = ({ quantity, unit }: TrailInvoice["lines"][number]) => `${quantity.toLocaleString(spoken() === "pl" ? "pl-PL" : "en-GB")} ${unit}`.trim();
export const timeOf = (at: string | null) => (at === null ? say("bez daty", "no date") : isDay(at) ? dayName(at) : dated(at));

export function nameOf(moment: Moment): string {
  switch (moment.kind) {
    case "request": return say("Twoja prośba", "Your request");
    case "order": return say("Zamówienie", "Order");
    case "decision": return { open: "", accepted: say("Przyjęcie w Northdesk", "Accepted by Northdesk"), rejected: say("Odrzucenie w Northdesk", "Rejected by Northdesk"), cancelled: say("Wycofanie zamówienia", "Order withdrawn") }[moment.order.status];
    case "invoice": return moment.invoice.direction === "sales" ? say("Faktura sprzedaży", "Sales invoice") : say("Faktura kosztowa", "Cost invoice");
    case "report": return say("Raport miesiąca", "Month report");
    case "message": return moment.artifact.content.sentAt ? say("Wiadomość wysłana", "Message sent") : say("Szkic wiadomości", "Draft of a message");
  }
}

const joined = (words: string[]) => [...new Set(words.filter(Boolean))].join(", ");
/** A value as this document has it. */
export function wordsIn(moment: Moment, kind: ValueKind, invoices: TrailInvoice[]): string {
  const several = (count: number) => say(`ilości z ${count} pozycji`, `quantities of ${count} lines`);
  switch (moment.kind) {
    case "order": {
      const { totalGross, company, lines } = moment.order;
      return kind === "amount" ? zloty(totalGross) : kind === "company" ? company : lines.length === 1 ? orderQuantity(lines[0]!) : several(lines.length);
    }
    case "invoice": {
      const { gross, currency, buyer, lines } = moment.invoice;
      return kind === "amount" ? (gross === null ? "" : money(gross, currency)) : kind === "company" ? buyer : lines.length === 1 ? invoiceQuantity(lines[0]!) : several(lines.length);
    }
    case "report": return joined(moment.artifact.content.invoices.map(({ gross, currency, direction, partner }) => (kind === "amount" ? (gross === null ? "" : money(gross, currency)) : direction === "sales" ? partner : moment.artifact.content.company)));
    case "message": return joined(amountsIn(moment.artifact.content, invoices).map(({ gross, currency }) => money(gross, currency)));
    default: return "";
  }
}
