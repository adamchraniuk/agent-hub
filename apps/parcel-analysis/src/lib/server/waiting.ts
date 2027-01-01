import { createHash } from "node:crypto";
import { say } from "language";
import { gardenZoning } from "../agent/zoning";
import { withUser } from "../card";
import { knownSpecies } from "../garden/catalogue";
import { knownPieces } from "../garden/pieces/known";
import { named, variantName } from "../names";
import { plotNumbers } from "../parcelId";
import type { Project } from "../project";
import { checkLayout } from "../rules/check";
import { forOtherPlots, plotsOf, SiteRefused } from "../site";
import { loadSkills, type Skill } from "../skills";
import type { ParcelCard } from "../types";
import { cardFrom, contentOf, type SavedPlot } from "./cards";
import { Busy } from "./gate";
import { owner } from "./owner";
import { savedPlot } from "./service";
import { store, withCatalogue } from "./store";

/** The hub waits 3 s for the whole answer. */
const MOST_MS = 2_000;

export interface WaitingPlot {
  id: string;
  kind: "plot";
  title: string;
  company: string;
  detail: string;
  amount: string;
  action: string;
  many: number;
  since: string;
  plot: string;
  variant: number;
}
interface Broken { variant: number; fails: number; first: string }

/** The desk asks often, and after a check that took too long the next question goes on from here. */
const checked = new Map<string, Broken | null>();
const KEPT = 5_000;

function savedCard(project: Project, plots: SavedPlot[]): ParcelCard | null {
  try {
    return withUser(cardFrom(...plots), project);
  } catch (error) {
    if (error instanceof SiteRefused) return null;
    throw error;
  }
}

/** The variant with the fewest broken rules, or null when one breaks none. Rules to verify do not count. */
function leastBroken(project: Project, card: ParcelCard, skill: Skill): Broken | null {
  let least: Broken | null = null;
  for (const [variant, { layout }] of project.variants.entries()) {
    const fails = checkLayout(card, gardenZoning(project.zoning, card), skill.rules, project.assumptions, layout, project.brief).results.filter(({ status }) => status === "fail");
    if (!fails.length) return null;
    if (!least || fails.length < least.fails) least = { variant, fails: fails.length, first: named(fails[0]!.title) };
  }
  return least;
}

/** The projects of this person in which every variant breaks a rule and nobody has decided yet. A decision made for other plots does not count. */
export const waitingPlots = (): Promise<WaitingPlot[]> => withCatalogue(async () => {
  const end = performance.now() + MOST_MS;
  const skills = await loadSkills();
  const rules = createHash("sha256").update(JSON.stringify([skills, knownSpecies(), knownPieces()])).digest("base64");
  const found: { project: Project; savedAt: string; broken: Broken }[] = [];
  for (const { project, savedAt } of await store().designed(owner())) {
    const skill = skills.find(({ id }) => id === project.skillId);
    if (!skill || (!project.zoning && skill.rules.use !== "garden") || (project.decision && !forOtherPlots(project))) continue;
    // Only the saved data: a question from the desk must not ask the public services.
    const plots = await Promise.all(plotsOf(project).map(savedPlot));
    if (!plots.every((plot) => plot !== null)) continue;
    const key = [project.parcelId, savedAt, project.version, rules, contentOf(plots)].join(" ");
    if (!checked.has(key)) {
      // Without an error the desk would show a part of the list as all of it.
      if (performance.now() > end) throw new Busy(say("Sprawdzanie projektów trwa za długo. Spróbuj ponownie.", "Checking the projects takes too long. Try again."));
      const card = savedCard(project, plots);
      checked.set(key, card && leastBroken(project, card, skill));
      if (checked.size > KEPT) checked.delete(checked.keys().next().value!);
    }
    const broken = checked.get(key);
    if (broken) found.push({ project, savedAt, broken });
  }
  const numbers = plotNumbers(found.flatMap(({ project }) => plotsOf(project)));
  return found.map(({ project, savedAt, broken: { variant, fails, first } }): WaitingPlot => {
    const own = numbers.splice(0, plotsOf(project).length);
    const name = variantName(project.variants[variant]!.layout.name, skills);
    return {
      id: project.parcelId, kind: "plot", plot: project.parcelId, variant, company: "", amount: "", many: 1, since: savedAt,
      title: own.length > 1 ? say(`Złamane zasady: działki ${own.join(", ")}`, `Broken rules: plots ${own.join(", ")}`) : say(`Złamane zasady: działka ${own[0]}`, `Broken rules: plot ${own[0]}`),
      detail: fails > 1 ? say(`Najlepszy wariant „${name}”, złamane zasady: ${fails}. Pierwsza: „${first}”`, `The best variant “${name}”, broken rules: ${fails}. The first: “${first}”`)
        : say(`Najlepszy wariant „${name}”, złamana zasada: „${first}”`, `The best variant “${name}”, broken rule: “${first}”`),
      action: say("Popraw układ", "Correct the layout"),
    };
  });
});
