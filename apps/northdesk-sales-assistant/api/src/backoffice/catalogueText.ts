const STOPWORDS = new Set(
  [
    "a an and are do for have i in is it of on or the to we with you",
    "ale bo by czy dla i jak jest juz lub ma mam macie mamy na nam o od oraz po prosze sa sie to u w we z za ze",
    "bez pod przy",
  ]
    .join(" ")
    .split(" "),
);

// Words after one of these describe what the product is for ("toner do drukarki", "etykiety do drukarki
// etykiet"), so they cannot be what the customer is asking for.
const PREPOSITIONS = new Set("do na dla w z ze od pod bez przy for with to in".split(" "));

// These name what the product is for, so a word after them may be left unmatched; after "w" or "z" comes a
// property of the product itself ("zeszyt w linie"), which it either has or does not.
const PURPOSE = new Set("do na dla pod przy for to".split(" "));

const POLISH_SUFFIXES = [
  "owiami", "ach", "ami", "ego", "emu", "ymi", "imi", "iej", "ych", "ich", "owi",
  "ow", "om", "em", "ej", "ym", "im", "y", "a", "e", "u", "i", "o",
];
const MIN_STEM = 3;

const SIZE = /(?<![a-z0-9.,])(\d+(?:[.,]\d+)?)\s*(g\/m2|gsm|gramow|gram|g|mm|cm|ml|mikronow|mikronach|mikron|microns?|mic|um|m)(?![a-z0-9])/g;
const DIMENSIONS = /(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)(?![\d.,]*\s*(?:\/|gsm|gram|g(?![a-z])))(?:\s*x\s*(\d+(?:[.,]\d+)?))?(?:\s*(mm|cm)(?![a-z0-9]))?/g;
const SPLIT_FORMAT = /(?<![a-z0-9])([abc])[\s-](\d)(?![\d])/g;
// Other spellings, and words whose everyday meaning the catalogue spells out: "mazaki" and "flamastry"
// are coloured felt-tips, which Northdesk does not sell, so they read as coloured markers and are answered
// with the markers there are instead of passing for the black permanent one.
const SPELLINGS: [RegExp, string][] = [
  [/\bxero\b/g, "ksero"],
  [/\bw (kolorze|rozmiarze|formacie)\b/g, " "],
  [/\bpost[\s-]?it(y|ow|ach|ami)?\b/g, "postit"],
  [/\b(mazak|flamastr|flamaster)\w*(?=.*\btablic)/g, "marker"],
  [/\b(mazak|flamastr|flamaster)\w*/g, "marker kolorowy"],
  [/\b(\d+)\s?k\b/g, "$1 kartek"],
];

export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

function sizeToken(amount: string, unit: string): string {
  const value = Number(amount.replace(",", "."));
  if (unit === "cm") return `${Math.round(value * 100) / 10}mm`;
  if (unit === "mm" || unit === "ml" || unit === "m") return `${value}${unit}`;
  if (/^(g\/m2|gsm|gram|gramow|g)$/.test(unit)) return `${value}g`;
  return `${value}um`;
}

export function polishStem(word: string): string {
  if (word.length > 5 && word.endsWith("rze")) return word.slice(0, -2);
  const fleetingE = /^(.{2,}[^aeiouy])ek$/.exec(word);
  if (fleetingE) return `${fleetingE[1]}k`;
  if (word.length > 5 && /[kg]iem$/.test(word)) return word.slice(0, -3);
  if (word.length > 4 && /[kg]ie$/.test(word)) return word.slice(0, -2);
  for (const suffix of POLISH_SUFFIXES) {
    if (word.endsWith(suffix) && word.length - suffix.length >= MIN_STEM) return word.slice(0, -suffix.length);
  }
  return word;
}

export function englishStem(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(x|ch|sh|ss)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

export type Token = {
  fixed: boolean;
  forms: string[];
};

/** `complement`: stands after a preposition, so it is not the product itself. `purpose`: says what the product is for. */
export type QueryToken = Token & { complement: boolean; purpose: boolean };

function words(text: string): string[] {
  let folded = fold(text)
    .replace(DIMENSIONS, (_, a: string, b: string, c: string | undefined, unit = "") =>
      [a, b, ...(c ? [c] : [])].map((side) => (unit ? ` ${side} ${unit}` : ` dim${side}`)).join(" ") + " ",
    )
    .replace(SIZE, (_, amount: string, unit: string) => ` ${sizeToken(amount, unit)} `)
    .replace(SPLIT_FORMAT, "$1$2");
  for (const [pattern, spelling] of SPELLINGS) folded = folded.replace(pattern, spelling);
  return folded
    .split(/[^a-z0-9./]+/)
    .map((raw) => raw.replace(/^[./]+|[./]+$/g, ""))
    .filter(Boolean);
}

// Customers name the same product with or without a diminutive: "kartki samoprzylepne" are the catalogue's
// "karteczki samoprzylepne". Only catalogue words get the plain form, so "kartki" finds the sticky notes but
// "karteczki" never means copy paper. Three letters before "-eczk-" keep "teczka" (a folder) apart.
function diminutiveBase(word: string): string | undefined {
  const match = /^(.{3,})eczk(.*)$/.exec(word);
  return match ? `${match[1]}k${match[2]}` : undefined;
}

function token(word: string, withDiminutiveBase = false): Token {
  if (/\d/.test(word)) return { fixed: true, forms: [word] };
  const base = withDiminutiveBase ? diminutiveBase(word) : undefined;
  const forms = [word, polishStem(word), englishStem(word), ...(base ? [base, polishStem(base)] : [])];
  return { fixed: false, forms: [...new Set(forms)] };
}

/** Words of catalogue text: names and keywords. */
export function tokens(text: string): Token[] {
  return words(text)
    .filter((word) => word.length >= 2 && !STOPWORDS.has(word))
    .map((word) => token(word, true));
}

export function queryTokens(text: string): QueryToken[] {
  const result: QueryToken[] = [];
  let complement = false;
  let purpose = false;
  for (const word of words(text)) {
    if (PREPOSITIONS.has(word) && result.length) {
      complement = true;
      purpose = PURPOSE.has(word);
    }
    if (word.length < 2 || STOPWORDS.has(word)) continue;
    result.push({ ...token(word), complement, purpose });
  }
  return result;
}

function formSet(list: string): Set<string> {
  return new Set(tokens(list).flatMap((item) => item.forms));
}

// Words a customer adds around the product: requests, units and quantities. They never narrow a search.
const FILLER = formSet(
  [
    "poprosze potrzebuje potrzebujemy chce chcemy chcialbym chcialabym chcielibysmy zamowic zamawiam szukam szukamy",
    "mozecie dostac kupic jakis jakies jakas sztuka sztuki sztuk szt opakowanie opakowania opakowan pudelko pudelka pudelek",
    "paczka paczki paczek ryza ryzy ryz rolka rolki rolek komplet komplety pcs piece pieces pack packs ream reams need want please some any anything something buy order looking would could like give show send get us me cos",
    "jeden jedna jedno dwa dwie dwoch dwu trzy trzech cztery czterech piec pieciu szesc szesciu dziesiec dziesieciu kilka pare",
    "one two three four five six seven eight nine ten dozen couple few",
  ].join(" "),
);

// Words that sound like a choice but name no property a product has ("biurowy" fits everything Northdesk
// sells); a search treats them as unsaid.
const VAGUE = formSet(
  "duzy duza duze mały mala male tani tania tanie najtanszy najtansze dobry dobre zwykly zwykle normalny porzadny jakikolwiek biurowy biurowa biurowe big large small cheap regular normal good office",
);

const COLOURS = [
  "czarn", "bial", "niebiesk", "zielon", "czerwon", "zolt", "rozow", "fiolet", "pomarancz", "szar", "brazow",
  "granat", "blekitn", "purpurow", "srebrn", "zlot", "black", "white", "blue", "green", "red", "yellow", "pink",
  "purple", "orange", "grey", "gray", "brown", "silver", "gold",
];

export function isFiller(word: Token): boolean {
  return word.forms.some((form) => FILLER.has(form) || VAGUE.has(form));
}

export function isBareNumber(word: Token): boolean {
  return word.fixed && /^\d+(\.\d+)?$/.test(word.forms[0] ?? "");
}

/** Formats, sizes and colours: properties a product either has or does not. */
export function isAttributeLike(word: Token): boolean {
  if (word.fixed) return !isBareNumber(word);
  return word.forms.some((form) => COLOURS.some((colour) => form.startsWith(colour)));
}

function editDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  const at = (i: number, j: number) => rows[i]?.[j] ?? 0;
  for (let j = 1; j <= b.length; j++) (rows[0] as number[])[j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, at(i - 2, j - 2) + 1);
      (rows[i] as number[])[j] = best;
    }
  }
  return at(a.length, b.length);
}

const MIN_TYPO_LENGTH = 6;
const TWO_TYPOS_LENGTH = 9;

/** The catalogue word a misspelt one most likely stands for; undefined when none is close or two are equally close. */
export function correctedToken(word: Token, vocabulary: Token[]): Token | undefined {
  const typed = word.forms[0] ?? "";
  if (word.fixed || typed.length < MIN_TYPO_LENGTH) return undefined;
  const allowed = typed.length >= TWO_TYPOS_LENGTH ? 2 : 1;
  let best: { distance: number; tokens: Token[] } | undefined;
  for (const candidate of vocabulary) {
    const spelled = candidate.forms[0] ?? "";
    // "rozszywacz" is two letters from "zszywacz" and its opposite; a slip rarely hits the first letter.
    if (candidate.fixed || spelled[0] !== typed[0] || Math.abs(spelled.length - typed.length) > allowed) continue;
    const distance = editDistance(typed, spelled);
    if (distance > allowed || (best && distance > best.distance)) continue;
    best = best && distance === best.distance ? { distance, tokens: [...best.tokens, candidate] } : { distance, tokens: [candidate] };
  }
  const [first, ...others] = best?.tokens ?? [];
  if (!first || others.some((other) => tokenMatch(other, first) !== EXACT)) return undefined;
  return first;
}

export const EXACT = 1;
export const BARE_NUMBER = 0.5;

export function tokenMatch(query: Token, candidate: Token): number {
  if (query.fixed || candidate.fixed) {
    if (!query.fixed || !candidate.fixed) return 0;
    const [asked = "", offered = ""] = [query.forms[0], candidate.forms[0]];
    // "60x90" names no unit: centimetres for a board, millimetres for a note, metres for a tape.
    const side = /^dim(\d+(?:[.,]\d+)?)$/.exec(asked)?.[1];
    if (side) {
      const value = Number(side.replace(",", "."));
      return [`${value}mm`, `${value * 10}mm`, `${value}m`].includes(offered) ? EXACT : 0;
    }
    if (asked === offered) return EXACT;
    return /^\d+(\.\d+)?$/.test(asked) && offered.startsWith(asked) && /^[a-z]/.test(offered.slice(asked.length))
      ? BARE_NUMBER
      : 0;
  }
  return query.forms.some((form) => candidate.forms.includes(form)) ? EXACT : 0;
}

export function bestMatch(query: Token, candidates: Token[]): number {
  let best = 0;
  for (const candidate of candidates) best = Math.max(best, tokenMatch(query, candidate));
  return best;
}
