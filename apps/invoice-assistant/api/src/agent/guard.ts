import type { Sheet } from "./sheet.ts";

const MONTHS = [
  "stycz\\p{L}*|january|jan", "lut(?:y|ego|ym)?|february|feb", "mar(?:zec|c\\p{L}*)?|march", "kwi(?:e\\p{L}*)?|april|apr", "maj(?:a|u|em)?|may", "czerw\\p{L}*|cze|june|jun",
  "lip(?:iec|c\\p{L}*)?|july|jul", "sierp\\p{L}*|sie|august|aug", "wrze\\p{L}*|wrz|september|sept?", "paź\\p{L}*|october|oct", "listopad\\p{L}*|lis|november|nov", "grud\\p{L}*|gru|december|dec",
];
export const MONTH = `(?<month>${MONTHS.join("|")})(?![\\p{L}\\p{N}])`;
export const monthNumber = (word: string) => MONTHS.findIndex((forms) => new RegExp(`^(?:${forms})$`, "iu").test(word)) + 1;

const FEW = "dwa|dwie|dwaj|dwóch|dwu|dwom|dwoma|dwiema|dwoje|two;trzy|trzej|trzech|trzem|trzema|troje|three;cztery|czterej|czterech|czterem|czterema|czworo|four;pięć|pięciu|five;sześć|sześciu|six;siedem|siedmiu|seven;osiem|ośmiu|eight;dziewięć|dziewięciu|nine;dziesięć|dziesięciu;jedenaście|jedenastu|eleven;dwanaście|dwunastu|twelve;trzynaście|trzynastu|thirteen;czternaście|czternastu|fourteen;piętnaście|piętnastu|fifteen;szesnaście|szesnastu|sixteen;siedemnaście|siedemnastu|seventeen;osiemnaście|osiemnastu|eighteen;dziewiętnaście|dziewiętnastu|nineteen;dwadzieścia|dwudziestu|twenty".split(";");
const SPELLED = new Map([["zero", 0] as const, ...FEW.flatMap((forms, at) => forms.split("|").map((form) => [form, at + 2] as const))]);
/** The facts never have such numbers, so nobody but the model could have made them. */
const NEVER = /^(?:trzydzie\p{L}+|trzydziest\p{L}+|czterdzie\p{L}+|(?:pięć|sześć|siedem|osiem|dziewięć)dziesi\p{L}+|(?:pięć|sześć|siedem|osiem|dziewięć)set|sto|stu|dwieście|dwustu|trzysta|trzystu|czterysta|czterystu|tysi[ąę]c\p{L}*|tys|milion\p{L}*|mln|miliard\p{L}*|mld|połow\p{L}*|półtor\p{L}*|procent\p{L}*|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?|thousands?|millions?|billions?|half|percent)$/iu;

export const isNumberWord = (word: string) => SPELLED.has(word.toLowerCase()) || NEVER.test(word);

/** "Jeden z nich" and "one of them" count nothing, so one is a count only beside what is counted. */
const ONE = /(?<!\p{L})(?:jeden|jedn\p{L}+) (?:\p{L}+ )?(?:faktur|pozycj|uwag|duplikat|dokument)\p{L}*|\b(?:one|a single) (?:\p{L}+ )?(?:invoice|finding|item|duplicate|document)\b/iu;

const plain = (text: string) => text.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[*_`]/g, "").replace(/[\u2212\u2011]/g, "-");
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "1 234,56", "1,234.56" and "1234" in hundredths, or null for something that is not a plain number. */
function hundredths(text: string): number | null {
  const [, sign, whole, part] = /^([-+]?)(\d+|\d{1,3}(?:[ ,.]\d{3})+)(?:[.,](\d{1,2}))?$/.exec(text) ?? [];
  if (whole === undefined) return null;
  return (sign === "-" ? -1 : 1) * (Number(whole.replace(/\D/g, "")) * 100 + Number((part ?? "0").padEnd(2, "0")));
}

const CURRENCY: [string, RegExp][] = [["PLN", /^(?:zł|zl|pln|złot\p{L}*)$/iu], ["EUR", /^(?:€|eur|euro)$/iu], ["USD", /^(?:\$|usd|dolar\p{L}*|dollars?)$/iu]];
const currencyOf = (word: string | undefined) => CURRENCY.find(([, forms]) => word && forms.test(word))?.[0];

/** Where a number of digits only, such as 100, can be nothing but the number of an Invoice. "Faktur 100" counts them. */
const CALLED = `(?<!\\p{L})(?:(?:faktur(?:a|y|ze|ę|ą|ach|om|ami)|invoices?)(?: (?:nr|numer|no\\.|number):?)?|nr:?|numer\\p{L}*:?|no\\.|number:?) ?["„“”(]?`;
const CALLED_END = `(?![\\p{L}\\p{N}]|[/-][\\p{L}\\p{N}]|[.,]\\d| \\d{3}(?!\\d)| ?(?:%|€|\\$|(?:zł|zl|pln|eur|usd|gr|grosz|proc|złot|faktur|invoice|sztuk|szt)))`;

/** The first number of the text that is not in the facts, with what it says it is: an amount has to be an amount there, a date a date, and a count a count. */
export function strangeNumber(text: string, sheet: Sheet): string | null {
  let rest = plain(text);
  if (/[^\P{N}0-9]/u.test(rest)) return /[^\P{N}0-9]/u.exec(rest)![0];
  // Known names go first, the longest before those that are a part of them.
  const names = [...sheet.names].map((name) => ({ name: plain(name), bare: /^[\d\s.,]+$/.test(name) && !sheet.taxIds.has(name) })).filter(({ name }) => /\d/.test(name)).sort((a, b) => b.name.length - a.name.length);
  const bare = names.flatMap((one) => (one.bare ? [escaped(one.name)] : [])).join("|");
  if (bare) rest = rest.replace(new RegExp(`${CALLED}(?:${bare})${CALLED_END}(?:(?:,| i| oraz| and) (?:${bare})${CALLED_END})*`, "giu"), " ; ");
  for (const { name } of names.filter((one) => !one.bare)) {
    rest = rest.replace(new RegExp(`(?<![\\p{L}\\p{N}]|[\\p{L}\\p{N}][/-])${escaped(name)}(?![\\p{L}\\p{N}]|[/-][\\p{L}\\p{N}])`, "giu"), " ; ");
  }

  const days = [...sheet.days];
  const months = new Set([...sheet.months, ...days.map((day) => day.slice(0, 7))]);
  let strange: string | null = null;
  const take = (pattern: RegExp, known: (parts: Record<string, string>) => boolean) => {
    rest = rest.replace(pattern, (...found) => {
      if (!known(found.at(-1) as Record<string, string>)) strange ??= found[0] as string;
      return " ; ";
    });
  };
  const two = (value: string | number) => String(value).padStart(2, "0");
  const isDay = ({ year, month, day }: Record<string, string>) => days.some((one) => one.endsWith(`-${two(monthNumber(month!) || month!)}-${two(day!)}`) && (!year || one.startsWith(year)));
  const isMonth = ({ year, month }: Record<string, string>) => months.has(`${year}-${two(monthNumber(month!) || month!)}`);
  const edge = "(?<![\\p{L}\\p{N}/.,-])";
  take(new RegExp(`${edge}(?<year>\\d{4})-(?<month>\\d{2})-(?<day>\\d{2})(?![\\p{L}\\p{N}/-])`, "gu"), isDay);
  take(new RegExp(`${edge}(?<day>\\d{1,2})[./](?<month>\\d{1,2})[./](?<year>\\d{4})(?![\\p{L}\\p{N}/-])`, "gu"), isDay);
  take(new RegExp(`${edge}(?<day>\\d{1,2})(?:st|nd|rd|th|\\.)?(?: of)? ${MONTH}\\.?(?:,? (?<year>\\d{4})(?!\\d))?`, "giu"), isDay);
  take(new RegExp(`(?<![\\p{L}\\p{N}])${MONTH}\\.? (?<day>\\d{1,2})(?:st|nd|rd|th)?(?![\\d.,/-]*\\d)(?!\\s*(?:zł|pln))(?:,? (?<year>\\d{4})(?!\\d))?`, "giu"), isDay);
  take(new RegExp(`(?<![\\p{L}\\p{N}])${MONTH}\\.?,? (?<year>\\d{4})(?!\\d)`, "giu"), isMonth);
  take(new RegExp(`${edge}(?<year>\\d{4})-(?<month>\\d{2})(?![\\p{L}\\p{N}/-])`, "gu"), isMonth);
  take(new RegExp(`${edge}(?<month>\\d{1,2})[./](?<year>\\d{4})(?![\\p{L}\\p{N}/-])`, "gu"), isMonth);
  take(/(?<![\p{L}\p{N}/.,-])(?<year>20\d{2})(?= ?(?:r\.|rok\p{L}*))|(?<=\b(?:in|of|year|rok|roku) )(?<other>20\d{2})(?![\p{L}\p{N}/.,-]*\d)/giu, ({ year, other }) => [...months].some((month) => month.startsWith((year ?? other)!)));
  if (strange) return strange;

  const one = ONE.exec(rest)?.[0];
  if (one && !sheet.counts.has(1)) return one;

  const amounts = [...sheet.amounts].map((one) => one.split(" ") as [string, string]);
  rest = rest.replace(/(?<![\d.,])(\d{1,3})((?: \d{3})+)(?!\d)/g, (_, first: string, more: string) => first + more.replaceAll(" ", ""));
  rest = rest.replace(/(?<=\d)(?=zł|zl|pln|€|eur|\$|usd|%)|(?<=zł|pln|€|\$)(?=\d)/giu, " ");
  const words = rest.split(/\s+/).map((word) => word.replace(/^[^\p{L}\p{N}€$%+-]+|[^\p{L}\p{N}€$%]+$/gu, "")).filter(Boolean);
  for (const [at, word] of words.entries()) {
    const lower = word.toLowerCase();
    for (const part of lower.split(/[^\p{L}]+/u)) {
      const spelled = sheet.language === "en" && part === "ten" ? 10 : SPELLED.get(part);
      if (spelled !== undefined ? !sheet.counts.has(spelled) : NEVER.test(part)) return word;
    }
    if (!/\d/.test(word)) continue;
    const value = hundredths(word);
    const next = words[at + 1];
    if (value === null || (next && /^(?:%|proc|gr|grosz\p{L}*)$/iu.test(next))) return next && value !== null ? `${word} ${next}` : word;
    const currency = currencyOf(next) ?? currencyOf(words[at - 1]);
    const isAmount = amounts.some(([of, amount]) => Number(amount) === value && (!currency || of === currency));
    const isCount = !currency && /^\d+$/.test(word) && sheet.counts.has(value / 100);
    if (!isAmount && !isCount) return word;
  }
  return null;
}

const DONE = [
  /(?<!\p{L})(?:zatwierdzi|odrzuci|cofn[ąę]|wysła|usun[ąę]|skasowa|poprawi|skorygowa|zaksięgowa|opłaci|zapłaci|zamkn[ąę]|zaimportowa|oznaczy)ł[ae]m/iu,
  /\bI(?:'ve| have)? (?:have )?(?:approved|rejected|undone|taken back|took back|sent|deleted|removed|corrected|booked|paid|closed|imported|marked)\b/i,
];
/** What became of an Invoice may be said only when the facts say it. */
const OUTCOMES = [/zatwierdzon|\bapproved\b/i, /odrzucon|\brejected\b/i, /(?<!\p{L})(?:zapłacon|opłacon)|\bpaid\b/iu, /(?<!\p{L})poprawion|skorygowan|\bcorrected\b/iu, /(?<!\p{L})(?:wysłan|usunięt|skasowan|zaksięgowan)|\b(?:was|were|been|is|are) (?:sent|deleted|booked)\b/iu];
const ADVICE = /odlicz\p{L}*|koszt\p{L}* uzyskania|(?<!\p{L})(?:możesz|można|należy|powinn\p{L}+) (?:\p{L}+ ){0,3}(?:rozliczyć|zaliczyć|ująć|amortyzować)|\bdeduct\p{L}*|tax[- ]deductible|\bwrite[- ]off\b/iu;
const ADDRESS = /https?:|www\.|\S@\S/i;

export const strangeAddress = (text: string): string | null => ADDRESS.exec(text)?.[0] ?? null;

const LETTER_CLAIMS = [
  /(?<!\p{L})(?:zatwierdzi|odrzuci|cofn[ąę]|wysła|usun[ąę]|skasowa|poprawi|skorygowa|zaksięgowa|opłaci|zapłaci|zamkn[ąę]|zaimportowa|oznaczy)(?:liśmy|łyśmy)/iu,
  /\bwe(?:'ve| have)? (?:have )?(?:already )?(?:approved|rejected|undone|taken back|took back|sent|deleted|removed|corrected|booked|paid|closed|imported|marked)\b/i,
  /(?<!\p{L})(?:załącz(?:am|amy|niku|eniu|ona|one|ony)|dołącz(?:am|amy|ona|one|ony))(?!\p{L})|\b(?:is|are|have|we|I|find|please find) attach(?:ed|ing)?\b/iu,
  /(?<!\p{L})(?:odset\p{L}+|kar(?:a|y|ę|ą|ami)|sankcj\p{L}+|urz(?:ąd|ęd)\p{L}* skarbow\p{L}+)(?!\p{L})|\b(?:penalt(?:y|ies)|interest|fines?|tax office)\b/iu,
  /(?<!\p{L})(?:w ciągu|najpóźniej|do (?:jutra|końca|poniedziałku|wtorku|środy|czwartku|piątku|soboty|niedzieli|\p{L}+ tygodnia))(?!\p{L})|\b(?:within|by (?:tomorrow|the end|next|monday|tuesday|wednesday|thursday|friday))\b/iu,
  /[[\]{}<>]/,
];
/** What a sentence only asks for, or asks about, it does not claim. */
const ASKS = /\?|(?<!\p{L})(?:czy|jeśli|jeżeli|prosi\p{L}*|proszę|potrzeb\p{L}+)(?!\p{L})|\b(?:whether|if|please|need|could you)\b/iu;

/** Why a letter of the model must not be used. On top of a wrong number: a claim, a deadline, a threat or an attachment that nobody gave it, and a place to fill in. */
export function strangeLetter(text: string, sheet: Sheet): string | null {
  const strange = strangeNumber(text, sheet) ?? [...DONE, ...LETTER_CLAIMS, ADVICE, ADDRESS].map((pattern) => pattern.exec(text)?.[0]).find(Boolean);
  if (strange) return strange;
  // Names have full stops of their own.
  const words = [...sheet.names].sort((a, b) => b.length - a.length).reduce((rest, name) => (name ? rest.replaceAll(name, "X") : rest), text);
  return words.split(/(?<=[.!?])\s+/).filter((sentence) => !ASKS.test(sentence)).flatMap((sentence) => OUTCOMES.flatMap((said) => said.exec(sentence)?.[0] ?? []))[0] ?? null;
}

/** Why the words of the model must not be shown: they claim a deed, an outcome that the facts do not have, or give advice. */
export function strangeClaim(text: string, facts: string): string | null {
  const found = [...DONE, ADVICE, ADDRESS].map((pattern) => pattern.exec(text)?.[0]).find(Boolean);
  return found ?? OUTCOMES.flatMap((said) => (said.test(facts) ? [] : (said.exec(text)?.[0] ?? [])))[0] ?? null;
}
