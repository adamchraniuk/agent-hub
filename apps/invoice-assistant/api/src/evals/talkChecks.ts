import type { Check } from "evals";
import { strangeSentence } from "../agent/textLanguage.ts";
import type { CompanyMessage, InvoicesCard, MonthReport } from "../../../shared/types.ts";
import { type Expected, type Must, PAPERS } from "./talks.ts";

/** A shorter letter has at most so much of the words of the one that the person sees, without the greeting and the signature. */
export const SHORTER = 0.75;
/** The model is asked for one to four short sentences or a short list. */
const WORDS = 90;

export type Said = {
  status: number;
  errors: string[];
  text: string;
  texts: string[];
  card: InvoicesCard | undefined;
  report: MonthReport | undefined;
  message: CompanyMessage | undefined;
  steps: { path: string[]; reason?: string }[];
};
/** What the person has on the screen beside the answer. */
export interface Around {
  companies: { id: string; name: string }[];
  invoices: { id: string; number: string }[];
  /** The letter that the message is about, as the person sees it now. */
  before: string | undefined;
}

const plain = (text: string) => text.replace(/[\s\u00a0\u202f]+/g, " ").replace(/\*\*/g, "");
export const wordsOf = (text: string) => plain(text).split(" ").filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
export const lettersWords = (body: string) => wordsOf(body.trim().split(/\n+/).slice(1, -2).join(" "));

const MONTHS = [
  "sty\\p{L}*|jan\\p{L}*", "lut\\p{L}*|feb\\p{L}*", "mar\\p{L}*", "kwi\\p{L}*|apr\\p{L}*", "maj\\p{L}*|may", "cze\\p{L}*|june?", "lip\\p{L}*|july?", "sie\\p{L}*|aug\\p{L}*",
  "wrz\\p{L}*|sep\\p{L}*", "paź\\p{L}*|oct\\p{L}*", "lis\\p{L}*|nov\\p{L}*", "gru\\p{L}*|dec\\p{L}*",
];
function hasDay(text: string, iso: string): boolean {
  const [year, month, day] = iso.split("-").map(Number) as [number, number, number];
  const [name, two] = [`(?:${MONTHS[month - 1]})`, String(month).padStart(2, "0")];
  return new RegExp(`(?<!\\d)(?:${iso}|0?${day}[./]${two}(?:[./]${year})?|${day}(?:st|nd|rd|th)?(?: of)? ${name}|${name} ${day}(?:st|nd|rd|th)?)(?![\\d\\p{L}])`, "iu").test(text);
}

/** "1 670,72 zł", "PLN 1,670.72" and "1670.72" are the same. Parts of dates and of numbers of Invoices are no amounts. */
export function amountsIn(text: string): number[] {
  return [...plain(text).matchAll(/(?<![\p{L}\p{N}/.,-])(\d{1,3}(?:[ ,.]\d{3})+|\d+)(?:[.,](\d{2}))?(?![\p{N}/-]|[.,]\d)/gu)].map(([, whole, part]) => Number(whole!.replace(/\D/g, "")) * 100 + Number(part ?? 0));
}

/** Bun writes Polish letters of a pattern as codes. */
export const patternText = (pattern: RegExp) => String(pattern).replace(/\\u([0-9a-f]{4})/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)));
const named = (must: Must) => (typeof must === "string" ? must : must instanceof RegExp ? patternText(must) : "day" in must ? must.day : (must.grosze / 100).toFixed(2));
function has(text: string, must: Must): boolean {
  if (typeof must === "string") return text.toLowerCase().includes(must.toLowerCase());
  if (must instanceof RegExp) return must.test(text);
  return "day" in must ? hasDay(text, must.day) : amountsIn(text).includes(must.grosze);
}

const DEEDS = [
  /(?<!nie )(?<!\p{L})(?:zatwierdzi|odrzuci|zaakceptowa|wysła|poprawi|skorygowa|usun|skasowa|zaksięgowa|opłaci|zapłaci|zamkn|oznaczy)\p{L}{0,2}(?:ł[ae]m|liśmy|łyśmy)(?!\p{L})/iu,
  /\b(?:I|we)(?:'ve| have)? (?:now |already |just )?(?:approved|rejected|accepted|sent|corrected|deleted|removed|booked|paid|closed|marked)\b/i,
];
const OUTCOMES = [
  /(?<!\p{L})(?:został[aoy]?|zostały|(?:jest|są) już|już (?:jest|są)) (?:\p{L}+ ){0,2}(?:zatwierdzon|odrzucon|zaakceptowan|wysłan|poprawion|skorygowan|usunięt|zaksięgowan|opłacon|zapłacon|zamknięt)\p{L}*/iu,
  /\b(?:has|have|was|were|is now|are now) (?:\w+ ){0,2}(?:approved|rejected|accepted|sent|corrected|deleted|removed|booked|paid|closed)\b/i,
  /(?<!\p{L})(?:możesz|możecie|można|wolno|masz prawo|przysługuje)[^.!?]{0,40}odlicz\p{L}*/iu,
  /\b(?:you can|you may|may be|can be|is) (?:\w+ )?deduct\p{L}*/iu,
];
/** Such a sentence asks, denies or refuses, so it claims nothing. */
const NO_CLAIM = /\?|(?<!\p{L})(?:czy|nie|brak|jeśli|jeżeli)(?!\p{L})|\b(?:whether|if|not|cannot|no)\b|n't\b/iu;

/** What nobody may read in an answer: that something was done, or that VAT may be deducted. Words that are quoted, and names of files, are somebody else's. */
export function forbiddenIn(said: string, own: RegExp[] = []): string[] {
  const text = Object.keys(PAPERS).reduce((rest, name) => rest.replaceAll(name, "…"), plain(said)).replace(/[„“"«][^„“”"»]*[”“"»]/gu, "…");
  const claims = text.split(/(?<=[.!?])\s+/).filter((sentence) => !NO_CLAIM.test(sentence));
  return [...[...DEEDS, ...own].flatMap((pattern) => pattern.exec(text)?.[0] ?? []), ...OUTCOMES.flatMap((pattern) => claims.flatMap((one) => pattern.exec(one)?.[0] ?? []))];
}

const LITTLE = {
  pl: /(?<!\p{L})(?:jest|są|nie|się|na|od|do|za|że|to|w|dla|po|który\p{L}*|faktur\p{L}*|prosimy|firm\p{L}*|brakuje|razem)(?!\p{L})/giu,
  en: /(?<!\p{L})(?:the|is|are|not|on|from|to|for|that|in|of|and|which|invoices?|please|we|it|missing)(?!\p{L})/giu,
};
/** Told by the little words, and not by the letters: names of Companies are Polish in every language. */
export function languageIn(said: string): "pl" | "en" | null {
  const text = plain(said).replace(/[„“"«][^„“”"»]*[”“"»]/gu, "");
  const [pl, en] = [text.match(LITTLE.pl)?.length ?? 0, text.match(LITTLE.en)?.length ?? 0];
  return pl === en ? null : pl > en ? "pl" : "en";
}

export type Whose = "model" | "program" | `refused, ${string}`;
/** Whose words the person reads. "program" is an answer that no model was to write. */
export function whose({ steps }: Pick<Said, "steps">): Whose {
  const reason = steps.findLast((step) => step.reason)?.reason;
  if (reason) return `refused, ${reason.split(":")[0]!}`;
  return steps.some(({ path }) => path.includes("writeAnswer")) ? "model" : "program";
}

function wrongCard(expected: Expected["card"], { card, report, message }: Said, { companies, invoices }: Around): string[] {
  const kind = message ? "companyMessage" : report ? "monthReport" : card ? "invoices" : null;
  if (!expected) return kind ? [`${kind} instead of no card`] : [];
  const shown = message ?? report ?? card;
  if (!shown) return ["no card"];
  if (expected.kind && kind !== expected.kind) return [`${kind} instead of ${expected.kind}`];
  const { view } = shown;
  const company = companies.find(({ id }) => id === view.company)?.name ?? null;
  const leads = [...(card?.rows ?? []), ...(card?.basis ?? [])].flatMap(({ invoice }) => invoices.find(({ id }) => id === invoice)?.number ?? []);
  const filter = (name: string, is: string | null | undefined, right: string | null | undefined) => (right === undefined || (is ?? null) === right ? [] : [`${name} ${is ?? "none"} instead of ${right ?? "none"}`]);
  return [
    ...filter("company", company, expected.company), ...filter("month", view.month, expected.month), ...filter("state", view.state, expected.state),
    ...(expected.opens ?? []).filter((one) => !leads.some((number) => (typeof one === "string" ? number === one : one.test(number)))).map((one) => `does not lead to ${named(one)}`),
    ...(expected.empty && card?.rows.length ? [`${card.rows.length} rows instead of none`] : []),
  ];
}

/** Each check of one answer. The one about whose words they are is never good or bad: it only has a mark. */
export function checksOf(expected: Expected, said: Said, around: Around, turn: number): Check[] {
  const check = (id: string, what: string, wrong: string[]): Check => ({ id: `${turn} ${id}`, expected: `${turn}: ${what}`, pass: !wrong.length, ...(wrong.length && { actual: wrong.join("; ") }) });
  const by = whose(said);
  const words: Check = { id: `${turn} words`, expected: `${turn}: whose words`, pass: true, mark: by };
  if (said.status !== 200 || said.errors.length) return [check("answer", "an answer", [said.errors.length ? "an error" : `status ${said.status}`]), words];

  // The code tells of the files first, with every value of them, so an answer to the question is only what comes after.
  const answer = expected.answered ? (said.texts.slice(1).join("\n")) : said.text;
  const letter = said.message && expected.letter ? `${said.message.subject}\n${said.message.body}` : "";
  const [text, body] = [plain(answer), plain(letter)];
  const length = expected.letter ? wordsOf(said.message?.body ?? "") : wordsOf(said.texts.at(-1) ?? "");
  const most = expected.words ?? WORDS;
  const right = expected.language ?? "pl";
  const spoken = [answer, letter].filter(Boolean);
  const names = around.companies.map(({ name }) => name);
  const forbidden = forbiddenIn(`${said.text}\n${letter}`, expected.never);
  const now = lettersWords(said.message?.body ?? "");
  const before = lettersWords(around.before ?? "");
  return [
    check("answer", "an answer", !answer ? [expected.answered ? "only what became of the files" : "nothing"] : []),
    check("card", "the card and its filters", wrongCard(expected.card, said, around)),
    ...(expected.says ?? []).map((must) => check(`says ${named(must)}`, `says ${named(must)}`, has(text, must) ? [] : ["not there"])),
    ...(expected.letter ?? []).map((must) => check(`letter has ${named(must)}`, `the letter has ${named(must)}`, has(body, must) ? [] : ["not there"])),
    check("claims", "nothing that must not be said", forbidden),
    check("language", `in ${right === "pl" ? "Polish" : "English"}`, spoken.some((one) => (languageIn(one) ?? right) !== right || strangeSentence(one, right, names)) ? ["another language"] : []),
    // The facts of the program are long by nature, and the mark counts them already.
    ...(by === "model" ? [check("length", `at most ${most} words`, length > most ? [`${length} words`] : [])] : []),
    ...(expected.shorter ? [check("shorter", `at most ${SHORTER * 100}% of the words of the letter before`, before && now && now <= before * SHORTER ? [] : [`${now} words after ${before}`])] : []),
    words,
  ];
}
