import { z } from "zod";

/** In any form of the word, and also when it says that there is none: then a difference is only not told. */
export const namesDiscount = (text: string) => /rabat|upust|opust|bonifikat|zniż[kc]|discount/i.test(text);

const MONTHS = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];
const DATE = String.raw`(?:(?<year>\d{4})[-./](?<month>\d{1,2})[-./](?<day>\d{1,2})|(?<day2>\d{1,2})[-./](?<month2>\d{1,2})[-./](?<year2>\d{4})|(?<day3>\d{1,2})\s(?<name>${MONTHS.join("|")})\s(?<year3>\d{4}))(?!\d)`;

/** As they stand on Polish invoices, and the plain English ones. */
const LABELS = {
  soldOn: String.raw`data\s(?:wystawienia\s?(?:i|oraz|/)\s?(?:data\s)?)?(?:(?:dokonania|wykonania|zakończenia|lub)\s)*(?:sprzedaży|dostawy|usługi)(?:\s?/\s?(?:sprzedaży|dostawy|(?:wykonania\s)?usługi))?|date\sof\s(?:sale|delivery|supply)|(?:sale|delivery|supply)\sdate`,
  dueOn: String.raw`termin\s(?:płatności|zapłaty)|(?:płatn[ea]|płatność)\sdo|payment\sdue|due\sdate`,
};
export type Dated = keyof typeof LABELS;

/** A name right before a word is a part of a longer one, such as "planowana data dostawy". */
const standing = (name: Dated) => new RegExp(String.raw`(?<!\p{L}\s?)(?:${LABELS[name]})[\s:|]*(?:(?:do|w)\s)?(?:dnia\s|dniu\s)?${DATE}`, "giu");
const STANDING = { soldOn: standing("soldOn"), dueOn: standing("dueOn") };

function isDate({ year, month, day, year2, month2, day2, year3, name, day3 }: Record<string, string | undefined>): boolean {
  const parts = [year ?? year2 ?? year3!, month ?? month2 ?? String(MONTHS.indexOf(name!.toLowerCase()) + 1), day ?? day2 ?? day3!];
  return z.iso.date().safeParse(parts.map((part) => part.padStart(2, "0")).join("-")).success;
}

/** Whether the date stands right beside its name in one line of the text. A day until which the price is lower is not when the payment is due. Anything less certain is no, because an Invoice with a value that was not read stops. */
export const hasDate = (text: string, name: Dated) =>
  text.split("\n").map((line) => line.replace(/\s+/g, " ")).some((line) => [...line.matchAll(STANDING[name])].some(({ groups }) => isDate(groups!)) && !(name === "dueOn" && /skont/i.test(line)));
