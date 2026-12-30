import { type Language, sayIn } from "language";
import { z } from "zod";
import { isCertain, knownSpecies, namesWholly, poisonOf, type Species, speciesById, speciesIn, speciesOf } from "../garden/catalogue";
import { wrongLight } from "../garden/light";
import { clashesIn, type Ground, speciesLine, suits } from "../garden/needs";
import { MOISTURES, REACTIONS, SOILS } from "../garden/speciesDraft";
import { MAX_NOTES } from "../project";
import type { LayoutElement, ParcelCard, Plant } from "../types";

export const plantAnswer = z.object({
  species: z.string().min(1).max(80), variety: z.string().max(60).nullable(), count: z.number().int().positive().max(300),
  spread: z.number().min(0.1).max(15).nullable(), height: z.number().min(0.02).max(40).nullable(),
});
type PlantAnswer = z.infer<typeof plantAnswer>;

/** What the model read in the person's words. Code turns it into sentences, so that none is forgotten. */
export const wordsAnswer = {
  language: z.enum(["pl", "en"]),
  ground: z.object({
    words: z.string().max(300),
    soil: z.array(z.enum(SOILS)).max(5), ph: z.array(z.enum(REACTIONS)).max(3), moisture: z.array(z.enum(MOISTURES)).max(3),
  }).nullable(),
  safeFor: z.array(z.enum(["children", "pets"])).max(2),
  wanted: z.array(z.object({ species: z.string().max(80), words: z.string().max(200) })).max(20),
  takenOut: z.string().max(300).nullable(),
  missing: z.array(z.object({ asked: z.string().min(1).max(60), instead: z.string().max(80).nullable() })).max(5),
};
export type WordsAnswer = z.infer<z.ZodObject<typeof wordsAnswer>>;

const plantable = () => knownSpecies().filter((s) => !s.hidden);
export const speciesList = () => plantable().map(speciesLine).join("\n");

const varietyOf = (name: string) => /\s['‘„"](.+?)['’”"]?$/u.exec(name)?.[1]?.trim() ?? "";
const tidy = (text: string) => text.replace(/[\s'‘’„”"<>]+/gu, " ").trim();
const MAX_NAME = 80;
function nameWith(species: Species, variety: string | null, language: Language): string {
  const name = species.name[language].slice(0, MAX_NAME);
  const own = tidy(variety ?? "").slice(0, Math.max(0, MAX_NAME - name.length - 3)).trim();
  return own ? `${name} '${own}'` : name;
}

const samePlant = (a: Plant, b: Plant) => a.name === b.name && a.spread === b.spread && a.height === b.height && speciesOf(a)?.id === speciesOf(b)?.id;
const key = (species: string, variety: string | null) => `${species}|${tidy(variety ?? "").toLowerCase()}`;

interface Kept {
  code: string;
  plant: Plant;
  count: number;
}

/**
 * Turns plants into the words of the answer and back. Plants of the saved garden that the list could not give again,
 * because their Species is not known, is hidden or has another size now, get a code, and code copies them unchanged.
 */
export class PlantBook {
  private readonly own = new Map<string, Plant>();
  private readonly kept: Kept[] = [];

  constructor(private readonly saved: LayoutElement[] = []) {
    for (const p of saved.flatMap((e) => e.plants ?? [])) {
      const old = this.kept.find((k) => samePlant(k.plant, p));
      if (old) { old.count += p.count; continue; }
      const species = speciesOf(p);
      const id = species && key(species.id, varietyOf(p.name));
      const same = id && this.own.get(id);
      if (same && samePlant(same, p)) continue;
      if (species && id && !same && !species.hidden && isCertain(p) && p.spread === species.spread && p.height === species.height) this.own.set(id, p);
      else this.kept.push({ code: `kept:${this.kept.length + 1}`, plant: p, count: p.count });
    }
  }

  get text(): string {
    return this.kept.map(({ code, plant, count }) => {
      const species = speciesOf(plant);
      return `- ${code}: ${count} x ${plant.name}, ${plant.spread} x ${plant.height} m, ${species ? `species ${species.id}${species.hidden ? ", no longer offered" : ""}` : "species not known"}`;
    }).join("\n");
  }

  write(p: Plant): PlantAnswer {
    const kept = this.kept.find((k) => samePlant(k.plant, p));
    if (kept) return { species: kept.code, variety: null, count: p.count, spread: null, height: null };
    const species = speciesOf(p);
    const listed = species && !species.hidden && p.spread === species.spread && p.height === species.height;
    return { species: species?.id ?? p.name, variety: (species && varietyOf(p.name)) || null, count: p.count, spread: listed ? null : p.spread, height: listed ? null : p.height };
  }

  /** A tree has the size of its Species, unless the saved garden already has this one. */
  tree(id: string, plant: Plant): Pick<LayoutElement, "width" | "depth" | "height"> {
    const before = this.saved.find((e) => e.id === id && e.kind === "tree" && e.plants?.[0]?.name === plant.name);
    return before ? { width: before.width, depth: before.depth, height: before.height ?? plant.height } : { width: plant.spread, depth: plant.spread, height: plant.height };
  }

  /** Reads one answer. A plant that may not be planted is left out and named in `left`. */
  reader(language: Language) {
    const room = new Map(this.kept.map((k) => [k.code, k.count]));
    const wrong: string[] = [];
    const left: string[] = [];
    const refuse = (name: string, why: string) => { wrong.push(why); left.push(name); return []; };
    const one = (e: Pick<LayoutElement, "id" | "kind" | "existing">, a: PlantAnswer): Plant[] => {
      const id = a.species.trim();
      const kept = this.kept.find((k) => k.code === id);
      if (kept) {
        const { plant } = kept;
        const free = room.get(id)!;
        const count = Math.min(free, a.count);
        room.set(id, free - count);
        if (count < a.count) {
          const now = speciesOf(plant);
          wrong.push(`- ${e.id}: the garden has only ${kept.count} x ${plant.name} (${id}), so no more of them can be planted. ${now && !now.hidden ? `Use the species ${now.id} for the others` : "This plant is not in the list. For others take the closest species from the list and name it in \"missing\""}`);
        }
        return count ? [{ ...plant, count }] : [];
      }
      const species = speciesById(id);
      if (e.existing) {
        const { spread, height } = { spread: a.spread ?? species?.spread, height: a.height ?? species?.height };
        const name = species ? nameWith(species, a.variety, language) : tidy(id).slice(0, MAX_NAME);
        return spread && height && name ? [{ ...(species && { species: species.id }), name, count: a.count, spread, height }] : refuse(id, `- ${e.id}: give the spread and the height of ${id}, which already grows there`);
      }
      if (!species || species.hidden) return refuse(species?.name[language] ?? tidy(id), `- ${e.id}: "${tidy(id)}" is not in the list of species, so it was left out. Take the closest one from the list, and when the owner asked for this plant, name it in "missing". Do not mark a new plant as existing`);
      if ((species.form === "tree") !== (e.kind === "tree") && (e.kind === "tree" || e.kind === "bed" || e.kind === "hedge"))
        return refuse(species.name[language], `- ${e.id}: ${species.id} is a ${species.form}, so it was left out. ${species.form === "tree" ? "A tree is an element of the kind \"tree\", not a plant of a bed or a hedge" : "An element of the kind \"tree\" needs a species with the form tree"}`);
      const before = this.own.get(key(species.id, a.variety));
      if (before) return [{ ...(this.saved.find((x) => x.id === e.id)?.plants?.find((p) => samePlant(p, before)) ?? { ...before, species: species.id }), count: a.count }];
      return [{ species: species.id, name: nameWith(species, a.variety, language), count: a.count, spread: species.spread, height: species.height }];
    };
    const read = (e: Pick<LayoutElement, "id" | "kind" | "existing">, answers: PlantAnswer[]): Plant[] =>
      (e.kind === "tree" ? answers.slice(0, 1).map((a) => ({ ...a, count: 1 })) : answers).flatMap((a) => one(e, a)).reduce<Plant[]>((all, p) => {
        const same = all.findIndex((q) => samePlant(q, p));
        return same < 0 ? [...all, p] : all.with(same, { ...p, count: all[same]!.count + p.count });
      }, []);
    return { read, wrong, left };
  }

  private had(p: Plant) { return this.saved.some((e) => e.plants?.some((q) => q.name === p.name)); }

  /** Broken needs of what is new here, and the sentences for the person that follow from their words. */
  judge(card: ParcelCard, elements: LayoutElement[], answer: WordsAnswer, words: string, left: string[]): { wrong: string[]; lost: string[]; notes: string } {
    const planted = elements.flatMap((e) => (e.plants ?? []).map((p) => ({ e, p, species: speciesOf(p) })));
    const fresh = planted.filter(({ e, p }) => !e.existing && !this.had(p));
    const newHere = (id: string, name: string) => !this.saved.find((e) => e.id === id)?.plants?.some((p) => p.name === name);
    const wanted = new Set(answer.wanted.filter((w) => isQuoted(w.words, words) && speciesIn(w.words).some((s) => s.id === w.species)).map((w) => w.species));
    const asked = 'When the owner asked for it by name, name it in "wanted" with their words';
    const ground = quoted(answer.ground, words);
    const unsuited = ground ? fresh.filter(({ species }) => species && !suits(species, ground)) : [];
    const wrong = [
      ...clashesIn(elements).filter(({ id }) => elements.find((e) => e.id === id)!.plants!.some((p) => newHere(id, p.name))).map(({ text }) => `- [opposite needs in one bed] ${text}. Put them into different beds or replace one`),
      ...wrongLight(card, elements).filter(({ id, name }) => newHere(id, name)).map((w) => `- [light] ${w.id}: ${w.name} gets about ${Math.round(w.hours)} hours of sun in June here, which is "${w.has}". Take a species for this light or another place`),
      ...unsuited.filter(({ species }) => !wanted.has(species!.id)).map(({ e, species }) => `- [ground] ${e.id}: ${species!.id} does not suit the ground that the owner described. ${asked}`),
      ...answer.safeFor.flatMap((whom) => fresh.filter(({ p, species }) => species && !wanted.has(species.id) && poisonOf(p, whom) === "yes").map(({ e, species }) => `- [poisonous] ${e.id}: ${species!.id} is poisonous to ${whom}. Replace it with one that is not. ${asked}`)),
    ];

    const tell = sayIn(answer.language);
    const list = (names: string[]) => [...new Set(names)].join(", ");
    const missing = answer.missing.flatMap(({ asked: plant, instead }) => {
      const has = speciesOf(plant);
      if (has && !has.hidden && namesWholly(plant, has)) return [];
      const ids: string[] = instead?.toLowerCase().match(/[\p{L}\d-]+/gu) ?? [];
      const closest = plantable().find((s) => ids.includes(s.id))?.name[answer.language];
      return [tell(`Nie mamy na liście rośliny „${tidy(plant)}”.${closest ? ` Najbliższy gatunek z listy: ${closest}.` : ""}`, `The plant “${tidy(plant)}” is not on our list.${closest ? ` The closest species we have: ${closest}.` : ""}`)];
    });
    const strangers = list(planted.filter(({ e, p, species }) => e.existing && !species && !this.had(p)).map(({ p }) => p.name));
    const amounts = (all: Plant[]) => all.reduce((sum, p) => sum.set(p.name, (sum.get(p.name) ?? 0) + p.count), new Map<string, number>());
    const now = amounts(planted.map(({ p }) => p));
    const before = [...amounts(this.saved.flatMap((e) => e.plants ?? []))].map(([name, had]) => ({ name, had, has: now.get(name) ?? 0 }));
    const gone = list(before.filter((p) => !p.has).map((p) => p.name));
    const fewer = list(before.filter((p) => p.has && p.has < p.had).map((p) => `${p.name} (${p.had} → ${p.has})`));
    const lost = isQuoted(answer.takenOut ?? "", words) ? [] : before.filter((p) => p.has < p.had).map((p) => `- [lost plants] the garden had ${p.had} x ${p.name}, and your layout has ${p.has}. Bring them back. Only when the owner's words ask to take them out, or need their place, copy those words into "takenOut"`);
    const notes = [
      ...missing,
      ...(gone ? [tell(`Nie ma już w ogrodzie: ${gone}.`, `No longer in the garden: ${gone}.`)] : []),
      ...(fewer ? [tell(`Mniej niż wcześniej: ${fewer}.`, `Fewer than before: ${fewer}.`)] : []),
      ...(strangers ? [tell(`Narysowane jako rośliny, które już tu rosną, ale nie ma ich na naszej liście: ${strangers}.`, `Drawn as plants that already grow here, but they are not on our list: ${strangers}.`)] : []),
      ...(left.length ? [tell(`Pominięto rośliny, których nie można było posadzić: ${list(left)}.`, `Left out, because they could not be planted: ${list(left)}.`)] : []),
      ...(unsuited.length ? [tell(`Do opisanej gleby nie pasują: ${list(unsuited.map(({ p }) => p.name))}.`, `Not suited to the ground you described: ${list(unsuited.map(({ p }) => p.name))}.`)] : []),
      ...(!ground && fresh.length ? [tell("Nie wiem, jaka jest tu gleba, więc przed zakupem roślin sprawdź jej rodzaj, odczyn i wilgotność.", "I do not know the soil here, so check its type, pH and moisture before you buy plants.")] : []),
    ].join(" ").slice(0, MAX_NOTES);
    return { wrong, lost, notes };
  }
}

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
/** The model may only copy the person's words. What it cannot quote is a guess. */
const isQuoted = (quote: string, words: string) => plain(quote).length >= 3 && plain(words).includes(plain(quote));
function quoted(ground: WordsAnswer["ground"], words: string): Ground | null {
  if (!ground || !isQuoted(ground.words, words)) return null;
  return ground.soil.length || ground.ph.length || ground.moisture.length ? ground : null;
}
