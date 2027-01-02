import { say } from "language";
import { variantName } from "../names";
import { plotNumbers } from "../parcelId";
import type { Project } from "../project";
import { forOtherPlots, plotsOf } from "../site";
import { loadSkills } from "../skills";
import { Busy } from "./gate";
import { owner } from "./owner";
import { type Checked, checksOf } from "./states";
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

/** The projects of this person in which every variant breaks a rule and nobody has decided yet. A decision made for other plots does not count. */
export const waitingPlots = (): Promise<WaitingPlot[]> => withCatalogue(async () => {
  const end = performance.now() + MOST_MS;
  const skills = await loadSkills();
  const checks = checksOf(skills);
  const found: { project: Project; savedAt: string; broken: Checked }[] = [];
  for (const { project, savedAt } of await store().designed(owner())) {
    if (project.decision && !forOtherPlots(project)) continue;
    const check = await checks.of(project, savedAt);
    if (!check) continue;
    // Without an error the desk would show a part of the list as all of it.
    if (check.known() === undefined && performance.now() > end) throw new Busy(say("Sprawdzanie projektów trwa za długo. Spróbuj ponownie.", "Checking the projects takes too long. Try again."));
    const checked = await check.make();
    if (checked?.fails) found.push({ project, savedAt, broken: checked });
  }
  const numbers = plotNumbers(found.flatMap(({ project }) => plotsOf(project)));
  return found.map(({ project, savedAt, broken: { variant, fails, rule: first } }): WaitingPlot => {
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
