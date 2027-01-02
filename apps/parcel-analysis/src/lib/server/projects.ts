import { lowFirst } from "../garden/order";
import type { Polygon, Ring } from "../geo/polygon";
import { simplified } from "../geo/simplified";
import type { CountedStates, Ground, ListedProject, ListedState, Shape } from "../projectList";
import type { Project } from "../project";
import { shapeOf } from "../rules/check";
import { forOtherPlots, plotsOf } from "../site";
import { loadSkills } from "../skills";
import type { LayoutElement } from "../types";
import { contentOf, type SavedPlot } from "./cards";
import { owner } from "./owner";
import { type Checked, checksOf, pause, savedCard, savedPlots } from "./states";
import { store, withCatalogue } from "./store";

/** One answer of the states may take this long. The screen asks again for the rest. */
const MOST_MS = 500;
/** Metres. */
const EXACT = 0.2;

const light = (ring: Ring): Ring => simplified(ring, EXACT).map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
const outer = (polygon: Polygon) => light(polygon[0]!);

type Place = Pick<ListedProject, "commune" | "area" | "ground">;
const places = new Map<string, Place>();
const KEPT = 2_000;
const NOWHERE: Place = { commune: "", area: null, ground: null };

function placeOf(plots: SavedPlot[] | null): Place {
  if (!plots) return NOWHERE;
  const key = contentOf(plots);
  const before = places.get(key);
  if (before) return before;
  const card = savedCard(plots);
  const ground: Ground | null = card && {
    outline: card.polygon.map(light),
    parts: card.plots.length > 1 ? card.plots.map((p) => outer(p.polygon)) : [],
    near: card.neighbours.map((n) => outer(n.polygon)),
    houses: card.buildings.map((b) => outer(b.polygon)),
  };
  const place = card ? { commune: card.commune || card.region, area: card.measurements.area, ground } : NOWHERE;
  places.set(key, place);
  if (places.size > KEPT) places.delete(places.keys().next().value!);
  return place;
}

const inOrder = (project: Project, variant: number): LayoutElement[] => lowFirst(project.variants[variant]?.layout.elements ?? []);
const shapesOf = (project: Project, variant: number): Shape[] => inOrder(project, variant).map((e) => ({ kind: e.kind, ring: light(shapeOf(e)) }));

/** What is known without counting. */
export function certain(project: Project): ListedState | null {
  if (project.decision && !forOtherPlots(project)) return { kind: "decided", verdict: project.decision.verdict };
  return project.variants.length ? null : { kind: "empty" };
}
const decidedVariant = ({ decision, variants }: Project) => Math.max(0, variants.findIndex((v) => v.layout.name === decision?.variant));

export function counted(project: Project, checked: Checked | null): { state: ListedState; variant: number } {
  if (!checked) return { state: { kind: "unchecked" }, variant: 0 };
  const { variant, fails, rule, detail, elements } = checked;
  if (!fails) return { state: { kind: "kept" }, variant };
  const marked = inOrder(project, variant).flatMap((e, i) => (elements.includes(e.id) ? [i] : []));
  return { state: { kind: "broken", fails, rule, detail, marked }, variant };
}

/** Every project of this person. A state that is not counted yet says so, and `countedStates` gives it. */
export const listedProjects = (signal?: AbortSignal): Promise<ListedProject[]> => withCatalogue(async () => {
  const checks = checksOf(await loadSkills());
  const list: ListedProject[] = [];
  for (const { project, savedAt } of await store().all(owner())) {
    if (signal?.aborted) break;
    await pause();
    const plots = await savedPlots(project);
    const sure = certain(project);
    const check = sure ? null : await checks.of(project, savedAt, plots);
    const known = check?.known();
    const { state, variant } = sure ? { state: sure, variant: decidedVariant(project) } : check && known === undefined ? { state: { kind: "counting" } as const, variant: 0 } : counted(project, known ?? null);
    list.push({
      id: project.parcelId, version: project.version ?? "", name: project.name ?? "", plots: plotsOf(project), changed: savedAt,
      ...placeOf(plots), variant, shapes: shapesOf(project, variant), state, tasks: project.tasks,
    });
  }
  return list;
});

/** Counts for a while, the last saved first, and tells how many are left. */
export const countedStates = (signal?: AbortSignal): Promise<CountedStates> => withCatalogue(async () => {
  const end = performance.now() + MOST_MS;
  const checks = checksOf(await loadSkills());
  const answer: CountedStates = { states: [], left: 0 };
  let made = 0;
  for (const { project, savedAt } of await store().all(owner())) {
    if (signal?.aborted) break;
    if (certain(project)) continue;
    const check = await checks.of(project, savedAt);
    if (check && check.known() === undefined) {
      if (made && performance.now() > end) { answer.left++; continue; }
      await check.make();
      made++;
    }
    const { state, variant } = counted(project, check?.known() ?? null);
    answer.states.push({ id: project.parcelId, version: project.version ?? "", state, variant, ...(variant && { shapes: shapesOf(project, variant) }) });
  }
  return answer;
});
