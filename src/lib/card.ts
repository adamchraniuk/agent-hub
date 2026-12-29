import { measure } from "./geo/measure";
import {
  area, areaOf, bounds, capsule, dist, intersect, overlapArea, type Point, type Polygon, pointInPolygon, pointToSegment, type Segment, segments, signedArea, subtract,
} from "./geo/polygon";
import { translate } from "./geo/projection";
import type { Project } from "./project";
import type { Edge, Note, ParcelCard, ParcelSources, SourceName } from "./types";

const ROAD_USE = /^(dr|Tp)$/;
const ROAD_ZONE = /KD|KR|KX|KPR/;
const EDGE_STEP = 0.5;
const SAMPLE = 0.1;
/** A line this close to the edge of the region runs along it and does not cut it. */
const RIM = 0.05;

const FAILURE_TITLES: Record<SourceName, string> = {
  neighbours: "Brak danych o sąsiednich działkach",
  buildings: "Brak danych o budynkach",
  landUse: "Brak danych o użytkach i drogach",
  zones: "Brak przeznaczenia terenu",
  buildingLines: "Brak linii zabudowy",
  localPlans: "Nie sprawdzono planów miejscowych",
  generalPlan: "Nie sprawdzono planu ogólnego",
  heights: "Brak wysokości terenu",
};

/** Splits the boundary where a road starts or stops touching it. */
export function classifyEdges(polygon: Polygon, roads: Polygon[]): Edge[] {
  const ring = polygon[0]!;
  const outward = signedArea(ring) > 0 ? 1 : -1;
  return segments(ring).flatMap(([a, b], side) => {
    const length = dist(a, b);
    const n = Math.max(1, Math.round(length / EDGE_STEP));
    const normal: Point = [(outward * (b[1] - a[1])) / length, (-outward * (b[0] - a[0])) / length];
    const at = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const flags = Array.from({ length: n }, (_, i) => {
      const p = at((i + 0.5) / n);
      const probe: Point = [p[0] + normal[0] * 0.3, p[1] + normal[1] * 0.3];
      return roads.some((r) => pointInPolygon(probe, r));
    });
    const out: Edge[] = [];
    let start = 0;
    for (let i = 1; i <= n; i++) {
      if (i < n && flags[i] === flags[start]) continue;
      out.push({ segment: [at(start / n), at(i / n)], side, road: flags[start]! });
      start = i;
    }
    return out;
  });
}

function entersRegion([a, b]: Segment, region: Polygon[]): boolean {
  const rim = region.flatMap((p) => p.flatMap(segments));
  const n = Math.max(1, Math.ceil(dist(a, b) / SAMPLE));
  return Array.from({ length: n + 1 }, (_, i): Point => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])
    .some((p) => region.some((r) => pointInPolygon(p, r)) && rim.every((s) => pointToSegment(p, s) > RIM));
}

/** The side of the building lines where a building may stand: the largest piece that is left after cutting along them. */
export function cutByLines(region: Polygon[], lines: Point[][]): { region: Polygon[]; uncut: number } {
  let pieces = region;
  let uncut = 0;
  for (const line of lines) {
    const parts = line.slice(1).map((p, i): Segment => [line[i]!, p]);
    if (!parts.some((s) => entersRegion(s, pieces))) continue;
    const strip = parts.map((s) => capsule(s, 0.0005));
    const before = pieces.length;
    const cut = subtract(pieces, strip);
    if (cut.length <= before) uncut++;
    pieces = cut;
  }
  if (pieces === region) return { region, uncut };
  const largest = pieces.toSorted((a, b) => area(b) - area(a))[0];
  return { region: largest ? [largest] : [], uncut };
}

function slopeOf(heights: ParcelSources["heights"]): ParcelCard["terrain"] {
  if (heights.length < 3) return null;
  const n = heights.length;
  const mean = (f: (h: (typeof heights)[number]) => number) => heights.reduce((s, h) => s + f(h), 0) / n;
  const [mx, my, mz] = [mean((h) => h.point[0]), mean((h) => h.point[1]), mean((h) => h.value)];
  let [xx, xy, yy, xz, yz] = [0, 0, 0, 0, 0];
  for (const { point, value } of heights) {
    const [x, y, z] = [point[0] - mx, point[1] - my, value - mz];
    xx += x * x; xy += x * y; yy += y * y; xz += x * z; yz += y * z;
  }
  const det = xx * yy - xy * xy;
  if (Math.abs(det) < 1e-6) return null;
  const values = heights.map((h) => h.value);
  return {
    min: Math.min(...values), max: Math.max(...values),
    slope: Math.hypot((xz * yy - yz * xy) / det, (yz * xx - xz * xy) / det) * 100,
  };
}

export function buildCard(sources: ParcelSources, fromFixture: boolean): ParcelCard {
  const b = bounds(sources.polygon[0]!);
  const origin: Point = [Math.floor(b.minX), Math.floor(b.minY)];
  const local = (p: Polygon) => translate(p, [-origin[0], -origin[1]]);
  const polygon = local(sources.polygon);
  const parcelArea = area(polygon);
  const shareOf = (p: Polygon[]) => overlapArea(p, [polygon]) / parcelArea;
  const unavailable = sources.unavailable ?? [];
  const failed = new Set([...sources.failures.map((f) => f.source), ...unavailable]);

  const roads = sources.landUse.filter((u) => ROAD_USE.test(u.code)).map((u) => local(u.polygon));
  const edges = classifyEdges(polygon, roads);

  const act = sources.localPlans.filter((p) => p.inForce).toSorted((x, y) => y.share - x.share)[0];
  const planNumber = act ? (/^\d+/.exec(act.id)?.[0] ?? act.id) : null;
  const zones = new Map<string, ParcelCard["zones"][number]>();
  for (const z of sources.zones) {
    if (z.plan !== planNumber) continue;
    const polygons = intersect([local(z.polygon)], [polygon]);
    const share = areaOf(polygons) / parcelArea;
    if (share < 0.003) continue;
    const known = zones.get(z.symbol);
    if (known) {
      known.share += share;
      known.polygons.push(...polygons);
    } else zones.set(z.symbol, { plan: z.plan, symbol: z.symbol, description: z.description, share, road: ROAD_ZONE.test(z.symbol), polygons });
  }
  const zoneList = [...zones.values()].sort((x, y) => y.share - x.share);
  const mainZone = zoneList.find((z) => !z.road);

  const buildingLines = sources.buildingLines
    .filter((l) => l.plan === planNumber)
    .map((l) => ({ plan: l.plan, points: l.points.map(([x, y]) => [x - origin[0], y - origin[1]] as Point) }));
  const { uncut } = cutByLines(mainZone ? zoneList.filter((z) => !z.road).flatMap((z) => z.polygons) : [polygon], buildingLines.map((l) => l.points));

  const landUse = new Map<string, number>();
  for (const u of sources.landUse) {
    const share = shareOf([local(u.polygon)]);
    if (share > 0.003) landUse.set(u.code, (landUse.get(u.code) ?? 0) + share);
  }
  const buildings = sources.buildings.map((x) => {
    const shape = local(x.polygon);
    return { ...x, polygon: shape, onParcel: overlapArea([shape], [polygon]) > 1 };
  });
  const drafts = sources.localPlans.filter((p) => !p.inForce).map((p) => ({ title: p.title, status: p.status }));

  const gaps: Note[] = sources.failures.map((f) => ({ id: `failure-${f.source}`, title: FAILURE_TITLES[f.source], detail: `Usługa nie odpowiedziała poprawnie (${f.message}). Odśwież kartę lub sprawdź ręcznie.` }));
  const gap = (id: string, title: string, detail: string) => gaps.push({ id, title, detail });
  if (!sources.registeredArea) gap("registered-area", "Powierzchnia ewidencyjna", "Usługa krajowa nie podaje jej dla tej działki. Do porównania potrzebny jest wypis z rejestru gruntów.");
  gap("boundary-accuracy", "Dokładność punktów granicznych", "Nie jest publikowana. Wymiary do projektu musi potwierdzić geodeta.");
  if (!act && !failed.has("localPlans"))
    gap("no-local-plan", "Brak obowiązującego planu miejscowego", "Parametry zabudowy trzeba ustalić w decyzji o warunkach zabudowy. Układ powstaje na założeniach.");
  const roadFound = edges.some((e) => e.road);
  if (unavailable.includes("landUse"))
    gap("roads-not-listed", roadFound ? "Droga rozpoznana po osi ulicy" : "Nie wiadomo, gdzie jest droga", `Ten powiat nie podaje w rejestrze krajowym, które działki są drogami. ${roadFound ? "Drogę wskazuje przebieg ulicy z rejestru adresów. Porównaj ją ze zdjęciem." : "Wskaż zjazd na rysunku w zakładce „Zamierzenie”."}`);
  if (unavailable.includes("localPlans"))
    gap("plans-not-listed", "Plan miejscowy do sprawdzenia w gminie", "Ta gmina nie wpisała do rejestru krajowego żadnego planu, więc nie wiadomo, czy jakiś tu obowiązuje.");
  if (act && unavailable.includes("zones"))
    gap("no-zone", "Symbol strefy i linie zabudowy", `Plan „${act.title}” obowiązuje, ale poza Białymstokiem żadna publiczna usługa nie podaje jego stref i linii zabudowy. Odczytaj symbol z rysunku planu i wpisz go w zakładce „Plan”.`);
  if (act && !mainZone && !failed.has("zones"))
    gap("no-zone", "Brak przeznaczenia w danych miasta", `Plan „${act.title}” obowiązuje, ale warstwa przeznaczeń go nie zawiera. Odczytaj symbol z rysunku planu.`);
  if (act && act.share < 0.995) gap("partial-plan", "Plan obejmuje część działki", `Plan miejscowy obejmuje ${Math.round(act.share * 100)}% powierzchni.`);
  if (uncut) gap("open-line", "Linia zabudowy kończy się na działce", "Nie dzieli działki na dwie części, więc jej przebieg trzeba sprawdzić na rysunku planu.");
  if (!failed.has("landUse") && !roadFound)
    gap("no-road", "Brak sąsiadującej drogi", "Żadna granica nie przylega do działki drogowej. Dostęp do drogi trzeba wyjaśnić.");
  else gap("access", "Zjazd na działkę", mainZone && zoneList.some((z) => z.road)
    ? "Część działki leży w pasie planowanej drogi. Lokalizację zjazdu musi potwierdzić zarządca drogi."
    : "Lokalizację zjazdu musi potwierdzić zarządca drogi.");
  if (!failed.has("buildings") && !buildings.some((x) => x.onParcel))
    gap("current-use", "Obecne zagospodarowanie", "Ewidencja nie pokazuje budynków na działce. Porównaj ze zdjęciem lotniczym, bo obiekty niebędące budynkami, np. plac zabaw, nie są w niej widoczne.");

  if (!failed.has("buildings"))
    gap("neighbour-buildings", "Budynki w sąsiedztwie", `Ewidencja pokazuje ${buildings.filter((x) => !x.onParcel).length} w promieniu 30 m. Nowych domów może w niej jeszcze nie być, więc porównaj ze zdjęciem lotniczym.`);

  return {
    id: sources.id, region: sources.region, commune: sources.commune ?? "Białystok", crs: sources.crs ?? "EPSG:2179", registeredArea: sources.registeredArea ?? null, fetchedAt: sources.fetchedAt, fromFixture, origin, polygon,
    measurements: measure(polygon), edges,
    neighbours: sources.neighbours.map((n) => ({ id: n.id, polygon: local(n.polygon) })),
    buildings, landUse: [...landUse].map(([code, share]) => ({ code, share })).sort((x, y) => y.share - x.share),
    zones: zoneList, buildingLines, openLine: uncut > 0, failed: [...failed],
    localPlan: act ? { plan: planNumber!, zone: mainZone?.symbol ?? "", title: act.title, documentUrl: act.documentUrl } : null,
    drafts, generalPlan: sources.generalPlan, terrain: slopeOf(sources.heights), gaps,
  };
}

/** Adds what the user knows and no public service gives: the zone of the plan and the side with the road. */
export function withUser(card: ParcelCard, { zoneSymbol, assumptions }: Pick<Project, "zoneSymbol" | "assumptions">): ParcelCard {
  const { localPlan } = card;
  const edges = card.edges.map((e): Edge => (e.byUser ? { segment: e.segment, side: e.side, road: false } : e));
  const { access } = assumptions;
  const at = access && card.failed.includes("landUse") && !edges.some((e) => e.road)
    ? edges.toSorted((a, b) => pointToSegment(access, a.segment) - pointToSegment(access, b.segment))[0] : undefined;
  return {
    ...card,
    edges: edges.map((e): Edge => (e === at ? { ...e, road: true, byUser: true } : e)),
    localPlan: localPlan && (!localPlan.zone || localPlan.zoneByUser) ? { ...localPlan, zone: zoneSymbol?.trim() ?? "", zoneByUser: true } : localPlan,
  };
}

/** Area that road zones do not take. Plan ratios refer to it. */
export const plotArea = (card: ParcelCard) =>
  card.measurements.area * (1 - card.zones.filter((z) => z.road).reduce((sum, z) => sum + z.share, 0));
