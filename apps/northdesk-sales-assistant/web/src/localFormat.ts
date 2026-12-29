import { localeOf, say, spoken } from "language";
import { datePl, dateTimePl, percent as percentOf, piecesLine as piecesLinePl, piecesPerUnit, pln, quantityPl, unitLabelPl, type UnitSource, zl } from "./format.ts";

const polish = () => spoken() === "pl";
const english = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", ...options });
const dateEn = english({ timeZone: "UTC" });
const dateTimeEn = english({ timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" });

const known = (iso: string) => !Number.isNaN(Date.parse(iso));

export const money = (amount: number) => (polish() ? zl(amount) : pln(amount));
export const date = (iso: string) => (polish() || !known(iso) ? datePl(iso) : dateEn.format(new Date(iso.slice(0, 10))));
export const dateTime = (iso: string) => (polish() || !known(iso) ? dateTimePl(iso) : dateTimeEn.format(new Date(iso)));
export const percent = (value: number | null | undefined) => (value == null ? say("brak", "n/a") : percentOf(value));

const unitEn = ({ unit }: UnitSource) => (!unit || unit === "piece" ? "pcs" : unit);
export const unitLabel = (source: UnitSource) => (polish() ? unitLabelPl(source) : (source.unit ?? "piece"));
export const quantity = (count: number, source: UnitSource) =>
  polish() ? quantityPl(count, source) : unitEn(source) === "pcs" ? `${count} pcs` : `${count} × ${unitEn(source)}`;

export function piecesLine(count: number, source: UnitSource & { piecesPerUnit?: number }): string | undefined {
  if (polish()) return piecesLinePl(count, source);
  const pieces = piecesPerUnit(source);
  return pieces && pieces > 1 ? `${count} × ${unitEn(source)} = ${(count * pieces).toLocaleString(localeOf("en"))} pcs` : undefined;
}

type Named = { name: string; namePl?: string };
export const productName = ({ name, namePl }: Named) => (polish() ? namePl || name : name);
/** The name in the other language, when there is one. */
export const otherName = ({ name, namePl }: Named) => (namePl && namePl !== name ? (polish() ? name : namePl) : undefined);
