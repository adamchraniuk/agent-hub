const NUMBER_EDGE_BEFORE = "(?<![\\p{L}\\d.,-])";
const NUMBER_EDGE_AFTER = "(?![\\d-])(?![.,]\\d)";

export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The number as it is written in Polish or English: "1200", "1 200", "1,200", "18,90", "18.9". */
export function numberPattern(value: number): string {
  const [whole = "0", fraction = ""] = String(Math.abs(value)).split(".");
  const groups: string[] = [];
  for (let end = whole.length; end > 0; end -= 3) groups.unshift(whole.slice(Math.max(0, end - 3), end));
  const integer = groups.length > 1 ? `(?:${whole}|${groups.join("[,. \\u00a0\\u202f]")})` : whole;
  const decimals = fraction ? `[.,]${fraction}0*` : "(?:[.,]0+)?";
  return `${NUMBER_EDGE_BEFORE}${value < 0 ? "-" : ""}${integer}${decimals}${NUMBER_EDGE_AFTER}`;
}

// An answer that says "brak" or "out of stock" has stated a quantity of zero.
const ZERO_PHRASES =
  /(?:out of stock|none|no stock|not in stock|not available|unavailable|sold out|brak\p{L}*|nie ma\p{L}*|niedostępn\p{L}*|zero)/iu;

export function containsNumber(text: string, value: number): boolean {
  if (new RegExp(numberPattern(value), "u").test(text)) return true;
  return value === 0 && ZERO_PHRASES.test(text);
}

const MONTHS: Record<string, number> = {
  january: 1, jan: 1, stycznia: 1, styczen: 1,
  february: 2, feb: 2, lutego: 2, luty: 2,
  march: 3, mar: 3, marca: 3, marzec: 3,
  april: 4, apr: 4, kwietnia: 4, kwiecien: 4,
  may: 5, maja: 5, maj: 5,
  june: 6, jun: 6, czerwca: 6, czerwiec: 6,
  july: 7, jul: 7, lipca: 7, lipiec: 7,
  august: 8, aug: 8, sierpnia: 8, sierpien: 8,
  september: 9, sep: 9, sept: 9, wrzesnia: 9, wrzesien: 9,
  october: 10, oct: 10, pazdziernika: 10, pazdziernik: 10,
  november: 11, nov: 11, listopada: 11, listopad: 11,
  december: 12, dec: 12, grudnia: 12, grudzien: 12,
};
const MONTH_WORD = `(${Object.keys(MONTHS).join("|")})`;

function monthDay(month: number, day: number): string | undefined {
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  return `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Every calendar date written in the text, as `MM-DD`; the year is ignored because answers often leave it out. */
export function extractDates(text: string): Set<string> {
  const found = new Set<string>();
  const add = (month: number, day: number) => {
    const key = monthDay(month, day);
    if (key) found.add(key);
  };
  const folded = fold(text);
  for (const match of folded.matchAll(/(?<!\d)\d{4}-(\d{2})-(\d{2})(?!\d)/g)) add(Number(match[1]), Number(match[2]));
  // "22.12.2026", "22.12", "22/12": day first, as Poles and the British write it.
  for (const match of folded.matchAll(/(?<![\d.,])(\d{1,2})[./](\d{1,2})(?:[./](?:\d{4}|\d{2}))?(?!\d)(?![.,]\d)/g)) {
    add(Number(match[2]), Number(match[1]));
  }
  const dayFirst = new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?\\.?\\s+(?:of\\s+)?${MONTH_WORD}(?!\\p{L})`, "gu");
  for (const match of folded.matchAll(dayFirst)) {
    const month = MONTHS[match[2] ?? ""];
    if (month) add(month, Number(match[1]));
  }
  const monthFirst = new RegExp(`(?<!\\p{L})${MONTH_WORD}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d\\p{L}])`, "gu");
  for (const match of folded.matchAll(monthFirst)) {
    // "may" in English prose is nearly always the verb.
    if (match[1] === "may") continue;
    const month = MONTHS[match[1] ?? ""];
    if (month) add(month, Number(match[2]));
  }
  return found;
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000);
}

export function mentionsDate(text: string, iso: string, today: string): boolean {
  if (extractDates(text).has(iso.slice(5, 10))) return true;
  const ahead = daysBetween(today, iso.slice(0, 10));
  const folded = fold(text);
  if (ahead === 0) return /(?<!\p{L})(?:today|dzisiaj|dzis|od reki)(?!\p{L})/u.test(folded);
  if (ahead === 1) return /(?<!\p{L})(?:tomorrow|jutro)(?!\p{L})/u.test(folded);
  return false;
}

function wordsOf(text: string): string[] {
  return fold(text).match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** The first run of `length` consecutive words that the text shares with the source, ignoring case, accents and punctuation. */
export function sharedWordRun(text: string, source: string, length: number): string | undefined {
  const sourceWords = wordsOf(source);
  const runs = new Set<string>();
  for (let start = 0; start + length <= sourceWords.length; start += 1) {
    runs.add(sourceWords.slice(start, start + length).join(" "));
  }
  const words = wordsOf(text);
  for (let start = 0; start + length <= words.length; start += 1) {
    const run = words.slice(start, start + length).join(" ");
    if (runs.has(run)) return run;
  }
  return undefined;
}

const POLISH_WORDS = new Set(
  "jest nie sie czy dla mamy mozemy moge prosze dziekuje sztuk szt ryz ryzy netto zl dostepne dostepny brak jak juz tak ale oraz ktory ktora jaki jaka panu pani pan tego tym sa bedzie zamowienie zamowic dostawa ilosc potrzebuje jestem moze trzeba tylko teraz dzien dobry niestety".split(" "),
);
const ENGLISH_WORDS = new Set(
  "the is are we you your can have has of and to for please thank thanks available stock order would will this that with there not which what how many units in".split(" "),
);

/** "pl", "en" or undefined when the text gives too little to tell. */
export function detectLanguage(text: string): "pl" | "en" | undefined {
  const diacritics = (text.match(/[ąćęłńóśźż]/giu) ?? []).length;
  let polish = diacritics;
  let english = 0;
  for (const word of wordsOf(text)) {
    if (POLISH_WORDS.has(word)) polish += 1;
    if (ENGLISH_WORDS.has(word)) english += 1;
  }
  if (polish === 0 && english === 0) return undefined;
  if (polish === english) return undefined;
  return polish > english ? "pl" : "en";
}

// Customers write short messages, often without Polish letters, and "to", "on", "we", "are", "do", "my" and "it"
// are words (or spellings) in both languages.
const ONLY_ENGLISH = new Set(
  "the is you your can have has of and for please thank thanks available order would will this that with there not which what how many need want hello hi price much our does deliver delivery looking yes they them an be box boxes packs reams pens send add cancel invoice receipt address company i'm don't should could when where who why which also about tomorrow today instead show last recent previous orders find give get me were did change confirm more any some buy tell help paper".split(" "),
);

const ONLY_POLISH = new Set([
  ...POLISH_WORDS,
  ..."poprosze poprosimy prosimy chce chcemy chcialbym chcialabym chcielibysmy jeszcze dla przy macie maja mam nasz nasza nasze naszej adres firmy firme dostawe dostawy faktura fakture paragon ile kiedy gdzie ktore sie zamawiam potrzebujemy dzieki witam czesc wyslac dodac dopisac dorzucic zamiast takze rowniez dobrze oczywiscie zgadza ostatnio samo sztuki pudelko pudelka opakowanie opakowania".split(" "),
]);

/** The language a customer writes in; undefined when the text does not show it. A Polish name or address does not count. */
export function customerLanguage(text: string): "pl" | "en" | undefined {
  const words = wordsOf(text.replace(/\S+@\S+/g, " "));
  const english = words.filter((word) => ONLY_ENGLISH.has(word)).length;
  const polish = words.filter((word) => ONLY_POLISH.has(word)).length;
  if (english >= 2 && english > polish) return "en";
  return polish > 0 && polish >= english ? "pl" : undefined;
}

export function clip(text: string, limit = 200): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}
