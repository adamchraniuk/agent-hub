import type { CheckWarning, Language } from "../../../shared/types.ts";
import type { Glossary } from "./prompt.ts";

const URL_PATTERN =
  /(?:https?:\/\/|www\.)[^\s<>"'`„”“«»‘’]+|(?<![@\p{L}\p{N}._-])(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>"'`„”“«»‘’]+/giu;
const EMAIL_PATTERN = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;

function urls(text: string): string[] {
  return [...text.matchAll(URL_PATTERN)].map((match) => match[0].replace(/[.,;:!?)\]]+$/, ""));
}

function emails(text: string): string[] {
  return [...text.matchAll(EMAIL_PATTERN)].map((match) => match[0].replace(/\.+$/, ""));
}

const TWELVE_HOUR_TIME = /\b(\d{1,2})(?::(\d{2}))?\s?([ap])\.?m\.?(?![\p{L}])/giu;
const TWELVE_HOUR_RANGE =
  /\b(\d{1,2})((?::\d{2})?\s*(?:-|–|—|to|and|until|till|do|i)\s*)(\d{1,2})((?::\d{2})?\s?)([ap])(?=\.?m\b)/giu;

/** "2 to 5 PM" → "2 PM to 5 PM"; in "11 to 2 PM" the range crosses noon, so its start is AM. */
function halfForBothEnds(text: string): string {
  return text.replace(TWELVE_HOUR_RANGE, (whole, from: string, middle: string, to: string, minutes: string, half: string) => {
    if (Number(from) > 12 || Number(to) > 12) return whole;
    const crossesNoon = Number(from) % 12 > Number(to) % 12;
    const isPm = half.toLowerCase() === "p";
    const [, fromMinutes, separator] = middle.match(/^((?::\d{2})?)(.*)$/s)!;
    return `${from}${fromMinutes} ${isPm !== crossesNoon ? "p" : "a"}m${separator}${to}${minutes}${half}`;
  });
}

// Polish writes time on the 24-hour clock, so "5 PM" → "17:00" is a correct translation, not a changed number.
function to24Hour(text: string): string {
  return halfForBothEnds(text).replace(TWELVE_HOUR_TIME, (whole, hour: string, minutes: string | undefined, half: string) => {
    const value = Number(hour);
    if (value < 1 || value > 12) return whole;
    const converted = (value % 12) + (half.toLowerCase() === "p" ? 12 : 0);
    return minutes ? `${converted}:${minutes}` : `${converted}`;
  });
}

/**
 * Digit runs, comparable across both notations: `09:00`, `9:00` and `9` agree, and so do `10 000` and `10,000`.
 * Zeros stay after a decimal separator (`1,05` is not `1,5`) and in a group of thousands.
 */
function digitRuns(text: string): string[] {
  const plain = to24Hour(text.replace(URL_PATTERN, " ").replace(EMAIL_PATTERN, " ")).replace(
    /(?<![\d.,:])(\d{1,2})[:.]00(?![\d:]|[.,]\d)/g,
    "$1",
  );
  return [...plain.matchAll(/\d+/g)].map((match) => {
    const [run] = match;
    // Only the nearest number matters, and looking through the whole text for each one takes long.
    const before = plain.slice(Math.max(0, match.index - 64), match.index);
    const after = plain.slice(match.index + run.length);
    const isThousands = run.length === 3 && /\d[.,\s]$/.test(before);
    const isDecimal = /[.,]$/.test(before) && /(?<![\d.,])\d+[.,]$/.test(before) && !/^[.,]\d/.test(after);
    return isThousands || isDecimal ? run : run.replace(/^0+(?=\d)/, "");
  });
}

function counts(values: string[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const value of values) result.set(value, (result.get(value) ?? 0) + 1);
  return result;
}

function missing(source: string[], translation: string[]): string[] {
  const available = counts(translation);
  const result: string[] = [];
  for (const [value, needed] of counts(source)) {
    if ((available.get(value) ?? 0) < needed) result.push(value);
  }
  return result;
}

function termMatches(text: string, term: string, ignoreCase: boolean): string[] {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.match(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, ignoreCase ? "giu" : "gu")) ?? [];
}

function containsTerm(text: string, term: string, ignoreCase: boolean): boolean {
  return termMatches(text, term, ignoreCase).length > 0;
}

const valuesIn = (text: string) => ({ number: digitRuns(text), url: urls(text), email: emails(text) });

function missingValues(source: ReturnType<typeof valuesIn>, result: string): CheckWarning[] {
  const kept = valuesIn(result);
  return (["number", "url", "email"] as const).flatMap((kind) => missing(source[kind], kept[kind]).map((value) => ({ kind, value })));
}

/** Stricter than a translation: a name to keep must appear as many times as in the source. One source is checked against many corrections. */
export function correctionCheck(source: string, glossary: Glossary): (corrected: string) => CheckWarning[] {
  const occurrences = (text: string) => glossary.keep.flatMap((term) => termMatches(text, term, false).map(() => term));
  const [values, terms] = [valuesIn(source), occurrences(source)];
  return (corrected) => [
    ...missingValues(values, corrected),
    ...missing(terms, occurrences(corrected)).map((value) => ({ kind: "term" as const, value })),
  ];
}

export const checkCorrected = (source: string, corrected: string, glossary: Glossary): CheckWarning[] => correctionCheck(source, glossary)(corrected);

/** `missing` is what the new version lost, and `added` what the text never said. */
export function checkRewrite(source: string, result: string, glossary: Glossary): { missing: CheckWarning[]; added: CheckWarning[] } {
  const names = (text: string, other: string): CheckWarning[] =>
    glossary.keep.filter((term) => containsTerm(text, term, false) && !containsTerm(other, term, false)).map((value) => ({ kind: "term", value }));
  return {
    missing: [...missingValues(valuesIn(source), result), ...names(source, result)],
    added: [...missingValues(valuesIn(result), source), ...names(result, source)],
  };
}

export function checkTranslation(
  source: string,
  translation: string,
  targetLanguage: Language,
  glossary: Glossary,
): CheckWarning[] {
  const warnings = missingValues(valuesIn(source), translation);
  for (const term of glossary.keep) {
    if (containsTerm(source, term, false) && !containsTerm(translation, term, false)) {
      warnings.push({ kind: "term", value: term });
    }
  }
  // Polish inflects ("baza wiedzy" → "bazie wiedzy"), so a fixed term is checked only on the English side.
  if (targetLanguage === "en") {
    for (const pair of glossary.translate) {
      if (containsTerm(source, pair.pl, true) && !containsTerm(translation, pair.en, true)) {
        warnings.push({ kind: "term", value: pair.en });
      }
    }
  }
  return warnings;
}
