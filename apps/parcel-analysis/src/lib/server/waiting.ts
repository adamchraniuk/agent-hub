import { say } from "language";
import { variantName } from "../names";
import { plotNumbers } from "../parcelId";
import type { Project } from "../project";
import { isWaiting } from "../projectList";
import { plotsOf } from "../site";
import { loadSkills } from "../skills";
import { owner } from "./owner";
import { certain, counted } from "./projects";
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
  /** What it is of the matters of the agent: one. */
  matters: [string];
}

/** `counting`: some projects are not counted yet, so nothing is told about the others, and the hub asks again. */
export interface WaitingPlots {
  things: WaitingPlot[];
  /** For the number at the app in the hub. */
  matters?: number;
  counting?: true;
}

export const waitingPlots = (): Promise<WaitingPlots> => withCatalogue(async () => {
  const end = performance.now() + MOST_MS;
  const skills = await loadSkills();
  const checks = checksOf(skills);
  const found: { project: Project; savedAt: string; broken: Checked }[] = [];
  let made = 0;
  for (const { project, savedAt } of await store().designed(owner())) {
    if (certain(project)) continue;
    const check = await checks.of(project, savedAt);
    if (check && check.known() === undefined) {
      if (made && performance.now() > end) return { things: [], counting: true };
      made++;
    }
    const broken = (await check?.make()) ?? null;
    if (broken && isWaiting(counted(project, broken))) found.push({ project, savedAt, broken });
  }
  const numbers = plotNumbers(found.flatMap(({ project }) => plotsOf(project)));
  const things = found.map(({ project, savedAt, broken: { variant, fails, rule: first } }): WaitingPlot => {
    const own = numbers.splice(0, plotsOf(project).length);
    const name = variantName(project.variants[variant]!.layout.name, skills);
    return {
      id: project.parcelId, kind: "plot", plot: project.parcelId, matters: [project.parcelId], variant, company: "", amount: "", many: 1, since: savedAt,
      title: own.length > 1 ? say(`Złamane zasady: działki ${own.join(", ")}`, `Broken rules: plots ${own.join(", ")}`) : say(`Złamane zasady: działka ${own[0]}`, `Broken rules: plot ${own[0]}`),
      detail: fails > 1 ? say(`Najlepszy wariant „${name}”, złamane zasady: ${fails}. Pierwsza: „${first}”`, `The best variant “${name}”, broken rules: ${fails}. The first: “${first}”`)
        : say(`Najlepszy wariant „${name}”, złamana zasada: „${first}”`, `The best variant “${name}”, broken rule: “${first}”`),
      action: say("Popraw układ", "Correct the layout"),
    };
  });
  return { things, matters: things.length };
});
