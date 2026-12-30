import { type Both, inSpoken, say } from "language";
import type { LayoutElement } from "../types";
import { type Care, type Species, speciesOf } from "./catalogue";

export type Ground = Partial<Pick<Care, "soil" | "ph" | "moisture">>;

const apart = <T>(a: T[] | null | undefined, b: T[] | null | undefined): boolean => !!a?.length && !!b?.length && !a.some((x) => b.includes(x));
/** Neighbouring degrees get along, such as dry and medium. What is not known is never opposite. */
const opposite = <T>(a: T[] | null | undefined, b: T[] | null | undefined, one: T, other: T) =>
  apart(a, b) && ((a!.includes(one) && b!.includes(other)) || (a!.includes(other) && b!.includes(one)));

const NEEDS: Record<"light" | keyof Ground, Both> = {
  light: { pl: "światło", en: "light" }, soil: { pl: "gleba", en: "soil" }, ph: { pl: "odczyn gleby", en: "soil pH" }, moisture: { pl: "wilgotność", en: "moisture" },
};

function against(a: Ground, b: Ground): (keyof Ground)[] {
  return [
    ...(apart(a.soil, b.soil) ? ["soil" as const] : []),
    ...(opposite(a.ph, b.ph, "acid", "neutral") || opposite(a.ph, b.ph, "acid", "alkaline") ? ["ph" as const] : []),
    ...(opposite(a.moisture, b.moisture, "dry", "wet") ? ["moisture" as const] : []),
  ];
}

export const suits = (species: Species, ground: Ground): boolean => !against(species.care ?? {}, ground).length;

export interface Clash {
  id: string;
  text: string;
}

/** Plants of one bed that no place can suit together. */
export function clashesIn(elements: LayoutElement[]): Clash[] {
  return elements.filter((e) => (e.kind === "bed" || e.kind === "hedge") && !e.existing && (e.plants?.length ?? 0) > 1).flatMap((e) => {
    const known = e.plants!.flatMap((p) => { const species = speciesOf(p); return species ? [{ name: p.name, species }] : []; });
    return known.flatMap((a, i) => known.slice(i + 1).flatMap((b): Clash[] => {
      const needs = [...(apart(a.species.light, b.species.light) ? ["light" as const] : []), ...against(a.species.care ?? {}, b.species.care ?? {})];
      const list = needs.map((n) => inSpoken(NEEDS[n])).join(", ");
      return needs.length ? [{ id: e.id, text: say(`${e.label}: ${a.name} i ${b.name} (${list})`, `${e.label}: ${a.name} and ${b.name} (${list})`) }] : [];
    }));
  });
}

const known = (values: string[] | null | undefined) => values?.join("/") || "not known";
const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
const WARNING = { yes: "YES", no: "no", disputed: "SOURCES DISAGREE", unknown: "NOT KNOWN" } as const;

/** One Species for a model: what it needs to choose and to answer, without the long texts. */
export function speciesLine(s: Species): string {
  const { care } = s;
  const { people, pets } = care?.poisonous ?? { people: "unknown", pets: "unknown" };
  return `- ${tidy(s.id)}: ${tidy(s.name.pl)} / ${tidy(s.name.en)}, ${s.form}, ${s.spread} x ${s.height} m, light ${s.light.join("/")}, soil ${known(care?.soil)}, pH ${known(care?.ph)}, moisture ${known(care?.moisture)}, ${s.evergreen ? "evergreen, " : ""}${s.bloom ? `flowers in months ${s.bloom[0]}-${s.bloom[1]}, ` : ""}poisonous to people: ${WARNING[people]}, to pets: ${WARNING[pets]}`;
}
