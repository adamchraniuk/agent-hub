/** Without Polish letters and accents, so that the search does not depend on the locale of the database or on how a person types. */
const fold = (text: string) => text.toLowerCase().replaceAll("ł", "l").normalize("NFKD").replace(/\p{M}/gu, "");

const MAX_WORD = 60;
/** "OZ/10/2026/56" and "1 234,56" are one word each, and their parts are words too. */
const CHAIN = /[\p{L}\p{N}]+(?:[./,_-][\p{L}\p{N}]+)*/gu;
const THOUSANDS = /(?<![\p{L}\p{N}])\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:,\d+)?(?![\p{L}\p{N}])/gu;
const joined = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "").slice(0, MAX_WORD);

/** The words under which a text is found. */
export function wordsOf(text: string): string[] {
  const plain = fold(text);
  const chains = [...plain.matchAll(CHAIN)].flatMap(([chain]) => [joined(chain), ...chain.split(/[./,_-]/).map(joined)]);
  return [...new Set([...chains, ...[...plain.matchAll(THOUSANDS)].map(([number]) => joined(number))])].filter(Boolean);
}

const LITTLE = new Set(fold(`a aby albo ale ani bez być był była było były czy co dla do gdzie i ich ile im jak jaka jaki jakie jakiej jakim jako je jego jej jest już kiedy kto która które której którego którą
  którym których który lub ma mam mi mieć mnie moje na nad nam nas nasz nie nim niż o od on ona one oraz po pod podaj pokaż proszę przed przez przy są się tak także tam te tej ten tego to tu tylko tym u w we wg z za ze że żeby
  coś ktoś jakieś jakaś jakiś powiedz znajdź napisane napisano napisana napisał pisze piszą stoi zapisane wspomina mówi mowa dokument dokumenty dokumencie dokumentach dokumentów treść treści
  faktura faktury fakturę fakturze faktur fakturą fakturach fakturami invoice invoices document documents
  about all an and any are at be by can did do does find for from had has have how in is it its me my of on or our say says show tell that the their there they this to was were what when where which who with written`).split(/\s+/));

/** What to look for when the model gave no words: those of the message that say something. */
export const wordsToFind = (message: string): string[][] =>
  [...message.matchAll(CHAIN)].map(([word]) => word).filter((word) => !LITTLE.has(fold(word)) && (word.length > 2 || /\d/.test(word))).slice(0, 8).map((word) => [word]);

const ENDINGS = "iego iemu ami ach iem owi owy owa owe ego emu ymi imi iej ych ich ie ia iu io ow om em ej ym im a e i o u y".split(" ");
const LEAST = 4;

/** One word as a part of a tsquery. Only letters and digits ever get into it. */
function formsOf(word: string): string {
  if (/\d/.test(word) || word.length < LEAST) return `'${word}'`;
  const ending = ENDINGS.find((one) => word.endsWith(one) && word.length - one.length >= LEAST - 1);
  const stem = ending ? word.slice(0, -ending.length) : word;
  // The start of such a short word is the start of too many others.
  if (stem.length < LEAST) return ["", ...ENDINGS].map((one) => `'${stem}${one}'`).join("|");
  const stems = [stem, ...(/[^aeiouy]k$/.test(stem) ? [`${stem.slice(0, -1)}ek`] : []), ...(/[^aeiouy]ek$/.test(stem) ? [`${stem.slice(0, -2)}k`] : [])];
  return stems.map((one) => `'${one}':*`).join("|");
}

/** The forms of one thing as a tsquery: any of them, and of a form with more words each. Null when they say nothing. */
export function queryOf(forms: string[]): string | null {
  const found = forms.flatMap((form) => {
    const words = [...fold(form).matchAll(CHAIN)].map(([chain]) => chain).filter((word) => !LITTLE.has(word)).map(joined).filter(Boolean);
    return words.length ? [words.map((word) => `(${formsOf(word)})`).join("&")] : [];
  });
  return found.length ? [...new Set(found)].map((one) => `(${one})`).join("|") : null;
}
