import { warsawDay, warsawMinute } from "../../shared/day.ts";

const STALE_COUNT_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

const plnFormat = new Intl.NumberFormat("en", {
  style: "currency",
  currency: "PLN",
  currencyDisplay: "code",
});

export function pln(amount: number): string {
  return plnFormat.format(amount);
}

export function day(iso: string): string {
  const at = Date.parse(iso);
  return iso.length > 10 && Number.isFinite(at) ? warsawDay(new Date(at)) : iso.slice(0, 10);
}

export function minute(iso: string): string {
  const at = Date.parse(iso);
  return Number.isFinite(at) ? warsawMinute(new Date(at)) : iso;
}

export function isStaleCount(iso: string): boolean {
  const countedAt = Date.parse(iso);
  return Number.isFinite(countedAt) && Date.now() - countedAt > STALE_COUNT_DAYS * DAY_MS;
}

export function percent(value: number | null | undefined): string {
  return value == null ? "n/a" : `${Math.round(value * 100)}%`;
}

const zlFormat = new Intl.NumberFormat("pl-PL", {
  style: "currency",
  currency: "PLN",
  useGrouping: "always",
});

export function zl(amount: number): string {
  return zlFormat.format(amount);
}

export function datePl(iso: string): string {
  const [year, month, dayOfMonth] = day(iso).split("-");
  return year && month && dayOfMonth ? `${dayOfMonth}.${month}.${year}` : iso;
}

const dateTimePlFormat = new Intl.DateTimeFormat("pl-PL", {
  timeZone: "Europe/Warsaw",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** "17.12.2026, 11:22" in Polish time, whatever the viewer's time zone. */
export function dateTimePl(iso: string): string {
  const at = Date.parse(iso);
  return Number.isFinite(at) ? dateTimePlFormat.format(at) : datePl(iso);
}

export function plural(count: number, one: string, few: string, many: string): string {
  if (count === 1) return one;
  const lastTwo = count % 100;
  const last = count % 10;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? few : many;
}

type Forms = [one: string, few: string, many: string];

const UNIT_NOUNS: Record<string, Forms> = {
  ream: ["ryza", "ryzy", "ryz"],
  piece: ["szt.", "szt.", "szt."],
  set: ["komplet", "komplety", "kompletów"],
  box: ["opakowanie", "opakowania", "opakowań"],
  pack: ["opakowanie", "opakowania", "opakowań"],
  pad: ["bloczek", "bloczki", "bloczków"],
  bundle: ["paczka", "paczki", "paczek"],
};

const POLISH_NOUNS: Forms[] = [
  ...Object.values(UNIT_NOUNS),
  ["sztuka", "sztuki", "sztuk"],
  ["karton", "kartony", "kartonów"],
  ["pudełko", "pudełka", "pudełek"],
  ["rolka", "rolki", "rolek"],
  ["zestaw", "zestawy", "zestawów"],
  ["para", "pary", "par"],
  ["blok", "bloki", "bloków"],
];

const CONTENT_WORDS: Record<string, string> = {
  pads: "bloczków",
  sheets: "ark.",
};

/** A product's unit: the catalogue's Polish label when it has one, the English unit otherwise. */
export type UnitSource = { unit?: string; unitPl?: string };

function translate(unit: string): { forms: Forms; label: string } | undefined {
  const match = /^(\w+)(?: of (.+))?$/.exec(unit.trim());
  const forms = match ? UNIT_NOUNS[match[1]!] : undefined;
  if (!match || !forms) return undefined;
  const contents = match[2];
  if (!contents) return { forms, label: forms[0] };
  const [amount, word] = contents.split(/ (?=[a-z]+$)/);
  const detail =
    match[1] === "ream"
      ? `${contents} ark.`
      : word
        ? `${amount} ${CONTENT_WORDS[word] ?? word}`
        : `${contents.replace(/ x /g, " × ")} szt.`;
  return { forms, label: `${forms[0]} (${detail})` };
}

/** "ryza (500 ark.)", "opakowanie (50 szt.)", "szt." */
export function unitLabelPl(source: UnitSource): string {
  if (source.unitPl) return source.unitPl;
  return source.unit ? (translate(source.unit)?.label ?? source.unit) : "szt.";
}

/** "10 ryz", "1 opakowanie", "5 szt."; "3 × <label>" when the unit's noun cannot be inflected. */
export function quantityPl(count: number, source: UnitSource): string {
  if (source.unitPl) {
    const noun = source.unitPl.trim().split(/[\s(]/)[0]!.toLowerCase();
    const forms = POLISH_NOUNS.find((candidate) => candidate[0] === noun);
    return forms ? `${count} ${plural(count, ...forms)}` : `${count} × ${source.unitPl}`;
  }
  const translated = source.unit ? translate(source.unit) : undefined;
  if (translated) return `${count} ${plural(count, ...translated.forms)}`;
  return source.unit ? `${count} × ${source.unit}` : `${count} szt.`;
}

const countFormat = new Intl.NumberFormat("pl-PL", { useGrouping: "always", maximumFractionDigits: 0 });

/** Pieces in one unit: the catalogue's `piecesPerUnit`, or read from a label such as "pudełko (50 szt.)". */
export function piecesPerUnit(source: { piecesPerUnit?: number; unitPl?: string }): number | undefined {
  if (source.piecesPerUnit) return source.piecesPerUnit;
  const match = /\((\d+)(?:\s*[×x]\s*(\d+))?\s*szt\.\)/.exec(source.unitPl ?? "");
  if (!match) return undefined;
  return Number(match[1]) * (match[2] ? Number(match[2]) : 1);
}

/** "10 × pudełko (50 szt.) = 500 szt.", or undefined when one unit is not a pack of pieces. */
export function piecesLine(
  count: number,
  source: UnitSource & { piecesPerUnit?: number },
): string | undefined {
  const pieces = piecesPerUnit(source);
  if (!pieces || pieces <= 1) return undefined;
  return `${count} × ${unitLabelPl(source)} = ${countFormat.format(count * pieces)} szt.`;
}

/** VAT is charged on the net sum, as on an invoice; the rate is derived when the result does not state it. */
export function vat(net: number, gross: number, rate?: number): { amount: number; percent: string } {
  const effective = rate ?? (net > 0 ? gross / net - 1 : 0);
  return { amount: Math.round((gross - net) * 100) / 100, percent: `${Math.round(effective * 100)}%` };
}
