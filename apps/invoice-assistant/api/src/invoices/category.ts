import { type Category, type Direction, type Line } from "../../../shared/types.ts";

/** The first list with a word of the line decides, so what is told more exactly stands higher: a phone subscription is not a program. */
const WORDS: [Category, RegExp][] = [
  ["rent", /najem|najmu|czynsz|dzierżaw|\brent\b/i],
  ["energy", /energi|\bprąd|\bgaz(?:u|owe)?\b|ciepł|\bwod[ay]\b/i],
  ["telecom", /internet|telefon|abonament komórk/i],
  ["fuel", /olej napędowy|benzyn|\bdiesel|paliw|\blpg\b/i],
  ["software", /program|licencj|oprogramowan|hosting|domen[ay]|\bchmur/i],
  ["waste", /odpad|sprzątan|śmieci|czystości/i],
  ["services", /przegląd|napraw|serwis|usług|\bdruk\b|projekt|szkoleni|kurs|transport|kalibracj/i],
  ["equipment", /regał|monitor|komputer|drukark|\bmebl|biurk|maszyn|urządzeni/i],
  ["materials", /papier|mąk|opakowa|pudełk|torb|karton|masło|twaróg|drożdż|chleb|toner|segregator|poczęstun/i],
];

/** What a cost was for: decided by its largest line, so that one Invoice is in one category and the categories add up to the costs. */
export function categoryOf(direction: Direction, lines: Pick<Line, "name" | "net">[]): Category | null {
  if (direction === "sales") return null;
  const largest = lines.reduce<(typeof lines)[number] | undefined>((most, line) => (most && most.net >= line.net ? most : line), undefined);
  return WORDS.find(([, words]) => largest && words.test(largest.name))?.[0] ?? "other";
}
