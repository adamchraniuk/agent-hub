import { isAssumed, rateNeedsReview } from "../agent/zoning";
import { cutByLines, plotArea } from "../card";
import {
  area, areaOf, capsule, dist, intersect, overlapArea, type Point, type Polygon, pointInPolygon, pointToSegment, polygonDistance, rectangle, type Ring, type Segment, segmentDistance, segments, signedArea, subtract, union,
} from "../geo/polygon";
import type { Assumptions, Brief, Edge, ElementKind, Layout, LayoutElement, ParcelCard, SourceName, Wall, Zoning, ZoningKey } from "../types";
import { checkGarden } from "./garden";
import type { CompanyRule, SkillRules } from "./skillRules";

export type Level = "layout" | "law" | "plan" | "general-plan" | "company";
export type Status = "pass" | "fail" | "verify";

export interface RuleResult {
  id: string;
  level: Level;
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

export const NOT_CHECKED = [
  "przepisy przeciwpożarowe (§ 283–285)",
  "nasłonecznienie i przesłanianie",
  "uzbrojenie terenu i przyłącza",
  "wymiary dróg manewrowych i łuki skrętu",
  "wyjątki z § 11 ust. 3 (budynek bliżej granicy lub przy granicy)",
  "miejsca postojowe dla osób z niepełnosprawnościami",
  "ochrona drzew, przyrody i zabytków",
  "pozostałe przepisy i ustalenia planu",
];

export const KIND_NAMES: Record<ElementKind, string> = {
  building: "budynek", parking: "parking", drive: "dojazd", path: "dojście lub ścieżka", terrace: "taras", waste: "miejsce na odpady",
  bed: "rabata", hedge: "żywopłot", tree: "drzewo", water: "woda", carport: "wiata", gazebo: "altana", shed: "domek narzędziowy", furniture: "wyposażenie",
};
const WALL_NAMES: Record<Wall, string> = { front: "przednia", right: "prawa", back: "tylna", left: "lewa" };
const WALLS: Wall[] = ["front", "right", "back", "left"];

const TOLERANCE = 0.01;
const TOUCH = 0.15;
/** A car needs this much shared edge to pass, so two elements that meet at a corner are not connected. */
const PASSAGE = 2.5;
/** A drive that meets a slanted road boundary touches it with one corner; the rest of its end is within this distance. */
const ROAD_GAP = 1.5;
const STEP = 0.1;
const CIRCLE: Point[] = Array.from({ length: 32 }, (_, i) => [Math.cos((i * Math.PI) / 16) / 2, Math.sin((i * Math.PI) / 16) / 2]);
export const m = (v: number) => `${v.toFixed(2).replace(".", ",")} m`;
export const sqm = (v: number) => `${v.toFixed(1).replace(".", ",")} m²`;
export const pct = (v: number) => `${v.toFixed(1).replace(".", ",")}%`;

export function shapeOf(e: LayoutElement): Ring {
  const outline = e.outline ?? (e.round ? CIRCLE : null);
  if (!outline) return rectangle(e.x, e.y, e.width, e.depth, e.rotation);
  const t = (e.rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(t), Math.sin(t)];
  return outline.map(([u, v]) => [e.x + u * e.width * cos - v * e.depth * sin, e.y + u * e.width * sin + v * e.depth * cos]);
}

export function wallsOf(e: LayoutElement): { wall: Wall; segment: Segment; normal: Point; openings: boolean }[] {
  return segments(shapeOf(e)).map((segment, i) => {
    const [a, b] = segment;
    const length = dist(a, b) || 1;
    return { wall: WALLS[i]!, segment, normal: [(b[1] - a[1]) / length, -(b[0] - a[0]) / length], openings: (e.openings ?? []).includes(WALLS[i]!) };
  });
}

function edgeNormals(card: ParcelCard): { edge: Edge; normal: Point }[] {
  const sign = signedArea(card.polygon[0]!) > 0 ? 1 : -1;
  return card.edges.map((edge) => {
    const [a, b] = edge.segment;
    const length = dist(a, b) || 1;
    return { edge, normal: [(sign * (b[1] - a[1])) / length, (-sign * (b[0] - a[0])) / length] };
  });
}

/** Distance from a wall to the boundary parts it faces. A boundary at right angles to the wall is not faced. */
function facingDistance(wall: { segment: Segment; normal: Point }, edges: { edge: Edge; normal: Point }[]): number {
  return Math.min(
    Infinity,
    ...edges
      .filter(({ normal }) => normal[0] * wall.normal[0] + normal[1] * wall.normal[1] > 0.17)
      .map(({ edge }) => segmentDistance(wall.segment, edge.segment)),
  );
}

/** Where the plan lets a building stand, before distances to the boundary. With `allowed`, only zones that allow it. */
export function planArea(card: ParcelCard, allowed?: string[]): Polygon[] {
  const zones = card.zones.filter((z) => !z.road);
  const open = allowed ? zones.filter((z) => symbolAllows(z.symbol, allowed)) : zones;
  return cutByLines(zones.length ? open.flatMap((z) => z.polygons) : [card.polygon], card.buildingLines.map((l) => l.points)).region;
}

/** Where a building may stand: the plan area without a strip along every boundary that is not a road. */
export function buildableArea(card: ParcelCard, distance: number, allowed?: string[]): Polygon[] {
  return subtract(planArea(card, allowed), card.edges.filter((e) => !e.road).map((e) => capsule(e.segment, distance)));
}

export const zoneLetters = (symbol: string) => symbol.replace(/^[\d.]+/, "").split(" ")[0]!;

export function zoneAllows(card: ParcelCard, zones: string[]): boolean {
  const zone = card.localPlan?.zone || card.generalPlan?.symbol;
  return !zone || symbolAllows(zone, zones);
}

function symbolAllows(symbol: string, zones: string[]): boolean {
  if (zones.includes("*")) return true;
  const parts = zoneLetters(symbol).split(/[^\p{L}]+/u);
  return zones.some((z) => parts.includes(z));
}

/** How much of the line, in metres, lies inside the ring or at most `gap` from it. */
function lengthNear(line: Segment[], ring: Ring, gap: number): number {
  const sides = segments(ring);
  return line.reduce((sum, [a, b]) => {
    const length = dist(a, b);
    const n = Math.max(1, Math.ceil(length / STEP));
    let hits = 0;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const p: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (pointInPolygon(p, [ring]) || sides.some((s) => pointToSegment(p, s) <= gap)) hits++;
    }
    return sum + (length * hits) / n;
  }, 0);
}

function connected(a: LayoutElement, b: LayoutElement): boolean {
  const [p, q] = [shapeOf(a), shapeOf(b)];
  if (polygonDistance([p], [q]) > TOUCH) return false;
  return Math.max(lengthNear(segments(p), q, TOUCH), lengthNear(segments(q), p, TOUCH)) >= PASSAGE;
}

const plain = (text: string) => text.toLowerCase().replace(/[\s-]+/g, "");

export function checkLayout(card: ParcelCard, zoning: Zoning, skill: SkillRules, assumptions: Assumptions, layout: Layout, brief: Brief): CheckResult {
  if (skill.use === "garden") return checkGarden(card, zoning, skill, assumptions, layout);
  const results: RuleResult[] = [];
  const add = (level: Level, id: string, source: string, title: string, status: Status, detail: string, elements: string[] = []) =>
    results.push({ id, level, source, title, status, detail, elements });
  const elements = layout.elements;
  const of = (kind: ElementKind) => elements.filter((e) => e.kind === kind);
  const shape = (e: LayoutElement): Polygon => [shapeOf(e)];
  const buildings = of("building");
  const missing = (...sources: SourceName[]) => sources.some((s) => card.failed.includes(s));
  const named = (list: LayoutElement[]) => list.map((e) => e.label).join(", ");
  const blind = buildings.filter((b) => !b.openings);
  const windowless = buildings.every((b) => b.openings?.length === 0);
  const edges = edgeNormals(card);
  const privateEdges = edges.filter((e) => !e.edge.road);
  const roadEdges = card.edges.filter((e) => e.road);
  const toPrivate = (e: LayoutElement) =>
    Math.min(Infinity, ...privateEdges.flatMap(({ edge }) => segments(shapeOf(e)).map((s) => segmentDistance(s, edge.segment))));

  const outside = elements.filter((e) => areaOf(subtract([shape(e)], [card.polygon])) > 0.05);
  add("layout", "inside", "geometria", "Wszystko mieści się na działce", outside.length ? "fail" : "pass",
    outside.length ? outside.map((e) => `${e.label}: ${sqm(areaOf(subtract([shape(e)], [card.polygon])))} poza działką`).join("; ") : "Żaden element nie wychodzi poza granice.", outside.map((e) => e.id));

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
    overlaps.length ? overlaps.map(([a, b, s]) => `${a.label} i ${b.label}: ${sqm(s)}`).join("; ") : "Brak kolizji.", overlaps.flatMap(([a, b]) => [a.id, b.id]));

  const drives = of("drive");
  const onExisting = card.buildings.filter((b) => b.onParcel);
  const existing = elements.filter((e) => onExisting.some((b) => overlapArea([shape(e)], [b.polygon]) > 0.05));
  if (onExisting.length)
    add("layout", "existing", "ewidencja", "Kolizja z istniejącym budynkiem", existing.length ? "fail" : "pass",
      existing.length ? existing.map((e) => e.label).join(", ") : "Układ omija istniejące budynki.", existing.map((e) => e.id));
  else if (missing("buildings")) add("layout", "existing", "ewidencja", "Kolizja z istniejącym budynkiem", "verify", "Nie pobrano danych o budynkach.");

  if (drives.length || of("parking").length) {
    const roadLines = roadEdges.map((e) => e.segment);
    const frontage = roadLines.reduce((sum, [a, b]) => sum + dist(a, b), 0);
    const atRoad = drives.filter((d) => roadEdges.some((e) => segments(shapeOf(d)).some((s) => segmentDistance(s, e.segment) <= TOUCH))
      && lengthNear(roadLines, shapeOf(d), ROAD_GAP) >= Math.min(PASSAGE, frontage) - STEP);
    const atAccess = assumptions.access ? drives.filter((d) => Math.min(...segments(shapeOf(d)).map((s) => pointToSegment(assumptions.access!, s))) <= Math.max(d.width, d.depth) && atRoad.includes(d) && polygonDistance(shape(d), [capsule([assumptions.access!, assumptions.access!], 0.5)[0]!]) <= 0.5) : atRoad;
    const entry = assumptions.access ? atAccess : atRoad;
    const reached = new Set(entry);
    for (let grew = true; grew; ) {
      grew = false;
      for (const d of drives)
        if (!reached.has(d) && [...reached].some((r) => connected(d, r))) {
          reached.add(d);
          grew = true;
        }
    }
    const cut = of("parking").filter((p) => ![...reached].some((d) => connected(d, p)));
    const ok = entry.length > 0 && cut.length === 0;
    add("layout", "access", "geometria", "Dojazd łączy drogę z parkingiem", ok ? "pass" : "fail",
      ok ? "Dojazd styka się z granicą od strony drogi i z każdym parkingiem."
        : !entry.length ? (assumptions.access ? "Żaden dojazd nie zaczyna się przy wskazanym zjeździe." : "Żaden dojazd nie dochodzi do granicy z drogą.")
          : `Bez dojazdu o szerokości ${m(PASSAGE)}: ${named(cut)}.`, [...cut.map((p) => p.id), ...(entry.length ? [] : drives.map((d) => d.id))]);
  }

  const near = (list: [LayoutElement, number][], limit: number) => list.filter(([, d]) => d < limit - TOLERANCE);
  const describe = (list: [LayoutElement, number][]) => list.map(([e, d]) => `${e.label}: ${m(d)}`).join("; ");
  const closest = (list: [LayoutElement, number][]) => {
    const min = Math.min(Infinity, ...list.map(([, d]) => d));
    return Number.isFinite(min) ? `Najmniejsza odległość: ${m(min)}.` : "Nie dotyczy: od tej strony są tylko drogi.";
  };

  if (buildings.length) {
    const wall3 = buildings.map((b): [LayoutElement, number] => [b, toPrivate(b)]);
    const bad3 = near(wall3, 3);
    add("law", "boundary-wall", "§ 11 ust. 1", "Ściana min. 3 m od granicy", bad3.length ? "fail" : "pass", bad3.length ? describe(bad3) : closest(wall3), bad3.map(([e]) => e.id));

    const openings = buildings.flatMap((b) => wallsOf(b).filter((w) => w.openings).map((w) => ({ b, w, d: facingDistance(w, privateEdges) })));
    const bad4 = openings.filter((o) => o.d < 4 - TOLERANCE);
    add("law", "boundary-opening", "§ 11 ust. 2 pkt 1", "Ściana z oknem lub drzwiami min. 4 m od granicy", bad4.length ? "fail" : blind.length ? "verify" : "pass",
      bad4.length ? bad4.map((o) => `${o.b.label}, ściana ${WALL_NAMES[o.w.wall]}: ${m(o.d)}`).join("; ")
        : blind.length ? `Układ nie podaje ścian z oknami: ${named(blind)}.`
          : windowless ? "Żadna ściana nie ma okien ani drzwi." : closest(openings.map((o) => [o.b, o.d])), (bad4.length ? bad4.map((o) => o.b) : blind).map((b) => b.id));
  }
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
      (bad.length ? bad : checked).map((g) => `${g.count} miejsc: ${Number.isFinite(g.distance) ? m(g.distance) : "tylko droga"}, wymagane ${m(g.limit)}`).join("; ") +
        (status === "verify" ? ". Dopuszczalne do 4 miejsc przy osłonie, np. żywopłocie (ust. 7)." : ""), bad.flatMap((g) => g.ids));

    const homes = card.buildings.filter((b) => b.kind === "m");
    const close = groups.flatMap((g) => {
      const limit = spacesOf(g) > 10 ? 10 : 7;
      const d = Math.min(Infinity, ...g.flatMap((p) => homes.map((h) => polygonDistance(shape(p), h.polygon))));
      return d < limit - TOLERANCE ? [{ g, d, limit }] : [];
    });
    add("law", "parking-neighbours", "§ 16 ust. 1", "Parking min. 7 m od okien (10 m powyżej 10 miejsc)", close.length || missing("buildings") ? "verify" : "pass",
      missing("buildings") ? "Nie pobrano danych o budynkach. Sprawdź odległość od okien sąsiednich domów." : close.length ? close.map((c) => `Do budynku mieszkalnego obok: ${m(c.d)}, wymagane ${m(c.limit)}, jeśli jest tam okno`).join("; ") : "Ewidencja nie pokazuje w tej odległości budynków mieszkalnych. Nowych domów może w niej nie być.", close.flatMap((c) => c.g.map((p) => p.id)));
    if (skill.use === "single-family" && dwellings && spacesOf(parking) > 2 * dwellings) {
      const own = groups.filter((g) => g.some((p) => buildings.some((b) => wallsOf(b).some((w) => w.openings && polygonDistance([shapeOf(p)], capsule(w.segment, 0.001)) < (spacesOf(g) > 10 ? 10 : 7)))));
      add("law", "parking-own", "§ 16 ust. 1 i 6", "Odległość od okien własnego domu", own.length ? "fail" : blind.length ? "verify" : "pass",
        own.length ? "Zwolnienie obejmuje najwyżej 2 miejsca na lokal, a układ ma ich więcej." : blind.length ? `Układ nie podaje ścian z oknami: ${named(blind)}.` : "Zachowana.", own.flat().map((p) => p.id));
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
      badOwn.length ? describe(badOwn) : blind.length ? `Układ nie podaje ścian z oknami: ${named(blind)}.` : windowless ? "Żadna ściana nie ma okien ani drzwi." : closest(own), badOwn.map(([e]) => e.id));
    const other = waste.map((w): [LayoutElement, number] => [w, Math.min(Infinity, ...card.buildings.map((b) => polygonDistance(shape(w), b.polygon)))]);
    const badOther = near(other, 10);
    if (badOther.length) add("law", "waste-neighbours", "§ 20 ust. 1 pkt 1", "Odpady a okna sąsiednich budynków", "verify", `${describe(badOther)}. Sprawdź, czy są tam okna lub drzwi.`, badOther.map(([e]) => e.id));
    else if (missing("buildings")) add("law", "waste-neighbours", "§ 20 ust. 1 pkt 1", "Odpady a okna sąsiednich budynków", "verify", "Nie pobrano danych o budynkach.");
  } else add("law", "waste-missing", "§ 19 ust. 1", "Miejsce na odpady", "verify", "Układ nie pokazuje miejsca na pojemniki. Trzeba je przewidzieć.");

  if ((card.localPlan || missing("localPlans")) && buildings.length) {
    const allowed = planArea(card, skill.zones);
    const off = buildings.map((b) => ({ b, out: areaOf(subtract([shape(b)], allowed)) })).filter((x) => x.out > 0.05);
    const unknown = !card.localPlan ? "Nie sprawdzono, czy obowiązuje plan miejscowy."
      : !card.localPlan.zone ? "Brak przeznaczenia terenu w danych publicznych. Sprawdź rysunek planu."
        : missing("buildingLines") ? "Nie pobrano linii zabudowy. Sprawdź rysunek planu."
          : card.openLine ? "Linia zabudowy kończy się na działce. Sprawdź jej przebieg na rysunku planu." : "";
    add("plan", "building-line", "rysunek planu", "Budynek w obszarze zabudowy", off.length ? "fail" : unknown ? "verify" : "pass",
      off.length ? off.map((x) => `${x.b.label}: ${sqm(x.out)} poza linią zabudowy lub strefą`).join("; ") : unknown || "Budynek nie przekracza linii zabudowy ani strefy.", off.map((x) => x.b.id));
  }

  const plot = plotArea(card);
  const footprint = areaOf(union([...buildings.map(shape), ...onExisting.flatMap((b) => intersect([b.polygon], [card.polygon]))]));
  const newFloor = buildings.reduce((sum, b) => sum + area(shape(b)) * (b.storeys ?? 1), 0);
  const grossFloorArea = newFloor + onExisting.reduce((sum, b) => sum + overlapArea([b.polygon], [card.polygon]) * (b.storeys ?? 1), 0);
  const plotShape = subtract([card.polygon], card.zones.filter((z) => z.road).flatMap((z) => z.polygons));
  const hard = union([...elements.map(shape), ...onExisting.map((b) => b.polygon)]);
  const usableArea = newFloor * skill.usableAreaFactor;
  const v = zoning.values;
  const requiredSpaces =
    skill.use === "single-family"
      ? v.parkingPerDwelling === null ? null : Math.ceil(v.parkingPerDwelling * dwellings - 1e-9)
      : v.parkingPer1000 === null ? null : Math.ceil((v.parkingPer1000 * usableArea) / 1000 - 1e-9);
  const metrics: Metrics = {
    plotArea: plot, footprint, coverage: (footprint / plot) * 100, floorAreaRatio: grossFloorArea / plot,
    green: Math.max(0, ((plot - overlapArea(hard, plotShape)) / plot) * 100), spaces: spacesOf(parking), requiredSpaces, grossFloorArea, usableArea,
  };
  const height = Math.max(0, ...buildings.map((b) => b.height ?? 0));

  const noHeight = buildings.filter((b) => b.height === undefined);
  const noStoreys = buildings.filter((b) => b.storeys === undefined);

  const limits = (level: "plan" | "general-plan", source: (key: ZoningKey) => string, onFail: Status, values: { coverage: number | null; ratio: number | null; green: number | null; height: number | null }) => {
    const suffix = onFail === "verify" ? " Plan miejscowy na to pozwala. Ustal, który limit obowiązuje." : "";
    const one = (id: string, key: ZoningKey, title: string, limit: number | null, actual: number, text: (n: number) => string, unknown = "") => {
      const isMin = key === "minGreen";
      if (limit === null) {
        if (level === "plan") add(level, `${level}-${id}`, source(key), title, "verify", "Brak limitu w zatwierdzonych parametrach.");
        return;
      }
      const ok = isMin ? actual >= limit - 0.005 : actual <= limit + 0.005;
      if (ok && unknown) return add(level, `${level}-${id}`, source(key), title, "verify", unknown, buildings.map((b) => b.id));
      add(level, `${level}-${id}`, source(key), title, ok ? "pass" : onFail, `${text(actual)}, ${isMin ? "minimum" : "maksimum"} ${text(limit)}.${ok ? "" : suffix}`, ok || id === "green" ? [] : buildings.map((b) => b.id));
    };
    one("coverage", "maxCoverage", "Powierzchnia zabudowy", values.coverage, metrics.coverage, pct);
    one("ratio", "maxFloorAreaRatio", "Intensywność zabudowy", values.ratio, metrics.floorAreaRatio, (n) => n.toFixed(2).replace(".", ","), noStoreys.length ? `Układ nie podaje liczby kondygnacji: ${named(noStoreys)}.` : "");
    one("green", "minGreen", "Powierzchnia biologicznie czynna", values.green, metrics.green, pct);
    one("height", "maxHeight", "Wysokość budynku", values.height, height, m, noHeight.length ? `Układ nie podaje wysokości: ${named(noHeight)}.` : "");
  };
  const origin = (key: ZoningKey) => (isAssumed(zoning, key) ? "założenie użytkownika" : `plan nr ${card.localPlan?.plan ?? "?"}`);
  limits("plan", origin, "fail", { coverage: v.maxCoverage, ratio: v.maxFloorAreaRatio, green: v.minGreen, height: v.maxHeight });
  const g = card.generalPlan;
  if (g) limits("general-plan", () => `plan ogólny, strefa ${g.zone}`, card.localPlan ? "verify" : "fail", { coverage: g.maxCoverage, ratio: g.maxFloorAreaRatio, green: g.minGreen, height: g.maxHeight });
  else if (missing("generalPlan")) add("general-plan", "general-plan", "plan ogólny", "Limity planu ogólnego", "verify", "Nie sprawdzono planu ogólnego.");

  const parkingSource = origin(skill.use === "single-family" ? "parkingPerDwelling" : "parkingPer1000");
  if (requiredSpaces === null) add("plan", "parking-count", parkingSource, "Liczba miejsc postojowych", "verify", "Brak wskaźnika w zatwierdzonych parametrach.");
  else if (skill.use === "service" && metrics.spaces >= requiredSpaces && rateNeedsReview(zoning, brief.buildingType))
    add("plan", "parking-count", parkingSource, "Liczba miejsc postojowych", "verify", `Jest ${metrics.spaces}, wymagane ${requiredSpaces}, ale wskaźnik nie był odczytany dla podanego typu zabudowy. Sprawdź go w zakładce „Plan”.`);
  else add("plan", "parking-count", parkingSource, "Liczba miejsc postojowych", metrics.spaces >= requiredSpaces ? "pass" : "fail", `Jest ${metrics.spaces}, wymagane ${requiredSpaces}.`, metrics.spaces >= requiredSpaces ? [] : parking.map((p) => p.id));

  const zoneSource = card.localPlan ? `plan nr ${card.localPlan.plan}` : "plan ogólny";
  if (!zoneAllows(card, skill.zones)) add("plan", "zone-use", zoneSource, "Przeznaczenie terenu", "fail", `Strefa ${card.localPlan?.zone || card.generalPlan?.zone} nie dopuszcza tego typu zabudowy.`);
  else if (!card.localPlan?.zone && (card.localPlan || missing("localPlans") || !card.generalPlan))
    add("plan", "zone-use", zoneSource, "Przeznaczenie terenu", "verify", "Nie ustalono przeznaczenia w planie miejscowym. Sprawdź, czy dopuszcza tę zabudowę.");

  const forms = zoning.allowedBuildings;
  if (forms.length && !forms.some((form) => (skill.forms ?? []).some((stem) => plain(form).includes(stem))))
    add("plan", "building-form", zoneSource, "Forma zabudowy", "verify", `Według odczytu modelu plan dopuszcza: ${forms.join(", ")}. Sprawdź w uchwale, czy dopuszcza też tę formę.`);

  if (brief.minArea !== null && buildings.length) {
    const enough = newFloor >= brief.minArea - 0.5;
    add("layout", "floor-area", "zamierzenie", "Wymagana powierzchnia kondygnacji", noStoreys.length ? "verify" : enough ? "pass" : "fail",
      noStoreys.length ? `Układ nie podaje liczby kondygnacji: ${named(noStoreys)}.` : `Jest ${sqm(newFloor)}, wymagane ${sqm(brief.minArea)}.`, enough ? [] : buildings.map((b) => b.id));
  }

  skill.rules.forEach((rule, i) => checkCompany(rule, `company-${i}`, elements, buildings, add));

  return { results, metrics, ok: !results.some((r) => r.status === "fail") };
}

export type Add = (level: Level, id: string, source: string, title: string, status: Status, detail: string, elements?: string[]) => void;

export function checkCompany(rule: CompanyRule, id: string, elements: LayoutElement[], buildings: LayoutElement[], add: Add) {
  const report = (title: string, bad: { text: string; ids: string[] }[], good: string) =>
    add("company", id, "standard firmy", title, bad.length ? "fail" : "pass", bad.length ? bad.map((b) => b.text).join("; ") : good, bad.flatMap((b) => b.ids));
  const of = (kind: ElementKind) => elements.filter((e) => e.kind === kind);
  switch (rule.type) {
    case "required": {
      const missing = rule.kinds.filter((k) => !of(k).length);
      return report("Wymagane elementy", missing.map((k) => ({ text: `Brakuje: ${KIND_NAMES[k]}`, ids: [] })), "Są wszystkie.");
    }
    case "count": {
      const n = of(rule.kind).length;
      const ok = n >= (rule.min ?? 0) && n <= (rule.max ?? Infinity);
      return report(`Liczba elementów: ${KIND_NAMES[rule.kind]}`, ok ? [] : [{ text: `Jest ${n}, dozwolone ${rule.min ?? 0}–${rule.max ?? "∞"}`, ids: of(rule.kind).map((e) => e.id) }], `Jest ${n}.`);
    }
    case "size": {
      const bad = of(rule.kind).filter((e) => {
        const [short, long] = rule.kind === "drive" || rule.kind === "path" ? [Math.min(e.width, e.depth), Math.max(e.width, e.depth)] : [e.width, e.depth];
        return short < (rule.minWidth ?? 0) - TOLERANCE || short > (rule.maxWidth ?? Infinity) + TOLERANCE || long < (rule.minDepth ?? 0) - TOLERANCE || long > (rule.maxDepth ?? Infinity) + TOLERANCE;
      });
      const range = (min?: number, max?: number) => (min === undefined && max === undefined ? "dowolna" : `${min ?? 0}–${max ?? "∞"} m`);
      const limits = `szerokość ${range(rule.minWidth, rule.maxWidth)}, długość ${range(rule.minDepth, rule.maxDepth)}`;
      return report(`Wymiary: ${KIND_NAMES[rule.kind]}`, bad.map((e) => ({ text: `${e.label}: ${m(e.width)} × ${m(e.depth)} (${limits})`, ids: [e.id] })), `Zgodne: ${limits}.`);
    }
    case "footprint": {
      const total = buildings.reduce((sum, b) => sum + b.width * b.depth, 0);
      const ok = total >= rule.min - 0.05 && total <= rule.max + 0.05;
      return report("Rzut budynku", ok ? [] : [{ text: `${sqm(total)}, dozwolone ${rule.min}–${rule.max} m²`, ids: buildings.map((b) => b.id) }], `${sqm(total)}.`);
    }
    case "storeys": {
      const bad = buildings.filter((b) => (b.storeys ?? 0) < rule.min || (b.storeys ?? 0) > rule.max);
      return report("Liczba kondygnacji", bad.map((b) => ({ text: `${b.label}: ${b.storeys ?? "brak"}, dozwolone ${rule.min}–${rule.max}`, ids: [b.id] })), `Od ${rule.min} do ${rule.max}.`);
    }
    case "dwellings": {
      const n = buildings.reduce((sum, b) => sum + (b.dwellings ?? 0), 0);
      const ok = n >= rule.min && n <= rule.max;
      return report("Liczba lokali", ok ? [] : [{ text: `Jest ${n}, dozwolone ${rule.min}–${rule.max}`, ids: buildings.map((b) => b.id) }], `Jest ${n}.`);
    }
    case "parking-space": {
      const bad = of("parking").filter((p) => {
        const n = p.spaces ?? 0;
        const fits = (w: number, d: number) => Math.floor((w + TOLERANCE) / rule.width) * Math.floor((d + TOLERANCE) / rule.depth);
        return n < 1 || Math.max(fits(p.width, p.depth), fits(p.depth, p.width)) < n;
      });
      return report("Miejsca mieszczą się na parkingu", bad.map((p) => ({ text: `${p.label}: ${p.spaces ?? 0} miejsc nie mieści się na ${m(p.width)} × ${m(p.depth)}`, ids: [p.id] })), `Miejsce ${m(rule.width)} × ${m(rule.depth)}.`);
    }
    case "min-distance":
    case "max-distance": {
      const min = rule.type === "min-distance";
      const bad = of(rule.from).flatMap((a) => {
        const d = Math.min(Infinity, ...of(rule.to).filter((b) => b.id !== a.id).map((b) => polygonDistance([shapeOf(a)], [shapeOf(b)])));
        if (!Number.isFinite(d)) return [];
        return (min ? d < rule.value - TOLERANCE : d > rule.value + TOLERANCE) ? [{ text: `${a.label}: ${m(d)}, ${min ? "minimum" : "maksimum"} ${m(rule.value)}`, ids: [a.id] }] : [];
      });
      return report(`Odległość: ${KIND_NAMES[rule.from]} – ${KIND_NAMES[rule.to]}`, bad, `${min ? "Minimum" : "Maksimum"} ${m(rule.value)}.`);
    }
  }
}
