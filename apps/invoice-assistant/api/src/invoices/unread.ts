import { say } from "language";
import type { InvoiceSummary, Unsure } from "../../../shared/types.ts";
import { numberName, unsureName } from "../../../shared/words.ts";

type Named = (text: string) => string;
const asItIs: Named = (text) => text;

/** A value named in `unsure` holds a zero, an empty text or the day of import, so nobody may see it as one from the document. */
export const isUnread = ({ unsure }: Pick<InvoiceSummary, "unsure">, ...names: Unsure[]) => names.some((name) => unsure.includes(name));
export const notRead = (name: Unsure) => `${unsureName(say)[name]}: ${say("nie odczytano", "not read")}`;
/** The side of the Invoice that is the partner, and not the Company. */
export const sideOf = ({ direction }: Pick<InvoiceSummary, "direction">) => (direction === "sales" ? "buyer" : "seller");

/** YYYY-MM, or nothing when the date was not read: such an Invoice holds the day of its import, which says nothing about its month. */
export const monthOf = (one: Pick<InvoiceSummary, "unsure" | "issuedOn">) => (isUnread(one, "issuedOn") ? "" : one.issuedOn.slice(0, 7));
export const numberOf = (one: InvoiceSummary, name = asItIs) => (isUnread(one, "number") ? notRead("number") : name(numberName(say, one)));
export function partnerOf(one: InvoiceSummary, name = asItIs): string {
  if (!isUnread(one, sideOf(one))) return name(one.partner);
  const words = notRead(sideOf(one));
  return words[0]!.toUpperCase() + words.slice(1);
}
export const dayOf = (one: InvoiceSummary, day: Named) => (isUnread(one, "issuedOn") ? notRead("issuedOn") : day(one.issuedOn));
/** Without its currency an amount says nothing. */
export const isAmountUnread = (one: InvoiceSummary, part: "net" | "vat" | "gross") => isUnread(one, part, "currency");
/** Before a person has compared the values with the document, a difference may be a mistake of the model and not of the issuer. */
export const mayBeMisread = ({ byModel, corrected }: Pick<InvoiceSummary, "byModel" | "corrected">) => byModel && !corrected;
export const waitsFor = ({ unsure }: InvoiceSummary) => unsure.length > 0 && `${say("czeka na uzupełnienie przez człowieka", "waits for a person to fill in")}: ${unsure.map((name) => unsureName(say)[name]).join(", ")}`;

/** Also when it is not known whether the Invoice belongs here, because that very value was not read. */
export const mayMatch = (one: Pick<InvoiceSummary, "unsure">, name: Unsure, matches: boolean) => matches || isUnread(one, name);
export const mayBeFrom = (one: InvoiceSummary, partner: string | null) => mayMatch(one, sideOf(one), !partner || one.partner === partner);
