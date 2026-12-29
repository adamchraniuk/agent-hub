import { spoken } from "language";
import { datePl, minute, piecesLine as piecesLinePl, piecesPerUnit, quantityPl, unitLabelPl, type UnitSource, zl } from "@/lib/agents/vendor/northdesk/format";

const polish = () => spoken() === "pl";
const zloty = new Intl.NumberFormat("en-GB", { style: "currency", currency: "PLN", currencyDisplay: "code" });
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const unitEn = ({ unit }: UnitSource) => unit ?? "pcs";

export const money = (amount: number) => (polish() ? zl(amount) : zloty.format(amount));
export const date = (iso: string) => (polish() || Number.isNaN(Date.parse(iso)) ? datePl(iso) : day.format(new Date(minute(iso).slice(0, 10))));
export const unitLabel = (source: UnitSource) => (polish() ? unitLabelPl(source) : unitEn(source));
export const quantity = (count: number, source: UnitSource) => (polish() ? quantityPl(count, source) : source.unit && source.unit !== "piece" ? `${count} × ${source.unit}` : `${count} pcs`);
export function piecesLine(count: number, source: UnitSource & { piecesPerUnit?: number }): string | undefined {
  if (polish()) return piecesLinePl(count, source);
  const pieces = piecesPerUnit(source);
  return pieces && pieces > 1 ? `${count} × ${unitEn(source)} = ${(count * pieces).toLocaleString("en-GB")} pcs` : undefined;
}
export const productName = ({ name, namePl }: { name: string; namePl?: string }) => (polish() ? namePl || name : name);
