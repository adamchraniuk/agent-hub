import { type Both, inSpoken, say } from "language";
import type { StarterValues } from "../server/starterSpecies";
import type { Care, Form, Light, Poisonous, Shaped, Species } from "./catalogue";
import { recognises } from "./catalogue";
import { allows, checkedLook, isColour, type Setting, SHAPES, type ShapeId } from "./looks/settings";

export const FORMS = ["tree", "shrub", "perennial", "grass"] as const satisfies Form[];
export const LIGHTS = ["sun", "half", "shade"] as const satisfies Light[];
export const SOILS = ["sand", "loam", "clay", "chalk", "humus"] as const;
export const REACTIONS = ["acid", "neutral", "alkaline"] as const;
export const MOISTURES = ["dry", "medium", "wet"] as const;
export const POISONOUS = ["yes", "no", "disputed", "unknown"] as const satisfies Poisonous[];

/** A Species as it stands in the form, where anything may still be missing or wrong. */
export interface SpeciesDraft {
  name: Both;
  latin: string;
  form: Form | null;
  spread: number | null;
  height: number | null;
  light: Light[];
  evergreen: boolean;
  bloom: { from: number | null; to: number | null; colour: string };
  leaf: string;
  /** Empty when the leaves do not change. */
  autumn: string;
  /** Empty to take them from the names. */
  words: string[][];
  look: Shaped | null;
  care: {
    /** Empty lists and texts are not known. */
    soil: (typeof SOILS)[number][];
    ph: (typeof REACTIONS)[number][];
    moisture: (typeof MOISTURES)[number][];
    feeding: Both;
    pruning: Both;
    hardiness: number | null;
    people: Poisonous;
    pets: Poisonous;
    note: Both;
    sources: { title: string; url: string }[];
  };
  description: string;
  /** The page of the photo on Wikimedia Commons, or null for the one that the app finds by itself. */
  photo: string | null;
}

const NOTHING: Both = { pl: "", en: "" };
export const usualSettings = (shape: ShapeId): Shaped["settings"] => Object.fromEntries(Object.entries<Setting>(SHAPES[shape].settings).map(([name, s]) => [name, s.usual]));

export function draftOf(s: Species | null): SpeciesDraft {
  const { care } = s ?? {};
  return {
    name: s?.name ?? NOTHING, latin: s?.latin ?? "", form: s?.form ?? null, spread: s?.spread ?? null, height: s?.height ?? null, light: s?.light ?? [], evergreen: s?.evergreen ?? false,
    bloom: { from: s?.bloom?.[0] ?? null, to: s?.bloom?.[1] ?? null, colour: s?.bloom?.[2] ?? "" }, leaf: s?.leaf ?? "", autumn: s?.autumn ?? "", words: s?.words ?? [],
    look: checkedLook(s?.look) ?? s?.look ?? null,
    care: {
      soil: care?.soil ?? [], ph: care?.ph ?? [], moisture: care?.moisture ?? [], feeding: care?.feeding ?? NOTHING, pruning: care?.pruning ?? NOTHING, hardiness: care?.hardiness ?? null,
      people: care?.poisonous.people ?? "unknown", pets: care?.poisonous.pets ?? "unknown", note: care?.poisonous.note ?? NOTHING, sources: care?.sources ?? [],
    },
    description: s?.description ?? "", photo: s?.photo?.page ?? null,
  };
}

const line = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").replace(/[\p{C}]/gu, "").trim();
const both = ({ pl, en }: Both): Both => ({ pl: line(pl), en: line(en) });

/** Without spaces and hidden characters that nobody meant. */
export const tidied = (d: SpeciesDraft): SpeciesDraft => ({
  ...d, name: both(d.name), latin: line(d.latin), leaf: line(d.leaf), autumn: line(d.autumn), bloom: { ...d.bloom, colour: line(d.bloom.colour) }, light: LIGHTS.filter((l) => d.light.includes(l)),
  words: d.words.map((all) => all.map((w) => line(w).toLowerCase()).filter(Boolean)).filter((all) => all.length), description: line(d.description),
  care: { ...d.care, feeding: both(d.care.feeding), pruning: both(d.care.pruning), note: both(d.care.note), sources: d.care.sources.map(({ title, url }) => ({ title: line(title), url: line(url) })).filter((s) => s.title || s.url) },
});

const LONGEST = { name: 80, text: 1000, address: 500 };
const [SPREAD, HEIGHT, COLD] = [[0.05, 30], [0.02, 50], [-60, 15]] as const;
const isHttps = (address: string) => { try { const url = new URL(address); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; } };

/** What keeps a tidied draft from being saved, by field. */
export function problemsOf(d: SpeciesDraft): Record<string, string> {
  const out: Record<string, string> = {};
  const add = (field: string, problem: string | false | undefined) => { if (problem && !out[field]) out[field] = problem; };
  const name = (field: string, text: string, missing: string) => {
    add(field, !text && missing);
    add(field, text.length > LONGEST.name && say(`Najwyżej ${LONGEST.name} znaków.`, `At most ${LONGEST.name} characters.`));
    add(field, /[<>]/.test(text) && say("Bez znaków < i >.", "Without the characters < and >."));
  };
  const size = (field: string, value: number | null, [min, max]: readonly [number, number], missing: string) => {
    add(field, value === null && missing);
    add(field, value !== null && !(value >= min && value <= max) && say(`Wartość od ${min} do ${max} m.`, `A value from ${min} to ${max} m.`));
  };
  const pair = (field: string, text: Both) => {
    add(field, !text.pl !== !text.en && say("Podaj tekst w obu językach albo w żadnym.", "Give the text in both languages or in neither."));
    add(field, Math.max(text.pl.length, text.en.length) > LONGEST.text && say(`Najwyżej ${LONGEST.text} znaków.`, `At most ${LONGEST.text} characters.`));
  };
  const notColour = () => say("Kolor w postaci #a1b2c3.", "A colour such as #a1b2c3.");

  name("name.pl", d.name.pl, say("Podaj polską nazwę.", "Give the Polish name."));
  name("name.en", d.name.en, say("Podaj angielską nazwę.", "Give the English name."));
  name("latin", d.latin, say("Podaj nazwę łacińską.", "Give the Latin name."));
  add("form", !d.form && say("Wybierz rodzaj rośliny.", "Choose the kind of plant."));
  size("spread", d.spread, SPREAD, say("Podaj szerokość dorosłej rośliny.", "Give the width of a grown plant."));
  size("height", d.height, HEIGHT, say("Podaj wysokość dorosłej rośliny.", "Give the height of a grown plant."));
  add("light", !d.light.length && say("Zaznacz co najmniej jedno stanowisko.", "Mark at least one kind of light."));
  const { from, to, colour } = d.bloom;
  if (from !== null || to !== null || colour) {
    const month = (m: number | null) => m !== null && Number.isInteger(m) && m >= 1 && m <= 12;
    add("bloom", !(month(from) && month(to) && colour) && say("Kwitnienie: podaj pierwszy i ostatni miesiąc oraz kolor albo zostaw wszystko puste.", "Flowering: give the first and the last month and the colour, or leave all of it empty."));
    add("bloom", from! > to! && say("Pierwszy miesiąc kwitnienia nie może być po ostatnim.", "The first month of flowering cannot be after the last one."));
    add("bloom", !isColour(colour) && notColour());
  }
  add("leaf", !d.leaf && say("Podaj kolor liści.", "Give the colour of the leaves."));
  add("leaf", !isColour(d.leaf) && notColour());
  add("autumn", Boolean(d.autumn) && !isColour(d.autumn) && notColour());
  add("words", (d.words.length > 20 || d.words.some((all) => all.length > 5 || all.some((w) => w.length < 3 || w.length > 40))) && say("Najwyżej 20 wierszy po 5 początków słów, każdy ma od 3 do 40 liter.", "At most 20 lines of 5 beginnings of words, each of 3 to 40 letters."));

  const shape = d.look && Object.hasOwn(SHAPES, d.look.shape) ? SHAPES[d.look.shape as ShapeId] : null;
  add("look", !shape && say("Wybierz kształt.", "Choose a Shape."));
  if (shape) for (const [key, setting] of Object.entries<Setting>(shape.settings)) {
    const value = d.look!.settings[key];
    add(`look.${key}`, value !== undefined && !allows(setting, value) && (setting.kind === "number" ? say(`Wartość od ${setting.min} do ${setting.max}${setting.step === 1 ? ", bez ułamków" : ""}.`, `A value from ${setting.min} to ${setting.max}${setting.step === 1 ? ", without fractions" : ""}.`) : setting.kind === "choice" ? say("Wybierz jedną z możliwości.", "Choose one of the options.") : notColour()));
  }

  const { care } = d;
  pair("care.feeding", care.feeding);
  pair("care.pruning", care.pruning);
  pair("care.note", care.note);
  add("care.hardiness", care.hardiness !== null && !(care.hardiness >= COLD[0] && care.hardiness <= COLD[1]) && say(`Temperatura od ${COLD[0]} do ${COLD[1]} °C.`, `A temperature from ${COLD[0]} to ${COLD[1]} °C.`));
  add("care.sources", care.sources.some((s) => !s.title || !isHttps(s.url)) && say("Każde źródło ma tytuł i adres, który zaczyna się od https://.", "Every source has a title and an address that begins with https://."));
  add("care.sources", (care.sources.length > 20 || care.sources.some((s) => s.title.length > 200 || s.url.length > LONGEST.address)) && say("Najwyżej 20 źródeł, tytuł do 200 znaków, adres do 500.", "At most 20 sources, a title of up to 200 characters and an address of up to 500."));
  add("care.sources", careOf(d) !== null && !care.sources.length && say("Podaj co najmniej jedno źródło tych danych.", "Give at least one source of these data."));
  add("description", d.description.length > LONGEST.text && say(`Najwyżej ${LONGEST.text} znaków.`, `At most ${LONGEST.text} characters.`));
  return out;
}

function careOf({ care: c }: SpeciesDraft): Care | null {
  const given = <T,>(all: T[]) => (all.length ? all : null);
  const text = (t: Both) => (t.pl ? t : null);
  const care: Care = {
    soil: given(c.soil), ph: given(c.ph), moisture: given(c.moisture), feeding: text(c.feeding), pruning: text(c.pruning), hardiness: c.hardiness,
    poisonous: { people: c.people, pets: c.pets, ...(c.note.pl && { note: c.note }) }, sources: c.sources,
  };
  const { poisonous, sources: _, ...facts } = care;
  const empty = Object.values(facts).every((v) => v === null) && poisonous.people === "unknown" && poisonous.pets === "unknown" && !poisonous.note && !c.sources.length;
  return empty ? null : care;
}

/** Polish endings change with the case, so the last letter of a longer word is left out. */
function wordsFrom({ pl, en }: Both): string[][] {
  const words = (name: string) => name.toLowerCase().replace(/\s['‘„"].*$/u, "").split(/\s+/).filter((w) => w.length > 2);
  return [words(pl).map((w) => (w.length > 4 ? w.slice(0, -1) : w)), words(en)].filter((all) => all.length);
}

/** What the database keeps of a draft without problems. `before` is the Species as it was: gardens planted with it know it by its earlier names. */
export function valuesOf(d: SpeciesDraft, before: Species | null): Omit<StarterValues, "photo"> {
  const { from, to, colour } = d.bloom;
  const words = d.words.length ? [...d.words] : wordsFrom(d.name);
  if (before) for (const language of ["pl", "en"] as const) {
    const old = before.name[language];
    if (old !== d.name[language] && !recognises(words, old)) words.push(...before.words.filter((all) => recognises([all], old) && !words.some((w) => w.join(" ") === all.join(" "))));
  }
  return {
    name_pl: d.name.pl, name_en: d.name.en, latin: d.latin, form: d.form!, spread: d.spread!, height: d.height!, light: d.light, evergreen: d.evergreen,
    bloom_from: from, bloom_to: to, bloom_colour: colour || null, leaf_colour: d.leaf, autumn_colour: d.autumn || null, words,
    look: checkedLook(d.look), care: careOf(d), description: d.description || null,
  };
}

/** The Species of a draft for the 3D preview, also while other fields are still wrong. Null when it has no Form or size yet. */
export function drawnFrom(d: SpeciesDraft): Species | null {
  if (!d.form || d.spread === null || d.height === null || !(d.spread >= SPREAD[0] && d.spread <= SPREAD[1] && d.height >= HEIGHT[0] && d.height <= HEIGHT[1])) return null;
  const { from, to, colour } = d.bloom;
  return {
    id: "draft", name: d.name, latin: d.latin, form: d.form, spread: d.spread, height: d.height, light: d.light, evergreen: d.evergreen, words: [],
    bloom: from && to && isColour(colour) ? [from, to, colour] : undefined, leaf: d.leaf, autumn: d.autumn || undefined, look: d.look ?? undefined,
  };
}

type Named = Pick<Species, "name" | "words">;
const namesOf = ({ name }: Named) => (["pl", "en"] as const).map((language) => ({ language, text: name[language] }));

/** Where a Species may stand among the others so that each name leads to its own Species: a narrower name before a broader one. The number is the first place it may take, or the last one that is still right. */
export function placeAmong(others: Named[], mine: Named): { from: number; to: number } | { problems: Record<string, string> } {
  const lost = namesOf(mine).filter((n) => !recognises(mine.words, n.text));
  if (lost.length) return { problems: { words: say(`Te początki słów nie rozpoznają nazwy „${lost[0]!.text}”.`, `These beginnings of words do not recognise the name “${lost[0]!.text}”.`) } };
  const from = others.findLastIndex((o) => namesOf(o).some((n) => recognises(mine.words, n.text))) + 1;
  const first = others.findIndex((o) => namesOf(mine).some((n) => recognises(o.words, n.text)));
  const to = first < 0 ? others.length : first;
  if (from <= to) return { from, to };
  const other = others[to]!;
  return { problems: Object.fromEntries(namesOf(mine).filter((n) => recognises(other.words, n.text)).map((n) => [`name.${n.language}`, say(`Ta nazwa prowadzi już do gatunku „${inSpoken(other.name)}”. Podaj dokładniejszą nazwę albo inne początki słów.`, `This name already leads to the species “${inSpoken(other.name)}”. Give a more exact name or other beginnings of words.`)])) };
}
