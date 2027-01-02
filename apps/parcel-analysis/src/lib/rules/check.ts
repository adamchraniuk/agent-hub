import { type Both, say } from "language";
import { isAssumed, limitsNow, rateNeedsReview, zoningFromGeneralPlan } from "../agent/zoning";
import { cutByLines, plotArea, plotGround } from "../card";
import {
  area, areaOf, bounds, capsule, dist, distanceToSides, gap, intersect, overlapArea, type Point, type Polygon, pointInPolygon, pointToSegment, polygonDistance, rectangle, type Ring, type Segment, segmentDistance, segments, subtract, union,
} from "../geo/polygon";
import { type Line, lengthOf } from "../geo/ribbon";
import { decimal, KIND_NAMES, kindName } from "../names";
import type { Assumptions, Brief, Edge, ElementKind, Layout, LayoutElement, ParcelCard, SourceName, Wall, Zoning, ZoningKey } from "../types";
import { checkGarden } from "./garden";
import { mixedPlots, zonesText } from "../site";
import { areaName, generalAreas, planAreas, type ZoneArea, zoningOf } from "../zoneAreas";
import type { CompanyRule, SkillRules } from "./skillRules";

export type Level = "layout" | "law" | "plan" | "general-plan" | "company";
export type Status = "pass" | "fail" | "verify";

export interface RuleResult {
  id: string;
  level: Level;
  /** Kept in tasks, like the title. Show both with `named`. */
  source: string;
  title: string;
  status: Status;
  detail: string;
  elements: string[];
}

export interface Metrics {
  plotArea: number;
  footprint: number;
  coverage: number;
  floorAreaRatio: number;
  green: number;
  spaces: number;
  requiredSpaces: number | null;
  grossFloorArea: number;
  usableArea: number;
  garden?: { lawn: number; planted: number; paved: number; roofed: number };
}

export interface CheckResult {
  results: RuleResult[];
  metrics: Metrics;
  ok: boolean;
}

export const NOT_CHECKED: Both<string[]> = {
  pl: [
    "przepisy przeciwpożarowe (§ 283–285)",
    "nasłonecznienie i przesłanianie",
    "uzbrojenie terenu i przyłącza",
    "wymiary dróg manewrowych i łuki skrętu",
    "wyjątki z § 11 ust. 3 (budynek bliżej granicy lub przy granicy)",
    "miejsca postojowe dla osób z niepełnosprawnościami",
    "ochrona drzew, przyrody i zabytków",
    "pozostałe przepisy i ustalenia planu",
  ],
  en: [
    "fire regulations (§ 283–285)",
    "sunlight and shading",
    "utilities and connections",
    "sizes of manoeuvring lanes and turning curves",
    "exceptions in § 11 ust. 3 (a building closer to the boundary or on it)",
    "parking spaces for people with disabilities",
    "protection of trees, nature and monuments",
    "other regulations and rules of the plan",
  ],
};

const WALL_NAMES: Record<Wall, Both> = { front: { pl: "przednia", en: "front" }, right: { pl: "prawa", en: "right" }, back: { pl: "tylna", en: "back" }, left: { pl: "lewa", en: "left" } };
const WALLS: Wall[] = ["front", "right", "back", "left"];

const TOLERANCE = 0.01;
const TOUCH = 0.15;
/** A car needs this much shared edge to pass, so two elements that meet at a corner are not connected. */
const PASSAGE = 2.5;
/** A drive that meets a slanted road boundary touches it with one corner; the rest of its end is within this distance. */
const ROAD_GAP = 1.5;
const STEP = 0.1;
const CIRCLE: Point[] = Array.from({ length: 32 }, (_, i) => [Math.cos((i * Math.PI) / 16) / 2, Math.sin((i * Math.PI) / 16) / 2]);
export const m = (v: number) => `${decimal(v.toFixed(2))} m`;
export const sqm = (v: number) => `${decimal(v.toFixed(1))} m²`;
export const pct = (v: number) => `${decimal(v.toFixed(1))}%`;

export function shapeOf(e: LayoutElement): Ring {
  const outline = e.outline ?? (e.round ? CIRCLE : null);
  if (!outline) return rectangle(e.x, e.y, e.width, e.depth, e.rotation);
  const t = (e.rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(t), Math.sin(t)];
  return outline.map(([u, v]) => [e.x + u * e.width * cos - v * e.depth * sin, e.y + u * e.width * sin + v * e.depth * cos]);
}

/** The middle of a path in metres. Null for everything that is not drawn as a line. */
export function lineOf(e: LayoutElement): Line | null {
  return e.line ? { ...e.line, points: shapeOf({ ...e, outline: e.line.points }) } : null;
}

export function wallsOf(e: LayoutElement): { wall: Wall; segment: Segment; normal: Point; openings: boolean }[] {
  return segments(shapeOf(e)).map((segment, i) => {
    const [a, b] = segment;
    const length = dist(a, b) || 1;
    return { wall: WALLS[i]!, segment, normal: [(b[1] - a[1]) / length, -(b[0] - a[0]) / length], openings: (e.openings ?? []).includes(WALLS[i]!) };
  });
}

/** Distance from a wall to the boundary parts it faces. A boundary at right angles to the wall is not faced. */
function facingDistance(wall: { segment: Segment; normal: Point }, edges: Edge[]): number {
  return Math.min(
    Infinity,
    ...edges
      .filter(({ normal }) => normal[0] * wall.normal[0] + normal[1] * wall.normal[1] > 0.17)
      .map((edge) => segmentDistance(wall.segment, edge.segment)),
  );
}

/** Where the plan lets a building stand, before distances to the boundary. With `allowed`, only zones that allow it. */
export function planArea(card: ParcelCard, allowed?: string[]): Polygon[] {
  const zones = card.zones.filter((z) => !z.road);
  const open = allowed ? zones.filter((z) => symbolAllows(z.symbol, allowed)) : zones;
  const plots = planAreas(card).filter((a) => !allowed || areaAllows(a, allowed));
  const region = zones.length ? [...open.flatMap((z) => z.polygons), ...plots.filter((a) => a.plan !== card.localPlan?.plan).flatMap((a) => a.polygons)]
    : card.plots.length > 1 && plots.flatMap((a) => a.plots).length < card.plots.length ? union(plots.flatMap((a) => a.polygons)) : [card.polygon];
  return cutByLines(region, card.buildingLines.map((l) => l.points)).region;
}

/** Where a building may stand: the plan area without a strip along every boundary that is not a road. */
export function buildableArea(card: ParcelCard, distance: number, allowed?: string[]): Polygon[] {
  return subtract(planArea(card, allowed), card.edges.filter((e) => !e.road).map((e) => capsule(e.segment, distance)));
}

/** People type "3 MN", "3mn" or "3 MN / U". Some towns put the plan before the use, as in "P.W.2207.MN,MW,U". In a symbol with capital letters the small ones mean something else, so they stay. */
export function zoneLetters(symbol: string): string {
  const letters = symbol.trim().replace(/\s*([/,;])\s*/g, "$1").replace(/^.*\d\.(?=.*\p{L})/u, "").replace(/^[\d.\s]+/, "").split(/\s/)[0]!;
  return letters === letters.toLowerCase() ? letters.toUpperCase() : letters;
}

export function zoneAllows(card: ParcelCard, zones: string[]): boolean {
  if (card.plots.length > 1) return planAreas(card).some((a) => areaAllows(a, zones));
  const zone = card.localPlan?.zone || card.generalPlan?.symbol;
  return !zone || symbolAllows(zone, zones);
}

function areaAllows({ zone, general }: ZoneArea, zones: string[]): boolean {
  const symbol = zone || general?.symbol;
  return !symbol || symbolAllows(symbol, zones);
}

function symbolAllows(symbol: string, zones: string[]): boolean {
  if (zones.includes("*")) return true;
  const parts = zoneLetters(symbol).split(/[^\p{L}]+/u);
  return zones.some((z) => parts.includes(z));
}

/** How much of the line, in metres, lies inside the ring or at most `reach` from it. Stops counting at `enough`. */
function lengthNear(line: Segment[], ring: Ring, reach: number, enough = Infinity): number {
  const sides = segments(ring);
  const box = bounds(ring);
  const margin = reach + 1e-6;
  let sum = 0;
  for (const [a, b] of line) {
    if (gap(bounds([a, b]), box) > margin) continue;
    const length = dist(a, b);
    const n = Math.max(1, Math.ceil(length / STEP));
    let hits = 0;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const p: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (p[0] < box.minX - margin || p[0] > box.maxX + margin || p[1] < box.minY - margin || p[1] > box.maxY + margin) continue;
      if (pointInPolygon(p, [ring]) || distanceToSides(p, sides) <= reach) hits++;
      if (sum + (length * hits) / n >= enough) return enough;
    }
    sum += (length * hits) / n;
  }
  return sum;
}

function connected(a: LayoutElement, b: LayoutElement): boolean {
  const [p, q] = [shapeOf(a), shapeOf(b)];
  if (polygonDistance([p], [q]) > TOUCH) return false;
  return lengthNear(segments(p), q, TOUCH, PASSAGE) >= PASSAGE || lengthNear(segments(q), p, TOUCH, PASSAGE) >= PASSAGE;
}

/** The elements that can be reached from the first ones, each pair compared once. */
export function reachable(first: LayoutElement[], all: LayoutElement[], linked: (a: LayoutElement, b: LayoutElement) => boolean): Set<LayoutElement> {
  const reached = new Set(first);
  for (const from of reached) for (const to of all) if (!reached.has(to) && linked(to, from)) reached.add(to);
  return reached;
}

const plain = (text: string) => text.toLowerCase().replace(/[\s-]+/g, "");

export function checkLayout(card: ParcelCard, saved: Zoning, skill: SkillRules, assumptions: Assumptions, layout: Layout, brief: Brief): CheckResult {
  const zoning = limitsNow(saved, card);
  if (skill.use === "garden") return checkGarden(card, zoning, skill, assumptions, layout);
  const results: RuleResult[] = [];
  const add = (level: Level, id: string, source: string, title: string, status: Status, detail: string, elements: string[] = []) =>
    results.push({ id, level, source, title, status, detail, elements });
  const elements = layout.elements;
  const of = (kind: ElementKind) => elements.filter((e) => e.kind === kind);
  const shape = (e: LayoutElement): Polygon => [shapeOf(e)];
  const buildings = of("building");
  const missing = (...sources: SourceName[]) => sources.some((s) => card.failed.includes(s));
  const labels = (list: LayoutElement[]) => list.map((e) => e.label).join(", ");
  const blind = buildings.filter((b) => !b.openings);
  const windowless = buildings.every((b) => b.openings?.length === 0);
  const privateEdges = card.edges.filter((e) => !e.road);
  const roadEdges = card.edges.filter((e) => e.road);
  const toPrivate = (e: LayoutElement) =>
    Math.min(Infinity, ...privateEdges.flatMap((edge) => segments(shapeOf(e)).map((s) => segmentDistance(s, edge.segment))));

  const outside = elements.filter((e) => areaOf(subtract([shape(e)], [card.polygon])) > 0.05);
  add("layout", "inside", "geometria", "Wszystko mieści się na działce", outside.length ? "fail" : "pass",
    outside.length ? outside.map((e) => say(`${e.label}: ${sqm(areaOf(subtract([shape(e)], [card.polygon])))} poza działką`, `${e.label}: ${sqm(areaOf(subtract([shape(e)], [card.polygon])))} outside the plot`)).join("; ") : say("Żaden element nie wychodzi poza granice.", "No element goes over the boundary."), outside.map((e) => e.id));

  const overlaps: [LayoutElement, LayoutElement, number][] = [];
  const solid = new Set<ElementKind>(["building", "parking", "waste"]);
  elements.forEach((a, i) => {
    for (const b of elements.slice(i + 1)) {
      if (!solid.has(a.kind) && !solid.has(b.kind)) continue;
      const shared = overlapArea([shape(a)], [shape(b)]);
      if (shared > 0.05) overlaps.push([a, b, shared]);
    }
  });
  add("layout", "overlap", "geometria", "Elementy na siebie nie nachodzą", overlaps.length ? "fail" : "pass",
    overlaps.length ? overlaps.map(([a, b, s]) => say(`${a.label} i ${b.label}: ${sqm(s)}`, `${a.label} and ${b.label}: ${sqm(s)}`)).join("; ") : say("Brak kolizji.", "No clashes."), overlaps.flatMap(([a, b]) => [a.id, b.id]));

  const drives = of("drive");
  const onExisting = card.buildings.filter((b) => b.onParcel);
  const existing = elements.filter((e) => onExisting.some((b) => overlapArea([shape(e)], [b.polygon]) > 0.05));
  if (onExisting.length)
    add("layout", "existing", "ewidencja", "Kolizja z istniejącym budynkiem", existing.length ? "fail" : "pass",
      existing.length ? existing.map((e) => e.label).join(", ") : say("Układ omija istniejące budynki.", "The layout leaves the existing buildings free."), existing.map((e) => e.id));
  else if (missing("buildings")) add("layout", "existing", "ewidencja", "Kolizja z istniejącym budynkiem", "verify", say("Nie pobrano danych o budynkach.", "The data about buildings was not loaded."));

  if (drives.length || of("parking").length) {
    const roadLines = roadEdges.map((e) => e.segment);
    const frontage = roadLines.reduce((sum, [a, b]) => sum + dist(a, b), 0);
    const atRoad = drives.filter((d) => roadEdges.some((e) => segments(shapeOf(d)).some((s) => segmentDistance(s, e.segment) <= TOUCH))
      && lengthNear(roadLines, shapeOf(d), ROAD_GAP) >= Math.min(PASSAGE, frontage) - STEP);
    const atAccess = assumptions.access ? drives.filter((d) => Math.min(...segments(shapeOf(d)).map((s) => pointToSegment(assumptions.access!, s))) <= Math.max(d.width, d.depth) && atRoad.includes(d) && polygonDistance(shape(d), [capsule([assumptions.access!, assumptions.access!], 0.5)[0]!]) <= 0.5) : atRoad;
    const entry = assumptions.access ? atAccess : atRoad;
    const reached = reachable(entry, drives, connected);
    const cut = of("parking").filter((p) => ![...reached].some((d) => connected(d, p)));
    const ok = entry.length > 0 && cut.length === 0;
    add("layout", "access", "geometria", "Dojazd łączy drogę z parkingiem", ok ? "pass" : "fail",
      ok ? say("Dojazd styka się z granicą od strony drogi i z każdym parkingiem.", "The drive touches the boundary on the side of the road and every parking area.")
        : !entry.length ? (assumptions.access ? say("Żaden dojazd nie zaczyna się przy wskazanym zjeździe.", "No drive starts at the chosen access point.") : say("Żaden dojazd nie dochodzi do granicy z drogą.", "No drive reaches the boundary with the road."))
          : say(`Bez dojazdu o szerokości ${m(PASSAGE)}: ${labels(cut)}.`, `Without a drive ${m(PASSAGE)} wide: ${labels(cut)}.`), [...cut.map((p) => p.id), ...(entry.length ? [] : drives.map((d) => d.id))]);
  }

  const near = (list: [LayoutElement, number][], limit: number) => list.filter(([, d]) => d < limit - TOLERANCE);
  const describe = (list: [LayoutElement, number][]) => list.map(([e, d]) => `${e.label}: ${m(d)}`).join("; ");
  const closest = (list: [LayoutElement, number][]) => {
    const min = Math.min(Infinity, ...list.map(([, d]) => d));
    return Number.isFinite(min) ? say(`Najmniejsza odległość: ${m(min)}.`, `Smallest distance: ${m(min)}.`) : say("Nie dotyczy: od tej strony są tylko drogi.", "Does not apply: there are only roads on this side.");
  };

  if (buildings.length) {
    const wall3 = buildings.map((b): [LayoutElement, number] => [b, toPrivate(b)]);
    const bad3 = near(wall3, 3);
    add("law", "boundary-wall", "§ 11 ust. 1", "Ściana min. 3 m od granicy", bad3.length ? "fail" : "pass", bad3.length ? describe(bad3) : closest(wall3), bad3.map(([e]) => e.id));

    const openings = buildings.flatMap((b) => wallsOf(b).filter((w) => w.openings).map((w) => ({ b, w, d: facingDistance(w, privateEdges) })));
    const bad4 = openings.filter((o) => o.d < 4 - TOLERANCE);
    add("law", "boundary-opening", "§ 11 ust. 2 pkt 1", "Ściana z oknem lub drzwiami min. 4 m od granicy", bad4.length ? "fail" : blind.length ? "verify" : "pass",
      bad4.length ? bad4.map((o) => say(`${o.b.label}, ściana ${WALL_NAMES[o.w.wall].pl}: ${m(o.d)}`, `${o.b.label}, ${WALL_NAMES[o.w.wall].en} wall: ${m(o.d)}`)).join("; ")
        : blind.length ? say(`Układ nie podaje ścian z oknami: ${labels(blind)}.`, `The layout does not say which walls have windows: ${labels(blind)}.`)
          : windowless ? say("Żadna ściana nie ma okien ani drzwi.", "No wall has windows or doors.") : closest(openings.map((o) => [o.b, o.d])), (bad4.length ? bad4.map((o) => o.b) : blind).map((b) => b.id));
  }
  checkInnerLines(card, buildings, add);
  const terraces = of("terrace").map((t): [LayoutElement, number] => [t, toPrivate(t)]);
  if (terraces.length) {
    const bad = near(terraces, 1.5);
    add("law", "boundary-terrace", "§ 11 ust. 2 pkt 4", "Taras min. 1,5 m od granicy", bad.length ? "fail" : "pass", bad.length ? describe(bad) : closest(terraces), bad.map(([e]) => e.id));
  }

  const dwellings = buildings.reduce((sum, b) => sum + (b.dwellings ?? 0), 0);
  const parking = of("parking");
  const groups: LayoutElement[][] = [];
  for (const p of parking) {
    const joined = groups.filter((g) => g.some((q) => polygonDistance(shape(p), shape(q)) < 5));
    for (const g of joined) groups.splice(groups.indexOf(g), 1);
    groups.push([p, ...joined.flat()]);
  }
  const spacesOf = (list: LayoutElement[]) => list.reduce((sum, p) => sum + (p.spaces ?? 0), 0);
  if (groups.length) {
    const checked = groups.map((g) => {
      const count = spacesOf(g);
      return { ids: g.map((p) => p.id), count, limit: count > 10 ? 6 : 3, distance: Math.min(...g.map(toPrivate)) };
    });
    const bad = checked.filter((g) => g.distance < g.limit - TOLERANCE);
    const excused = bad.filter((g) => skill.use === "single-family" && g.count <= 4);
    const status = bad.length === 0 ? "pass" : excused.length === bad.length ? "verify" : "fail";
    add("law", "parking-boundary", "§ 16 ust. 2", "Parking min. 3 m od granicy (6 m powyżej 10 miejsc)", status,
      (bad.length ? bad : checked).map((g) => say(`${g.count} miejsc: ${Number.isFinite(g.distance) ? m(g.distance) : "tylko droga"}, wymagane ${m(g.limit)}`, `${g.count} spaces: ${Number.isFinite(g.distance) ? m(g.distance) : "only a road"}, required ${m(g.limit)}`)).join("; ") +
        (status === "verify" ? say(". Dopuszczalne do 4 miejsc przy osłonie, np. żywopłocie (ust. 7).", ". Allowed for up to 4 spaces with a screen, such as a hedge (ust. 7).") : ""), bad.flatMap((g) => g.ids));

    const homes = card.buildings.filter((b) => b.kind === "m");
    const close = groups.flatMap((g) => {
      const limit = spacesOf(g) > 10 ? 10 : 7;
      const d = Math.min(Infinity, ...g.flatMap((p) => homes.map((h) => polygonDistance(shape(p), h.polygon))));
      return d < limit - TOLERANCE ? [{ g, d, limit }] : [];
    });
    add("law", "parking-neighbours", "§ 16 ust. 1", "Parking min. 7 m od okien (10 m powyżej 10 miejsc)", close.length || missing("buildings") ? "verify" : "pass",
      missing("buildings") ? say("Nie pobrano danych o budynkach. Sprawdź odległość od okien sąsiednich domów.", "The data about buildings was not loaded. Check the distance from the windows of the houses nearby.") : close.length ? close.map((c) => say(`Do budynku mieszkalnego obok: ${m(c.d)}, wymagane ${m(c.limit)}, jeśli jest tam okno`, `To the residential building nearby: ${m(c.d)}, required ${m(c.limit)} if there is a window`)).join("; ") : say("Ewidencja nie pokazuje w tej odległości budynków mieszkalnych. Nowych domów może w niej nie być.", "The register shows no residential buildings within this distance. New houses may not be in it."), close.flatMap((c) => c.g.map((p) => p.id)));
    if (skill.use === "single-family" && dwellings && spacesOf(parking) > 2 * dwellings) {
      const own = groups.filter((g) => g.some((p) => buildings.some((b) => wallsOf(b).some((w) => w.openings && polygonDistance([shapeOf(p)], capsule(w.segment, 0.001)) < (spacesOf(g) > 10 ? 10 : 7)))));
      add("law", "parking-own", "§ 16 ust. 1 i 6", "Odległość od okien własnego domu", own.length ? "fail" : blind.length ? "verify" : "pass",
        own.length ? say("Zwolnienie obejmuje najwyżej 2 miejsca na lokal, a układ ma ich więcej.", "The exemption covers at most 2 spaces per dwelling, and the layout has more.") : blind.length ? say(`Układ nie podaje ścian z oknami: ${labels(blind)}.`, `The layout does not say which walls have windows: ${labels(blind)}.`) : say("Zachowana.", "Kept."), own.flat().map((p) => p.id));
    }
  }

  const waste = of("waste");
  if (waste.length) {
    const list = waste.map((w): [LayoutElement, number] => [w, toPrivate(w)]);
    const bad = near(list, 3);
    add("law", "waste-boundary", "§ 20 ust. 1 pkt 2", "Odpady min. 3 m od granicy", bad.length ? "fail" : "pass", bad.length ? describe(bad) : closest(list), bad.map(([e]) => e.id));
    const own = waste.map((w): [LayoutElement, number] => [
      w, Math.min(Infinity, ...buildings.flatMap((b) => wallsOf(b).filter((x) => x.openings).flatMap((x) => segments(shapeOf(w)).map((s) => segmentDistance(s, x.segment))))),
    ]);
    const badOwn = near(own, 10);
    add("law", "waste-windows", "§ 20 ust. 1 pkt 1", "Odpady min. 10 m od okien i drzwi", badOwn.length ? "fail" : blind.length ? "verify" : "pass",
      badOwn.length ? describe(badOwn) : blind.length ? say(`Układ nie podaje ścian z oknami: ${labels(blind)}.`, `The layout does not say which walls have windows: ${labels(blind)}.`) : windowless ? say("Żadna ściana nie ma okien ani drzwi.", "No wall has windows or doors.") : closest(own), badOwn.map(([e]) => e.id));
    const other = waste.map((w): [LayoutElement, number] => [w, Math.min(Infinity, ...card.buildings.map((b) => polygonDistance(shape(w), b.polygon)))]);
    const badOther = near(other, 10);
    if (badOther.length) add("law", "waste-neighbours", "§ 20 ust. 1 pkt 1", "Odpady a okna sąsiednich budynków", "verify", say(`${describe(badOther)}. Sprawdź, czy są tam okna lub drzwi.`, `${describe(badOther)}. Check whether there are windows or doors.`), badOther.map(([e]) => e.id));
    else if (missing("buildings")) add("law", "waste-neighbours", "§ 20 ust. 1 pkt 1", "Odpady a okna sąsiednich budynków", "verify", say("Nie pobrano danych o budynkach.", "The data about buildings was not loaded."));
  } else add("law", "waste-missing", "§ 19 ust. 1", "Miejsce na odpady", "verify", say("Układ nie pokazuje miejsca na pojemniki. Trzeba je przewidzieć.", "The layout shows no place for the bins. One has to be planned."));

  if ((card.localPlan || missing("localPlans")) && buildings.length) {
    const allowed = planArea(card, skill.zones);
    const off = buildings.map((b) => ({ b, out: areaOf(subtract([shape(b)], allowed)) })).filter((x) => x.out > 0.05);
    const unknown = !card.localPlan ? say("Nie sprawdzono, czy obowiązuje plan miejscowy.", "It was not checked whether a local plan is in force.")
      : !card.localPlan.zone ? say("Brak przeznaczenia terenu w danych publicznych. Sprawdź rysunek planu.", "Public data does not give the zone. Check the drawing of the plan.")
        : card.readLines && !card.buildingLines.some((l) => l.read) ? say("Linie zabudowy odczytane przez model są odrzucone. Sprawdź je na rysunku planu.", "The building lines that the model read are left out. Check them on the drawing of the plan.")
        : card.localPlan.zoneRead ? say("Linie zabudowy odczytał model. Porównaj je z rysunkiem planu.", "The model read the building lines. Compare them with the drawing of the plan.")
        : missing("buildingLines") ? say("Nie pobrano linii zabudowy. Sprawdź rysunek planu.", "The building lines were not loaded. Check the drawing of the plan.")
          : card.openLine ? say("Linia zabudowy kończy się na działce. Sprawdź jej przebieg na rysunku planu.", "A building line ends on the plot. Check its course on the drawing of the plan.") : "";
    add("plan", "building-line", "rysunek planu", "Budynek w obszarze zabudowy", off.length ? "fail" : unknown ? "verify" : "pass",
      off.length ? off.map((x) => say(`${x.b.label}: ${sqm(x.out)} poza linią zabudowy lub strefą`, `${x.b.label}: ${sqm(x.out)} outside the building line or the zone`)).join("; ") : unknown || say("Budynek nie przekracza linii zabudowy ani strefy.", "The building does not go over the building line or out of the zone."), off.map((x) => x.b.id));
  }

  const plot = plotArea(card);
  const footprint = areaOf(union([...buildings.map(shape), ...onExisting.flatMap((b) => intersect([b.polygon], [card.polygon]))]));
  const newFloor = buildings.reduce((sum, b) => sum + area(shape(b)) * (b.storeys ?? 1), 0);
  const grossFloorArea = newFloor + onExisting.reduce((sum, b) => sum + overlapArea([b.polygon], [card.polygon]) * (b.storeys ?? 1), 0);
  const plotShape = plotGround(card);
  const hard = union([...elements.map(shape), ...onExisting.map((b) => b.polygon)]);
  const usableArea = newFloor * skill.usableAreaFactor;
  const v = zoning.values;
  const areas = planAreas(card);
  const inside = (b: LayoutElement, { polygons }: ZoneArea) => overlapArea([shape(b)], polygons);
  /** Each building belongs to the zone in which most of it stands. */
  const standingOn = (part: ZoneArea) => (areas.length > 1 ? buildings.filter((b) => areas.toSorted((x, y) => inside(b, y) - inside(b, x))[0] === part) : buildings);
  const zoningIn = (part: ZoneArea): Zoning => (part === areas[0] ? zoning : zoningOf(zoning, part.id) ?? zoningFromGeneralPlan(part.general));
  const needed = areas.map((part) => {
    const { parkingPerDwelling, parkingPer1000 } = zoningIn(part).values;
    const own = standingOn(part);
    if (areas.length > 1 && !own.length) return 0;
    if (skill.use === "single-family") return parkingPerDwelling === null ? null : Math.ceil(parkingPerDwelling * own.reduce((sum, b) => sum + (b.dwellings ?? 0), 0) - 1e-9);
    return parkingPer1000 === null ? null : Math.ceil((parkingPer1000 * own.reduce((sum, b) => sum + area(shape(b)) * (b.storeys ?? 1), 0) * skill.usableAreaFactor) / 1000 - 1e-9);
  });
  const requiredSpaces = needed.includes(null) ? null : needed.reduce<number>((sum, n) => sum + n!, 0);
  const metrics: Metrics = {
    plotArea: plot, footprint, coverage: (footprint / plot) * 100, floorAreaRatio: grossFloorArea / plot,
    green: Math.max(0, ((plot - overlapArea(hard, plotShape)) / plot) * 100), spaces: spacesOf(parking), requiredSpaces, grossFloorArea, usableArea,
  };
  const height = Math.max(0, ...buildings.map((b) => b.height ?? 0));

  const noStoreys = buildings.filter((b) => b.storeys === undefined);

  const standing = onExisting.flatMap((b) => intersect([b.polygon], [card.polygon]).map((polygon) => ({ polygon, storeys: b.storeys ?? 1 })));
  const roofs = union([...buildings.map(shape), ...standing.map((b) => b.polygon)]);
  /** What stands in one zone of a site of several. `end` keeps the ids of its rules apart from those of the first one. */
  const measured = (part: ZoneArea, end: string): Counted => {
    const ground = subtract(part.polygons, card.zones.filter((z) => z.road).flatMap((z) => z.polygons));
    const size = areaOf(ground) || 1;
    const own = buildings.filter((b) => inside(b, part) > 0.05);
    const floors = [...own.map((b) => ({ polygon: shape(b), storeys: b.storeys ?? 1 })), ...standing].reduce((sum, b) => sum + overlapArea([b.polygon], part.polygons) * b.storeys, 0);
    return { name: areaName(card, part), end, buildings: own, coverage: (overlapArea(roofs, ground) / size) * 100, floorAreaRatio: floors / size, green: Math.max(0, ((size - overlapArea(hard, ground)) / size) * 100), height: Math.max(0, ...own.map((b) => b.height ?? 0)) };
  };
  const whole: Counted = { name: "", end: "", buildings, coverage: metrics.coverage, floorAreaRatio: metrics.floorAreaRatio, green: metrics.green, height };

  const limits = (level: "plan" | "general-plan", source: (key: ZoningKey) => string, onFail: Status, values: { coverage: number | null; ratio: number | null; green: number | null; height: number | null }, on: Counted = whole) => {
    const { buildings } = on;
    const noHeight = buildings.filter((b) => b.height === undefined);
    const noStoreys = buildings.filter((b) => b.storeys === undefined);
    const suffix = onFail === "verify" ? say(" Plan miejscowy na to pozwala. Ustal, który limit obowiązuje.", " The local plan allows this. Find out which limit applies.") : "";
    const one = (id: string, key: ZoningKey, title: string, limit: number | null, actual: number, text: (n: number) => string, unknown = "") => {
      const isMin = key === "minGreen";
      if (limit === null) {
        if (level === "plan") add(level, `${level}-${id}${on.end}`, source(key), title, "verify", `${on.name && `${on.name}: `}${say("Brak limitu w zatwierdzonych parametrach.", "The confirmed parameters give no limit.")}`);
        return;
      }
      const ok = isMin ? actual >= limit - 0.005 : actual <= limit + 0.005;
      if (ok && unknown) return add(level, `${level}-${id}${on.end}`, source(key), title, "verify", unknown, buildings.map((b) => b.id));
      const total = on.name && key !== "maxHeight" ? say(` Cały teren: ${text(whole[key === "maxCoverage" ? "coverage" : key === "minGreen" ? "green" : "floorAreaRatio"])}.`, ` The whole site: ${text(whole[key === "maxCoverage" ? "coverage" : key === "minGreen" ? "green" : "floorAreaRatio"])}.`) : "";
      const disputed = ok && on.name ? say(" Liczone osobno dla tej strefy, a sądy robią to różnie.", " Counted for this zone alone, and courts do it in different ways.") : "";
      add(level, `${level}-${id}${on.end}`, source(key), title, ok ? (on.name ? "verify" : "pass") : onFail, `${on.name && `${on.name}: `}${text(actual)}, ${isMin ? "minimum" : say("maksimum", "maximum")} ${text(limit)}.${total}${disputed}${ok ? "" : suffix}`, ok || id === "green" ? [] : buildings.map((b) => b.id));
    };
    one("coverage", "maxCoverage", "Powierzchnia zabudowy", values.coverage, on.coverage, pct);
    one("ratio", "maxFloorAreaRatio", "Intensywność zabudowy", values.ratio, on.floorAreaRatio, (n) => decimal(n.toFixed(2)), noStoreys.length ? say(`Układ nie podaje liczby kondygnacji: ${labels(noStoreys)}.`, `The layout does not give the number of storeys: ${labels(noStoreys)}.`) : "");
    one("green", "minGreen", "Powierzchnia biologicznie czynna", values.green, on.green, pct);
    one("height", "maxHeight", "Wysokość budynku", values.height, on.height, m, noHeight.length ? say(`Układ nie podaje wysokości: ${labels(noHeight)}.`, `The layout does not give the height: ${labels(noHeight)}.`) : "");
  };
  const origin = (key: ZoningKey) => (isAssumed(zoning, key) ? "założenie użytkownika" : `plan nr ${card.localPlan?.plan ?? "?"}`);
  if (zoning.toRead) add("plan", "plan-unread", "plan miejscowy", "Limity strefy", "verify", say(`Nie odczytano limitów obecnej strefy: ${areaName(card, areas[0]!)}. Odczytaj plan ponownie albo wpisz je w zakładce „Plan”.`, `The limits of the present zone were not read: ${areaName(card, areas[0]!)}. Read the plan again, or type them in the “Plan” tab.`));
  const unread = areas.slice(1).filter((part) => !zoningOf(zoning, part.id));
  areas.forEach((part, i) => {
    const { maxCoverage, maxFloorAreaRatio, minGreen, maxHeight } = zoningIn(part).values;
    const source = (key: ZoningKey) => (i ? (part.plan && !isAssumed(zoningIn(part), key) ? `plan nr ${part.plan}` : "założenie użytkownika") : origin(key));
    if (unread.includes(part)) return;
    limits("plan", source, "fail", { coverage: maxCoverage, ratio: maxFloorAreaRatio, green: minGreen, height: maxHeight }, areas.length > 1 ? measured(part, i ? `-${part.id}` : "") : whole);
  });
  if (unread.length) add("plan", "plan-others", "plan miejscowy", "Limity pozostałych stref", "verify", say(`Nie odczytano ich: ${unread.map((a) => areaName(card, a)).join(", ")}. Odczytaj plan ponownie albo wpisz je w zakładce „Plan”.`, `They were not read: ${unread.map((a) => areaName(card, a)).join(", ")}. Read the plan again, or type them in the “Plan” tab.`));
  const inGeneral = generalAreas(card);
  const general = inGeneral.length > 1 ? inGeneral : [{ ...inGeneral[0]!, general: card.generalPlan }];
  general.forEach((part, i) => {
    const g = part.general;
    if (g) limits("general-plan", () => `plan ogólny, strefa ${g.zone}`, part.plan || (general.length < 2 && card.localPlan) ? "verify" : "fail", { coverage: g.maxCoverage, ratio: g.maxFloorAreaRatio, green: g.minGreen, height: g.maxHeight }, general.length > 1 ? measured(part, i ? `-${part.id}` : "") : whole);
  });
  if (!general.some((part) => part.general) && missing("generalPlan")) add("general-plan", "general-plan", "plan ogólny", "Limity planu ogólnego", "verify", say("Nie sprawdzono planu ogólnego.", "The general plan was not checked."));

  const parkingSource = origin(skill.use === "single-family" ? "parkingPerDwelling" : "parkingPer1000");
  if (requiredSpaces === null) add("plan", "parking-count", parkingSource, "Liczba miejsc postojowych", "verify", say("Brak wskaźnika w zatwierdzonych parametrach.", "The confirmed parameters give no parking rate."));
  else if (skill.use === "service" && metrics.spaces >= requiredSpaces && rateNeedsReview(zoning, brief.buildingType))
    add("plan", "parking-count", parkingSource, "Liczba miejsc postojowych", "verify", say(`Jest ${metrics.spaces}, wymagane ${requiredSpaces}, ale wskaźnik nie był odczytany dla podanego typu zabudowy. Sprawdź go w zakładce „Plan”.`, `There are ${metrics.spaces}, required ${requiredSpaces}, but the rate was not read for the given type of building. Check it in the “Plan” tab.`));
  else add("plan", "parking-count", parkingSource, "Liczba miejsc postojowych", metrics.spaces >= requiredSpaces ? "pass" : "fail", say(`Jest ${metrics.spaces}, wymagane ${requiredSpaces}.`, `There are ${metrics.spaces}, required ${requiredSpaces}.`), metrics.spaces >= requiredSpaces ? [] : parking.map((p) => p.id));

  const zoneSource = card.localPlan ? `plan nr ${card.localPlan.plan}` : "plan ogólny";
  const wrongZone = areas.length > 1 ? areas.flatMap((part) => (areaAllows(part, skill.zones) ? [] : buildings.filter((b) => inside(b, part) > 0.05).map((b) => ({ b, part })))) : [];
  if (wrongZone.length) add("plan", "zone-use", zoneSource, "Przeznaczenie terenu", "fail", wrongZone.map(({ b, part }) => say(`${b.label}: stoi tam, gdzie strefa nie dopuszcza tego typu zabudowy, ${areaName(card, part)}`, `${b.label}: stands where the zone does not allow this type of building, ${areaName(card, part)}`)).join("; "), wrongZone.map(({ b }) => b.id));
  else if (!zoneAllows(card, skill.zones)) add("plan", "zone-use", zoneSource, "Przeznaczenie terenu", "fail", say(`Strefa ${card.localPlan?.zone || card.generalPlan?.zone} nie dopuszcza tego typu zabudowy.`, `Zone ${card.localPlan?.zone || card.generalPlan?.zone} does not allow this type of building.`));
  else if (!card.localPlan?.zone && (card.localPlan || missing("localPlans") || !card.generalPlan))
    add("plan", "zone-use", zoneSource, "Przeznaczenie terenu", "verify", say("Nie ustalono przeznaczenia w planie miejscowym. Sprawdź, czy dopuszcza tę zabudowę.", "The zone in the local plan is not known. Check whether it allows this building."));

  const forms = zoning.allowedBuildings;
  if (forms.length && !forms.some((form) => (skill.forms ?? []).some((stem) => plain(form).includes(stem))))
    add("plan", "building-form", zoneSource, "Forma zabudowy", "verify", say(`Według odczytu modelu plan dopuszcza: ${forms.join(", ")}. Sprawdź w uchwale, czy dopuszcza też tę formę.`, `As the model read it, the plan allows: ${forms.join(", ")}. Check in the resolution whether it also allows this form.`));

  if (brief.minArea !== null && buildings.length) {
    const enough = newFloor >= brief.minArea - 0.5;
    add("layout", "floor-area", "zamierzenie", "Wymagana powierzchnia kondygnacji", noStoreys.length ? "verify" : enough ? "pass" : "fail",
      noStoreys.length ? say(`Układ nie podaje liczby kondygnacji: ${labels(noStoreys)}.`, `The layout does not give the number of storeys: ${labels(noStoreys)}.`) : say(`Jest ${sqm(newFloor)}, wymagane ${sqm(brief.minArea)}.`, `There is ${sqm(newFloor)}, required ${sqm(brief.minArea)}.`), enough ? [] : buildings.map((b) => b.id));
  }

  skill.rules.forEach((rule, i) => checkCompany(rule, `company-${i}`, elements, buildings, add));

  checkSeveralPlans(card, results, zoneSource, add);
  const share = card.localPlan?.zoneShare;
  if (share !== undefined) {
    const mixed = say(`Działka leży w kilku strefach planu, a główna zajmuje ok. ${Math.round(share)}%. Sprawdź na rysunku planu, która obowiązuje w tym miejscu.`, `The plot lies in several zones of the plan, and the main one takes about ${Math.round(share)}%. Check on the drawing of the plan which one applies here.`);
    for (const r of results) if (r.level === "plan" && (r.status === "pass" || r.id === "zone-use")) Object.assign(r, { status: "verify", detail: `${r.detail} ${mixed}` });
    if (!results.some((r) => r.id === "zone-use")) add("plan", "zone-use", zoneSource, "Przeznaczenie terenu", "verify", mixed);
  }
  return { results, metrics, ok: !results.some((r) => r.status === "fail") };
}

/**
 * The courts leave out boundaries inside a site under one permit, but some offices ask to join the plots first.
 * So a building at such a boundary is never broken and never fine.
 */
export function checkInnerLines(card: ParcelCard, buildings: LayoutElement[], add: Add) {
  if (!card.joins.length || !buildings.length) return;
  const near = buildings.flatMap((b) => {
    const shape = shapeOf(b);
    const inside = card.joins.some((line) => pointInPolygon(line[0], [shape]) || pointInPolygon(line[1], [shape]));
    const d = inside ? 0 : Math.min(...segments(shape).flatMap((s) => card.joins.map((line) => segmentDistance(s, line))));
    const toOpening = b.outline || b.round ? d : Math.min(Infinity, ...wallsOf(b).filter((w) => w.openings || !b.openings).flatMap((w) => card.joins.map((line) => segmentDistance(w.segment, line))));
    return d < 3 - TOLERANCE || (b.kind === "building" && toOpening < 4 - TOLERANCE) ? [{ b, d }] : [];
  });
  add("law", "inner-boundary", "§ 11 ust. 1", "Granica wewnątrz terenu", near.length ? "verify" : "pass",
    near.length ? `${near.map(({ b, d }) => (d ? `${b.label}: ${m(d)}` : say(`${b.label}: stoi na granicy działek`, `${b.label}: stands on the line between the plots`))).join("; ")}. ${say("Granice między działkami terenu nie liczą się, gdy całość obejmuje jedno pozwolenie i masz prawo do wszystkich działek. Urząd może wymagać ich połączenia.", "Boundaries between the plots of a site do not count when one permit covers it all and you have the right to every plot. The office may ask to join them first.")}`
      : say("Budynki stoją z dala od granic między działkami terenu.", "The buildings stand away from the boundaries between the plots of the site."), near.map(({ b }) => b.id));
}

/** Courts count the limits of a site in several zones in different ways, so there no rule of the plan is certain. */
export function checkSeveralPlans(card: ParcelCard, results: RuleResult[], source: string, add: Add, onlyMain = false) {
  const mixed = mixedPlots(card);
  if (!mixed.plan && !mixed.general) return;
  const text = say(`Działki terenu mają różne plany lub strefy (${zonesText(card)})${onlyMain ? ", a liczona jest główna" : ""}.`, `The plots of the site have different plans or zones (${zonesText(card)})${onlyMain ? ", and only the main one is counted" : ""}.`);
  for (const r of results)
    if (((mixed.plan && r.level === "plan") || (mixed.general && r.level === "general-plan")) && (r.status === "pass" || (r.id === "zone-use" && r.status !== "fail"))) Object.assign(r, { status: "verify", detail: `${r.detail} ${text}` });
  if (mixed.plan && !results.some((r) => r.id === "zone-use")) add("plan", "zone-use", source, "Przeznaczenie terenu", "verify", text);
}

/** What is built on the site or on its part in one zone. */
interface Counted { name: string; end: string; buildings: LayoutElement[]; coverage: number; floorAreaRatio: number; green: number; height: number }

export type Add = (level: Level, id: string, source: string, title: string, status: Status, detail: string, elements?: string[]) => void;

export function checkCompany(rule: CompanyRule, id: string, elements: LayoutElement[], buildings: LayoutElement[], add: Add) {
  const report = (title: string, bad: { text: string; ids: string[] }[], good: string) =>
    add("company", id, "standard firmy", title, bad.length ? "fail" : "pass", bad.length ? bad.map((b) => b.text).join("; ") : good, bad.flatMap((b) => b.ids));
  const of = (kind: ElementKind) => elements.filter((e) => e.kind === kind);
  switch (rule.type) {
    case "required": {
      const missing = rule.kinds.filter((k) => !of(k).length);
      return report("Wymagane elementy", missing.map((k) => ({ text: say(`Brakuje: ${kindName(k)}`, `Missing: ${kindName(k)}`), ids: [] })), say("Są wszystkie.", "All are there."));
    }
    case "count": {
      const n = of(rule.kind).length;
      const ok = n >= (rule.min ?? 0) && n <= (rule.max ?? Infinity);
      return report(`Liczba elementów: ${KIND_NAMES[rule.kind].pl}`, ok ? [] : [{ text: say(`Jest ${n}, dozwolone ${rule.min ?? 0}–${rule.max ?? "∞"}`, `There are ${n}, allowed ${rule.min ?? 0}–${rule.max ?? "∞"}`), ids: of(rule.kind).map((e) => e.id) }], say(`Jest ${n}.`, `There are ${n}.`));
    }
    case "size": {
      const sizeOf = (e: LayoutElement) => { const line = lineOf(e); return line ? [line.width, lengthOf(line)] as const : [e.width, e.depth] as const; };
      const bad = of(rule.kind).filter((e) => {
        const [width, depth] = sizeOf(e);
        const [short, long] = rule.kind === "drive" || rule.kind === "path" ? [Math.min(width, depth), Math.max(width, depth)] : [width, depth];
        return short < (rule.minWidth ?? 0) - TOLERANCE || short > (rule.maxWidth ?? Infinity) + TOLERANCE || long < (rule.minDepth ?? 0) - TOLERANCE || long > (rule.maxDepth ?? Infinity) + TOLERANCE;
      });
      const range = (min?: number, max?: number) => (min === undefined && max === undefined ? say("dowolna", "any") : `${min ?? 0}–${max ?? "∞"} m`);
      const limits = say(`szerokość ${range(rule.minWidth, rule.maxWidth)}, długość ${range(rule.minDepth, rule.maxDepth)}`, `width ${range(rule.minWidth, rule.maxWidth)}, length ${range(rule.minDepth, rule.maxDepth)}`);
      return report(`Wymiary: ${KIND_NAMES[rule.kind].pl}`, bad.map((e) => ({ text: `${e.label}: ${sizeOf(e).map(m).join(" × ")} (${limits})`, ids: [e.id] })), say(`Zgodne: ${limits}.`, `As required: ${limits}.`));
    }
    case "footprint": {
      const total = buildings.reduce((sum, b) => sum + b.width * b.depth, 0);
      const ok = total >= rule.min - 0.05 && total <= rule.max + 0.05;
      return report("Rzut budynku", ok ? [] : [{ text: say(`${sqm(total)}, dozwolone ${rule.min}–${rule.max} m²`, `${sqm(total)}, allowed ${rule.min}–${rule.max} m²`), ids: buildings.map((b) => b.id) }], `${sqm(total)}.`);
    }
    case "storeys": {
      const bad = buildings.filter((b) => (b.storeys ?? 0) < rule.min || (b.storeys ?? 0) > rule.max);
      return report("Liczba kondygnacji", bad.map((b) => ({ text: say(`${b.label}: ${b.storeys ?? "brak"}, dozwolone ${rule.min}–${rule.max}`, `${b.label}: ${b.storeys ?? "none"}, allowed ${rule.min}–${rule.max}`), ids: [b.id] })), say(`Od ${rule.min} do ${rule.max}.`, `From ${rule.min} to ${rule.max}.`));
    }
    case "dwellings": {
      const n = buildings.reduce((sum, b) => sum + (b.dwellings ?? 0), 0);
      const ok = n >= rule.min && n <= rule.max;
      return report("Liczba lokali", ok ? [] : [{ text: say(`Jest ${n}, dozwolone ${rule.min}–${rule.max}`, `There are ${n}, allowed ${rule.min}–${rule.max}`), ids: buildings.map((b) => b.id) }], say(`Jest ${n}.`, `There are ${n}.`));
    }
    case "parking-space": {
      const bad = of("parking").filter((p) => {
        const n = p.spaces ?? 0;
        const fits = (w: number, d: number) => Math.floor((w + TOLERANCE) / rule.width) * Math.floor((d + TOLERANCE) / rule.depth);
        return n < 1 || Math.max(fits(p.width, p.depth), fits(p.depth, p.width)) < n;
      });
      return report("Miejsca mieszczą się na parkingu", bad.map((p) => ({ text: say(`${p.label}: ${p.spaces ?? 0} miejsc nie mieści się na ${m(p.width)} × ${m(p.depth)}`, `${p.label}: ${p.spaces ?? 0} spaces do not fit in ${m(p.width)} × ${m(p.depth)}`), ids: [p.id] })), say(`Miejsce ${m(rule.width)} × ${m(rule.depth)}.`, `A space is ${m(rule.width)} × ${m(rule.depth)}.`));
    }
    case "min-distance":
    case "max-distance": {
      const min = rule.type === "min-distance";
      const bad = of(rule.from).flatMap((a) => {
        const d = Math.min(Infinity, ...of(rule.to).filter((b) => b.id !== a.id).map((b) => polygonDistance([shapeOf(a)], [shapeOf(b)])));
        if (!Number.isFinite(d)) return [];
        return (min ? d < rule.value - TOLERANCE : d > rule.value + TOLERANCE) ? [{ text: `${a.label}: ${m(d)}, ${min ? "minimum" : say("maksimum", "maximum")} ${m(rule.value)}`, ids: [a.id] }] : [];
      });
      return report(`Odległość: ${KIND_NAMES[rule.from].pl} – ${KIND_NAMES[rule.to].pl}`, bad, `${min ? "Minimum" : say("Maksimum", "Maximum")} ${m(rule.value)}.`);
    }
  }
}
