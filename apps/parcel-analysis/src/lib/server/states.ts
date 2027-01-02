import { createHash } from "node:crypto";
import { gardenZoning } from "../agent/zoning";
import { withUser } from "../card";
import { knownSpecies } from "../garden/catalogue";
import { knownPieces } from "../garden/pieces/known";
import { named } from "../names";
import type { Project } from "../project";
import { checkLayout } from "../rules/check";
import { plotsOf, SiteRefused } from "../site";
import type { Skill } from "../skills";
import type { ParcelCard } from "../types";
import { cardFrom, contentOf, type SavedPlot } from "./cards";
import { savedPlot } from "./service";

/** The variant that breaks the fewest rules. Rules to verify do not count. */
export interface Checked {
  variant: number;
  fails: number;
  /** The first broken rule. Empty when none is. */
  rule: string;
  detail: string;
  elements: string[];
}

/** Lists are asked for often. After one that took too long the next question goes on from here. */
const checked = new Map<string, Checked | null>();
const KEPT = 5_000;

/** Lets the requests of other people in between two pieces of long work. */
export const pause = () => new Promise<void>((done) => setImmediate(done));

/** Only the saved data: a list must not ask the public services. Null when a plot has none. */
export async function savedPlots(project: Project): Promise<SavedPlot[] | null> {
  const plots = await Promise.all(plotsOf(project).map(savedPlot));
  return plots.every((plot) => plot !== null) ? plots : null;
}

/** Null when the plots do not make one site any more. */
export function savedCard(plots: SavedPlot[]): ParcelCard | null {
  try {
    return cardFrom(...plots);
  } catch (error) {
    if (error instanceof SiteRefused) return null;
    throw error;
  }
}

async function best(project: Project, card: ParcelCard, skill: Skill): Promise<Checked | null> {
  let least: Checked | null = null;
  for (const [variant, { layout }] of project.variants.entries()) {
    if (variant) await pause();
    const fails = checkLayout(card, gardenZoning(project.zoning, card), skill.rules, project.assumptions, layout, project.brief).results.filter(({ status }) => status === "fail");
    const [first] = fails;
    if (!least || fails.length < least.fails) least = { variant, fails: fails.length, rule: first ? named(first.title) : "", detail: first?.detail ?? "", elements: first?.elements ?? [] };
    if (!first) break;
  }
  return least;
}

/** The same check for the desk of the hub and for the list of projects, so that their numbers agree. */
export function checksOf(skills: Skill[]) {
  const rules = createHash("sha256").update(JSON.stringify([skills, knownSpecies(), knownPieces()])).digest("base64");
  return {
    /** Null when nothing can say whether the rules are kept. */
    async of(project: Project, savedAt: string, saved?: SavedPlot[] | null) {
      const skill = skills.find(({ id }) => id === project.skillId);
      if (!skill || !project.variants.length || (!project.zoning && skill.rules.use !== "garden")) return null;
      const plots = saved === undefined ? await savedPlots(project) : saved;
      if (!plots) return null;
      const key = [project.parcelId, savedAt, project.version, rules, contentOf(plots)].join(" ");
      return {
        /** Undefined when it is not counted yet. */
        known: () => checked.get(key),
        async make(): Promise<Checked | null> {
          const before = checked.get(key);
          if (before !== undefined) return before;
          await pause();
          const card = savedCard(plots);
          const made = card && (await best(project, withUser(card, project), skill));
          checked.set(key, made);
          if (checked.size > KEPT) checked.delete(checked.keys().next().value!);
          return made;
        },
      };
    },
  };
}
