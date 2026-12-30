import { inLanguage } from "language/server";
import { isCertain, knownSpecies, type Species, speciesIn, speciesOf } from "../garden/catalogue";
import { speciesLine } from "../garden/needs";
import { plantList } from "../garden/plants";
import type { Project } from "../project";
import { replyLanguage } from "../textLanguage";

const ABOUT = /(?<!\p{L})(?:ro[śs]lin|kwiat|krzew|drzew|ogr[óo]d|traw|bylin|truj|toksy|gleb|plant|flower|shrub|tree|garden|grass|perennial|poison|toxic|soil|prun)/iu;
/** The long texts of more would only make the prompt slow. */
const MOST_IN_DETAIL = 20;

const line = (s: Species) => `${speciesLine(s)}, ${s.care?.hardiness == null ? "hardiness not known" : `survives ${s.care.hardiness} °C`}${s.hidden ? ", no longer offered" : ""}`;

function details(s: Species, language: "pl" | "en"): string[] {
  const { feeding, pruning, poisonous } = s.care ?? {};
  return ([["feeding", feeding], ["pruning", pruning], ["poison", poisonous?.note]] as const).flatMap(([title, text]) => (text ? [`- ${s.id}, ${title}: ${text[language]}`] : []));
}

/** What the chat may say about plants and their care. Empty when the message has nothing to do with them. */
export function plantFacts(project: Project, selected: number, text: string): string {
  const named = speciesIn(text);
  if (project.skillId !== "garden" && !named.length && !ABOUT.test(text)) return "";
  const planted = plantList((project.variants[selected]?.layout.elements ?? []).map((e) => ({ ...e, existing: false })));
  const here = [...new Set(planted.flatMap((p) => speciesOf(p) ?? []))];
  const language = replyLanguage(text);
  return inLanguage(language, () => [
    planted.length && `Plants in the open layout:\n${planted.map((p) => { const s = speciesOf(p); return `- ${p.count} x ${p.name} (${!s ? "no data about this plant" : isCertain(p) ? s.id : `perhaps ${s.id}, but known only by this name, so never call it safe or harmless`}) in: ${p.places.join(", ")}`; }).join("\n")}`,
    `Species that the planner knows. Only these can be planted, except those no longer offered:\n${knownSpecies().filter((s) => !s.hidden || here.includes(s) || named.includes(s)).map(line).join("\n")}`,
    `Care:\n${(named.length ? named : here).slice(0, MOST_IN_DETAIL).flatMap((s) => details(s, language)).join("\n") || "- nothing more is known"}`,
  ].filter(Boolean).join("\n"));
}
