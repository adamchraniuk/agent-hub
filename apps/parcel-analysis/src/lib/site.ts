import { say } from "language";
import { buildCard, mainPlan, originOf, readingFor, ROAD_USE, sitePlot } from "./card";
import { join, type Joined, LEAST_SHARED, sharedLength } from "./geo/join";
import { area, bounds, overlapArea, type Point, type Polygon } from "./geo/polygon";
import { largestRectangle } from "./geo/measure";
import { translate } from "./geo/projection";
import { named } from "./names";
import { plotNumbers } from "./parcelId";
import type { Project } from "./project";
import { areaName, generalAreas, largestZone, planAreas } from "./zoneAreas";
import type { Note, ParcelCard, ParcelSources, PlanReading } from "./types";

export const MAX_PLOTS = 6;
/** Metres. An element is at most 500 m long, and a photo of a larger place is not sharp enough for a garden. */
const LONGEST_SITE = 400;

/** The plots do not make one site. The message says why. */
export class SiteRefused extends Error {
  /** `between`: the plot that has to join too before these can. */
  constructor(message: string, readonly between?: string) { super(message); }
}

export interface SitePart {
  sources: ParcelSources;
  fromFixture: boolean;
  reading: PlanReading | null;
}

export const plotsOf = ({ parcelId, plots }: Pick<Project, "parcelId" | "plots">): string[] => (plots?.length ? plots : [parcelId]);

export const ONE_SITE = () => say("Działki są liczone jako jeden teren inwestycji. Nie sprawdzono, czyje są.", "The plots count as one building site. Who owns them was not checked.");

/** Says which plots of the project are not on the card, because the site cannot be put together any more. Empty when all are. */
export function missingPlots(card: Pick<ParcelCard, "plots">, project: Pick<Project, "parcelId" | "plots">): string {
  const missing = plotsOf(project).filter((id) => !card.plots.some((p) => p.id === id));
  return missing.length ? say(`UWAGA: terenu nie da się już złożyć z zapisanych działek. Rysunek i wyniki dotyczą tylko działki ${card.plots.map((p) => p.id).join(", ")}. Brakuje: ${missing.join(", ")}.`, `WARNING: the site cannot be put together from its saved plots any more. The drawing and the results are only about plot ${card.plots.map((p) => p.id).join(", ")}. Missing: ${missing.join(", ")}.`) : "";
}

/** Whether the decision was made when the site had other plots. */
export const forOtherPlots = (project: Pick<Project, "parcelId" | "plots" | "decision">) =>
  project.decision !== null && plotsOf({ parcelId: project.parcelId, plots: project.decision.plots }).toSorted().join() !== plotsOf(project).toSorted().join();
export const OTHER_PLOTS = () => say("Decyzja została podjęta dla innego zestawu działek.", "The decision was made for another set of plots.");

/** A place inside the plot for its number. */
export const insideOf = (polygon: Polygon): Point => { const { x, y } = largestRectangle(polygon); return [x, y]; };

/** What is added to the names of files about several plots. */
export const morePlots = (card: Pick<ParcelCard, "plots">) => (card.plots.length > 1 ? `+${card.plots.length - 1}` : "");

export function siteTitle(ids: string[]): string {
  if (ids.length === 1) return say(`Działka ${ids[0]}`, `Plot ${ids[0]}`);
  const numbers = plotNumbers(ids).join(", ");
  return say(`Teren: działki ${numbers}`, `Site: plots ${numbers}`);
}

/** Which plans or zones differ between the plots. Roads do not count, because nothing is built on them. */
export const mixedPlots = (card: Pick<ParcelCard, "plots" | "localPlan">): { plan: boolean; general: boolean } => ({ plan: planAreas(card).length > 1, general: generalAreas(card).length > 1 });

/** The plan and the zone of each plot, in the order of the plots. */
export const plotZones = ({ plots }: Pick<ParcelCard, "plots">): string[] => plots.map((p) => [
  p.plan ? say(`plan ${p.plan}, strefa ${p.zone || "nieznana"}`, `plan ${p.plan}, zone ${p.zone || "unknown"}`) : say("bez planu miejscowego", "no local plan"),
  p.general && `${say("plan ogólny", "general plan")} ${p.general.zone}`,
].filter(Boolean).join(", "));

export function zonesText(card: Pick<ParcelCard, "plots">): string {
  const numbers = plotNumbers(card.plots.map((p) => p.id));
  return plotZones(card).map((zone, i) => `${numbers[i]}: ${zone}`).join("; ");
}

const only = <T,>(items: T[], key: (item: T) => string): T[] => [...new Map(items.toReversed().map((item) => [key(item), item])).values()].toReversed();
const placeKey = (polygon: Polygon) => polygon[0]!.slice(0, 3).map((p) => p.map((v) => v.toFixed(2)).join(" ")).join(",");

function refusal(parts: SitePart[], apart: string, rest: string[], distance: number): SiteRefused {
  const [number, ...others] = plotNumbers([apart, ...rest]);
  const outline = (id: string) => parts.find((p) => p.sources.id === id)!.sources.polygon;
  const members = new Set(parts.map((p) => p.sources.id));
  const between = parts.flatMap((p) => p.sources.neighbours)
    .find((n) => !members.has(n.id) && sharedLength(outline(apart), n.polygon) >= LEAST_SHARED && rest.some((id) => sharedLength(outline(id), n.polygon) >= LEAST_SHARED));
  const pair = say(`Działki ${number} nie da się połączyć z ${others.join(", ")}: `, `Plot ${number} cannot be joined with ${others.join(", ")}: `);
  if (distance <= 0.05) return new SiteRefused(pair + say("stykają się tylko narożnikiem.", "they touch only at a corner."));
  const road = between && overlapArea(parts.flatMap((p) => p.sources.landUse).filter((u) => ROAD_USE.test(u.code)).map((u) => u.polygon), [between.polygon]) > area(between.polygon) / 2;
  const [name] = between ? plotNumbers([between.id, ...members]) : [];
  return new SiteRefused(pair + (road ? say(`rozdziela je droga, działka ${name}.`, `a road separates them, plot ${name}.`) : name ? say(`leży między nimi działka ${name}. Jeśli też należy do terenu, dodaj ją najpierw.`, `plot ${name} lies between them. If it belongs to the site too, add it first.`)
    : say("nie mają wspólnej granicy.", "they share no boundary.")), road ? undefined : between?.id);
}

export interface SiteSources {
  sources: ParcelSources;
  reading: PlanReading | null;
  origin: Point;
  joined: Joined;
}

/** The data of several plots as if it was of one, in the coordinates of the main plot. */
export function joinSources(parts: SitePart[]): SiteSources {
  const all = parts.map((p) => p.sources);
  const main = all[0]!;
  const crs = main.crs ?? "EPSG:2179";
  const numbers = plotNumbers(all.map((s) => s.id));
  if (all.some((s) => (s.crs ?? "EPSG:2179") !== crs)) throw new SiteRefused(say("Działki leżą w różnych strefach układu współrzędnych, więc nie można ich połączyć.", "The plots lie in different zones of the survey system, so they cannot be joined."));
  const box = bounds(all.flatMap((s) => s.polygon[0]!));
  if (Math.max(box.maxX - box.minX, box.maxY - box.minY) > LONGEST_SITE) throw new SiteRefused(say(`Teren może mieć najwyżej ${LONGEST_SITE} m długości.`, `A site can be at most ${LONGEST_SITE} m long.`));
  const origin = originOf(main.polygon);
  const joined = join(all.map((s) => ({ id: s.id, polygon: translate(s.polygon, [-origin[0], -origin[1]]) })));
  if ("apart" in joined) throw refusal(parts, joined.apart, joined.rest, joined.distance);

  const areas = all.map((s) => area(s.polygon));
  const total = areas.reduce((sum, a) => sum + a, 0);
  /** The same thing seen from several plots, with its share of the whole site. */
  const weighed = <T extends { share: number }>(of: (s: ParcelSources) => T[], key: (item: T) => string): T[] => {
    const found = new Map<string, T>();
    all.forEach((s, i) => of(s).forEach((item) => found.set(key(item), { ...(found.get(key(item)) ?? item), share: (found.get(key(item))?.share ?? 0) + (item.share * areas[i]!) / total })));
    return [...found.values()];
  };
  const members = new Set(all.map((s) => s.id));
  const failed = [...new Set(all.flatMap((s) => s.failures.map((f) => f.source)))];
  const sources: ParcelSources = {
    ...main, crs, polygon: translate(joined.polygon, origin),
    fetchedAt: all.map((s) => s.fetchedAt).toSorted()[0]!,
    region: [...new Set(all.map((s) => s.region))].join(", "), commune: [...new Set(all.map((s) => s.commune ?? ""))].filter(Boolean).join(", "),
    registeredArea: all.every((s) => s.registeredArea) ? all.reduce((sum, s) => sum + s.registeredArea!, 0) : null,
    unavailable: [...new Set(all.flatMap((s) => s.unavailable ?? []))],
    neighbours: only(all.flatMap((s) => s.neighbours).filter((n) => !members.has(n.id)), (n) => `${n.id} ${placeKey(n.polygon)}`),
    buildings: only(all.flatMap((s) => s.buildings), (b) => `${b.id} ${placeKey(b.polygon)}`),
    landUse: only(all.flatMap((s) => s.landUse), (u) => `${u.code} ${placeKey(u.polygon)}`),
    zones: only(all.flatMap((s) => s.zones), (z) => `${z.plan} ${z.symbol} ${placeKey(z.polygon)}`),
    buildingLines: only(all.flatMap((s) => s.buildingLines), (l) => JSON.stringify(l)),
    localPlans: weighed((s) => s.localPlans, (p) => p.id).map((plan) => ({ ...plan, drawings: all.flatMap((s) => s.localPlans).find((p) => p.id === plan.id && p.drawings)?.drawings })),
    generalPlan: weighed((s) => (s.generalPlan ? [s.generalPlan] : []), (g) => g.zone).toSorted((a, b) => b.share - a.share)[0] ?? null,
    heights: all.flatMap((s) => s.heights),
    failures: failed.map((source) => ({ source, message: all.flatMap((s, i) => s.failures.filter((f) => f.source === source).map((f) => `${numbers[i]}: ${named(f.message)}`)).join("; ") })),
  };

  const act = mainPlan(sources);
  const readings = parts.flatMap((p, i) => { const read = readingFor(act, p.reading); return read ? [{ read, area: areas[i]! }] : []; });
  const known = readings.reduce((sum, r) => sum + r.area, 0);
  const symbols = [...new Set(readings.flatMap((r) => r.read.zones.map((z) => z.symbol)))];
  const reading = readings.length ? {
    plan: act!.id, inResolution: readings.every((r) => r.read.inResolution),
    zones: symbols.map((symbol) => ({ symbol, share: readings.reduce((sum, r) => sum + r.read.zones.filter((z) => z.symbol === symbol).reduce((all, z) => all + z.share, 0) * r.area, 0) / known })),
    lines: readings.flatMap((r) => r.read.lines),
  } : null;
  return { sources, reading, origin, joined };
}

/** The card of plots that a person treats as one site. The main plot comes first. */
export function buildSiteCard(parts: SitePart[]): ParcelCard {
  if (parts.length === 1) return buildCard(parts[0]!.sources, parts[0]!.fromFixture, parts[0]!.reading);
  const { sources, reading, origin, joined } = joinSources(parts);
  const card = buildCard(sources, parts.every((p) => p.fromFixture), reading, origin);
  const plots = parts.map((p) => sitePlot(buildCard(p.sources, p.fromFixture, p.reading, origin)));
  const numbers = plotNumbers(plots.map((p) => p.id));
  const { localPlan } = card;
  const split = plots.some((p) => p.plan === localPlan?.plan && p.zoneShare !== undefined);
  const site: ParcelCard = {
    ...card, ...(localPlan && { localPlan: { ...localPlan, zone: largestZone(plots, localPlan.plan) || localPlan.zone, ...(!split && { zoneShare: undefined }) } }), polygon: joined.polygon, plots, joins: joined.lines,
  };
  const n = (v: number) => v.toFixed(1);
  const gaps: Note[] = [{ id: "one-site", title: "Kilka działek jako jeden teren", detail: say(`Liczę działki ${numbers.join(", ")} jako jeden teren inwestycji. Nie sprawdzam, czyje są. Potrzebne jest prawo do wszystkich i jedno pozwolenie.`, `Plots ${numbers.join(", ")} count as one building site. Who owns them is not checked. You need the right to all of them and one permit.`) }];
  const gap = (id: string, title: string, detail: string) => gaps.push({ id, title, detail });
  const mixed = mixedPlots(site);
  if (mixed.plan || mixed.general) gap("plots-differ", "Działki mają różne plany lub strefy", say(`${zonesText(site)}. Limity liczę osobno dla każdej strefy. Sądy liczą je różnie, więc potwierdź to w urzędzie.`, `${zonesText(site)}. The limits are counted for each zone separately. Courts do it in different ways, so confirm it at the office.`));
  const withoutPlan = planAreas(site).filter((a) => !a.plan);
  if (localPlan && withoutPlan.length) gap("part-without-plan", "Część terenu nie ma planu miejscowego", say(`${withoutPlan.map((a) => areaName(site, a)).join(", ")}. Dla tej części potrzebna jest decyzja o warunkach zabudowy, a jej limity są założeniem z planu ogólnego.`, `${withoutPlan.map((a) => areaName(site, a)).join(", ")}. This part needs a planning decision, and its limits are an assumption from the general plan.`));
  if (new Set(plots.map((p) => p.id.slice(0, 6))).size > 1) gap("municipalities", "Działki leżą w różnych gminach", say("Każda gmina ma własne plany i własny urząd.", "Each municipality has its own plans and its own office."));
  const roads = plots.flatMap((p, i) => (p.road ? [numbers[i]!] : []));
  if (roads.length) gap("road-in-site", "Część terenu to droga w ewidencji", say(`Działka ${roads.join(", ")}. Sprawdź, czy należy do terenu i czy wlicza się do jego powierzchni. Niczego na niej nie zabudowuj.`, `Plot ${roads.join(", ")}. Check that it belongs to the site and counts towards its area. Build nothing on it.`));
  if (joined.overlap > 1) gap("plots-overlap", "Obrysy działek nachodzą na siebie", say(`Według rejestru wspólne jest ${n(joined.overlap)} m². Powierzchnię terenu liczę bez powtórzeń.`, `By the register they have ${n(joined.overlap)} m² in common. The area of the site counts it once.`));
  if (joined.closed > 0.01) gap("sliver", "Szczelina między działkami", say(`Obrysy z rejestru zostawiają ${n(joined.closed)} m² przerwy. Wliczam ją do terenu.`, `The outlines of the register leave a gap of ${n(joined.closed)} m². It counts as part of the site.`));
  const unknownArea = plots.flatMap((p, i) => (p.registeredArea ? [] : [numbers[i]!]));
  return {
    ...site,
    gaps: [...gaps, ...card.gaps.filter((g) => split || g.id !== "mixed-zones").map((g) => (g.id === "registered-area" ? { ...g, detail: `${g.detail} (${unknownArea.join(", ")})` } : g))],
  };
}
