import type { ComponentType } from "react";
import type { HubData, HubMessage, InvoicesView } from "@/lib/contract";
import { CompanyMessageCard, messageTitle } from "./CompanyMessageCard";
import { InvoicesCard } from "./InvoicesCard";
import { MonthReportCard, reportTitle } from "./MonthReportCard";

type Kind = "invoices" | "monthReport" | "companyMessage";
interface Shown<Data> {
  titleOf: (data: Data) => string;
  Card: ComponentType<{ data: Data; chat: { shown: boolean; onShow: (view: InvoicesView) => void } }>;
}
const CARDS: { [K in Kind as `data-${K}`]: Shown<HubData[K]> } = {
  "data-invoices": { titleOf: ({ title }) => title, Card: InvoicesCard },
  "data-monthReport": { titleOf: reportTitle, Card: MonthReportCard },
  "data-companyMessage": { titleOf: messageTitle, Card: CompanyMessageCard },
};

type Part = HubMessage["parts"][number];
type InvoicesPart = Extract<Part, { type: keyof typeof CARDS }>;
export const isInvoicesPart = (part: Part): part is InvoicesPart => part.type in CARDS;
export const invoicesCardOf = (part: InvoicesPart) => CARDS[part.type] as Shown<InvoicesPart["data"]>;
