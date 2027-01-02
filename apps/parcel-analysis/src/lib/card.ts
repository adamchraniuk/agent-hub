import { say } from "language";
import { measure } from "./geo/measure";
import {
  area, areaOf, bounds, capsule, dist, intersect, overlapArea, type Point, type Polygon, pointInPolygon, pointToSegment, type Segment, segments, signedArea, subtract,
} from "./geo/polygon";
import { LEAST_SHARED, sharedLength } from "./geo/join";
import { translate } from "./geo/projection";
import { named } from "./names";
import type { Project } from "./project";
import { largestZone, lotsOf } from "./zoneAreas";
import type { Edge, Note, ParcelCard, ParcelSources, PlanReading, PlotBeside, SitePlot, SourceName } from "./types";

export const ROAD_USE = /^(dr|Tp)$/;
const ROAD_ZONE = /KD|KR|KX|KPR/;
const EDGE_STEP = 0.5;
const SAMPLE = 0.1;
/** A line this close to the edge of the region runs along it and does not cut it. */
const RIM = 0.05;

/** Titles of gaps are kept in tasks, so they are translated with `named` when they are shown. */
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
  const sides = polygon.flatMap((ring, i) => {
    const outward = signedArea(ring) > 0 === (i === 0) ? 1 : -1;
    return segments(ring).map((segment) => ({ segment, outward }));
  });
  return sides.flatMap(({ segment: [a, b], outward }, side) => {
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
      out.push({ segment: [at(start / n), at(i / n)], side, normal, road: flags[start]! });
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

export const mainPlan = (sources: ParcelSources) => sources.localPlans.filter((p) => p.inForce).toSorted((a, b) => b.share - a.share)[0];

/** Percent of the plot from which one zone counts as the only one. A model does not see the rest exactly. */
const WHOLE = 95;

/** The corner of the box around the plot. */
export function originOf(polygon: Polygon): Point {
  const b = bounds(polygon[0]!);
  return [Math.floor(b.minX), Math.floor(b.minY)];
}

/** A reading of another plan, or of a drawing that the register gives no more, does not count. */
export const readingFor = (act: ReturnType<typeof mainPlan>, reading: PlanReading | null) =>
  act && reading?.plan === act.id && (!reading.drawing || !act.drawings || act.drawings.some((d) => d.url === reading.drawing)) ? reading : null;

const isRoad = (landUse: ParcelCard["landUse"]) => landUse.filter((u) => ROAD_USE.test(u.code)).reduce((sum, u) => sum + u.share, 0) > 0.5;

export const sitePlot = (card: ParcelCard): SitePlot => ({
  id: card.id, polygon: card.polygon, area: card.measurements.area, registeredArea: card.registeredArea, landUse: card.landUse,
  plan: card.localPlan?.plan ?? null, zone: card.localPlan?.zone ?? "", zoneByUser: !!card.localPlan?.zoneByUser, ...(card.localPlan?.zoneShare !== undefined && { zoneShare: card.localPlan.zoneShare }),
  documentUrl: card.localPlan?.documentUrl ?? null, general: card.generalPlan, road: isRoad(card.landUse),
});

function plotsBeside(polygon: Polygon, neighbours: ParcelCard["neighbours"], roads: Polygon[], buildings: ParcelCard["buildings"]): PlotBeside[] {
  const beside = new Map<string, PlotBeside>();
  for (const n of neighbours) {
    const shared = sharedLength(polygon, n.polygon);
    if (!n.id || !shared) continue;
    const known = beside.get(n.id);
    const now = {
      id: n.id, shared: shared + (known?.shared ?? 0),
      road: known?.road || overlapArea(roads, [n.polygon]) > area(n.polygon) / 2,
      sharesBuilding: known?.sharesBuilding || buildings.some((b) => b.onParcel && overlapArea([b.polygon], [n.polygon]) > 1),
    };
    beside.set(n.id, now);
  }
  return [...beside.values()].filter((n) => n.shared >= LEAST_SHARED).toSorted((a, b) => b.shared - a.shared);
}

export function buildCard(sources: ParcelSources, fromFixture: boolean, reading: PlanReading | null = null, origin = originOf(sources.polygon)): ParcelCard {
  const local = (p: Polygon) => translate(p, [-origin[0], -origin[1]]);
  const polygon = local(sources.polygon);
  const parcelArea = area(polygon);
  const unavailable = sources.unavailable ?? [];
  const failed = new Set([...sources.failures.map((f) => f.source), ...unavailable]);

  const roads = sources.landUse.filter((u) => ROAD_USE.test(u.code)).map((u) => local(u.polygon));
  const edges = classifyEdges(polygon, roads);

  const act = mainPlan(sources);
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

  const read = mainZone ? null : readingFor(act, reading);
  const mainRead = read?.zones.toSorted((x, y) => y.share - x.share).find((z) => !ROAD_ZONE.test(z.symbol));
  const zoneRead = mainRead?.symbol;
  const zoneShare = mainRead && mainRead.share < WHOLE ? mainRead.share : undefined;
  const buildingLines = [...sources.buildingLines.filter((l) => l.plan === planNumber), ...(read?.lines ?? []).map((l) => ({ plan: planNumber!, points: l.points, read: true }))]
    .map((l) => ({ plan: l.plan, ...("read" in l && { read: true }), points: l.points.map(([x, y]) => [x - origin[0], y - origin[1]] as Point) }));
  const { uncut } = cutByLines(mainZone ? zoneList.filter((z) => !z.road).flatMap((z) => z.polygons) : [polygon], buildingLines.map((l) => l.points));

  // The same shape can come with the data of two plots, so the shapes of one use are counted together.
  const landUse = [...new Set(sources.landUse.map((u) => u.code))]
    .map((code) => ({ code, share: overlapArea(sources.landUse.filter((u) => u.code === code).map((u) => local(u.polygon)), [polygon]) / parcelArea }))
    .filter((u) => u.share > 0.003).sort((x, y) => y.share - x.share);
  const buildings = sources.buildings.map((x) => {
    const shape = local(x.polygon);
    return { ...x, polygon: shape, onParcel: overlapArea([shape], [polygon]) > 1 };
  });
  const drafts = sources.localPlans.filter((p) => !p.inForce).map((p) => ({ title: p.title, status: p.status }));

  const gaps: Note[] = sources.failures.map((f) => ({ id: `failure-${f.source}`, title: FAILURE_TITLES[f.source], detail: say(`Usługa nie odpowiedziała poprawnie (${named(f.message)}). Odśwież kartę lub sprawdź ręcznie.`, `The service did not answer correctly (${named(f.message)}). Refresh the card or check by hand.`) }));
  const gap = (id: string, title: string, detail: string) => gaps.push({ id, title, detail });
  if (!sources.registeredArea) gap("registered-area", "Powierzchnia ewidencyjna", say("Usługa krajowa nie podaje jej dla tej działki. Do porównania potrzebny jest wypis z rejestru gruntów.", "The national service does not give it for this plot. To compare, you need an extract from the land register."));
  gap("boundary-accuracy", "Dokładność punktów granicznych", say("Nie jest publikowana. Wymiary do projektu musi potwierdzić geodeta.", "It is not published. A surveyor must confirm the dimensions for a design."));
  if (!act && !failed.has("localPlans"))
    gap("no-local-plan", "Brak obowiązującego planu miejscowego", say("Parametry zabudowy trzeba ustalić w decyzji o warunkach zabudowy. Układ powstaje na założeniach.", "The limits for building have to be set in a planning decision (“warunki zabudowy”). The layout rests on assumptions."));
  const roadFound = edges.some((e) => e.road);
  if (unavailable.includes("landUse"))
    gap("roads-not-listed", roadFound ? "Droga rozpoznana po osi ulicy" : "Nie wiadomo, gdzie jest droga", say(`Ten powiat nie podaje w rejestrze krajowym, które działki są drogami. ${roadFound ? "Drogę wskazuje przebieg ulicy z rejestru adresów. Porównaj ją ze zdjęciem." : "Wskaż zjazd na rysunku w zakładce „Zamierzenie”."}`, `This county does not say in the national register which plots are roads. ${roadFound ? "The road comes from the line of the street in the address register. Compare it with the photo." : "Point to the access on the drawing in the “Brief” tab."}`));
  if (unavailable.includes("localPlans"))
    gap("plans-not-listed", "Plan miejscowy do sprawdzenia w gminie", say("Ta gmina nie wpisała do rejestru krajowego żadnego planu, więc nie wiadomo, czy jakiś tu obowiązuje.", "This municipality has entered no plan in the national register, so it is not known whether one is in force here."));
  const hasDrawing = act?.drawings ? act.drawings.length > 0 : !fromFixture;
  if (zoneShare !== undefined) gap("mixed-zones", "Działka leży w kilku strefach planu", say(`Strefa ${zoneRead} obejmuje według odczytu ${Math.round(zoneShare)}% działki. Granic stref na działce nie znamy, więc limity i obszar zabudowy trzeba sprawdzić na rysunku planu.`, `By the reading, zone ${zoneRead} covers ${Math.round(zoneShare)}% of the plot. The boundaries of the zones on the plot are not known, so the limits and the area for building have to be checked on the drawing of the plan.`));
  if (read?.zones.length) {
    const shares = read.zones.map((z) => `${z.symbol} (${Math.round(z.share)}%)`).join(", ");
    gap("read-from-drawing", "Strefa i linie zabudowy odczytane z rysunku planu", say(`Odczytał je model: ${shares}, linie zabudowy: ${read.lines.length}. ${read.inResolution ? "Symbol jest w uchwale." : "Uchwała to skan, więc symbolu nie dało się w niej sprawdzić."} Włącz na rysunku warstwę „Rysunek planu” i porównaj.`, `The model read them: ${shares}, building lines: ${read.lines.length}. ${read.inResolution ? "The symbol is in the resolution." : "The resolution is a scan, so the symbol could not be looked up in it."} Turn on the layer “Drawing of the plan” and compare.`));
  } else if (act && unavailable.includes("zones"))
    gap("no-zone", "Symbol strefy i linie zabudowy", hasDrawing
      ? say(`Plan „${act.title}” obowiązuje. Gmina podaje jego strefy tylko na rysunku. Model odczyta go w zakładce „Plan”.`, `The plan “${act.title}” is in force. The municipality gives its zones only on a drawing. The model reads it in the “Plan” tab.`)
      : say(`Plan „${act.title}” obowiązuje, ale rejestr nie podaje jego rysunku. Odczytaj symbol w gminie i wpisz go w zakładce „Plan”.`, `The plan “${act.title}” is in force, but the register does not give its drawing. Find the symbol at the municipality and type it in the “Plan” tab.`));
  if (act && !mainZone && !zoneRead && !failed.has("zones"))
    gap("no-zone", "Brak przeznaczenia w danych miasta", say(`Plan „${act.title}” obowiązuje, ale warstwa przeznaczeń go nie zawiera. Odczytaj symbol z rysunku planu.`, `The plan “${act.title}” is in force, but the zoning layer does not have it. Read the symbol from the drawing of the plan.`));
  if (act && act.share < 0.995) gap("partial-plan", "Plan obejmuje część działki", say(`Plan miejscowy obejmuje ${Math.round(act.share * 100)}% powierzchni.`, `The local plan covers ${Math.round(act.share * 100)}% of the area.`));
  if (uncut) gap("open-line", "Linia zabudowy kończy się na działce", say("Nie dzieli działki na dwie części, więc jej przebieg trzeba sprawdzić na rysunku planu.", "It does not divide the plot into two parts, so its course has to be checked on the drawing of the plan."));
  if (!failed.has("landUse") && !roadFound)
    gap("no-road", "Brak sąsiadującej drogi", say("Żadna granica nie przylega do działki drogowej. Dostęp do drogi trzeba wyjaśnić.", "No boundary touches a road plot. Access to a road has to be clarified."));
  else gap("access", "Zjazd na działkę", mainZone && zoneList.some((z) => z.road)
    ? say("Część działki leży w pasie planowanej drogi. Lokalizację zjazdu musi potwierdzić zarządca drogi.", "A part of the plot lies in the strip of a planned road. The road authority must confirm the place of the access.")
    : say("Lokalizację zjazdu musi potwierdzić zarządca drogi.", "The road authority must confirm the place of the access."));
  if (!failed.has("buildings") && !buildings.some((x) => x.onParcel))
    gap("current-use", "Obecne zagospodarowanie", say("Ewidencja nie pokazuje budynków na działce. Porównaj ze zdjęciem lotniczym, bo obiekty niebędące budynkami, np. plac zabaw, nie są w niej widoczne.", "The register shows no buildings on the plot. Compare it with the aerial photo, because things that are not buildings, such as a playground, are not in it."));

  if (!failed.has("buildings"))
    gap("neighbour-buildings", "Budynki w sąsiedztwie", say(`Ewidencja pokazuje ${buildings.filter((x) => !x.onParcel).length} w promieniu 30 m. Nowych domów może w niej jeszcze nie być, więc porównaj ze zdjęciem lotniczym.`, `The register shows ${buildings.filter((x) => !x.onParcel).length} within 30 m. New houses may not be in it yet, so compare it with the aerial photo.`));

  const neighbours = sources.neighbours.map((n) => ({ id: n.id, polygon: local(n.polygon) }));
  const lines = buildingLines.flatMap((l) => (l.read ? [{ ...l, read: true }] : []));
  const card: ParcelCard = {
    id: sources.id, region: sources.region, commune: sources.commune ?? "", crs: sources.crs ?? "EPSG:2179", registeredArea: sources.registeredArea ?? null, fetchedAt: sources.fetchedAt, fromFixture, origin, polygon,
    plots: [], joins: [], around: plotsBeside(polygon, neighbours, roads, buildings),
    measurements: measure(polygon), edges, neighbours, buildings, landUse,
    zones: zoneList, buildingLines, openLine: uncut > 0, ...(lines.length > 0 && { readLines: { lines, open: gaps.find((g) => g.id === "open-line") ?? null } }), failed: [...failed],
    localPlan: act ? { plan: planNumber!, zone: mainZone?.symbol ?? zoneRead ?? "", title: act.title, documentUrl: act.documentUrl, ...(!mainZone && { zoneByUser: true, zoneRead, ...(zoneShare !== undefined && { zoneShare }) }), drawing: hasDrawing } : null,
    drafts, generalPlan: sources.generalPlan, terrain: slopeOf(sources.heights), gaps,
  };
  return { ...card, plots: [sitePlot(card)] };
}

/** Adds what the user knows and no public service gives: the zone of the plan and the side with the road. */
export function withUser(card: ParcelCard, { zoneSymbol, zoneSymbols, assumptions, withoutReadLines }: Pick<Project, "zoneSymbol" | "zoneSymbols" | "assumptions" | "withoutReadLines">): ParcelCard {
  const { localPlan } = card;
  const edges = card.edges.map((e): Edge => (e.byUser ? { ...e, road: false, byUser: undefined } : e));
  const { access } = assumptions;
  const at = access && card.failed.includes("landUse") && !edges.some((e) => e.road)
    ? edges.toSorted((a, b) => pointToSegment(access, a.segment) - pointToSegment(access, b.segment))[0] : undefined;
  const { readLines } = card;
  const open = readLines && !withoutReadLines ? readLines.open : null;
  const typed = localPlan?.zoneByUser || !localPlan?.zone ? zoneSymbol?.trim() : undefined;
  const plots = card.plots.map((p) => {
    if (!p.plan || !p.zoneByUser) return p;
    const symbol = p.id === card.id ? zoneSymbol : zoneSymbols?.[p.id];
    return { ...p, zone: symbol?.trim() || p.zone };
  });
  return {
    ...card, plots,
    ...(readLines && {
      buildingLines: [...card.buildingLines.filter((l) => !l.read), ...(withoutReadLines ? [] : readLines.lines)], openLine: open !== null,
      gaps: [...card.gaps.filter((g) => g.id !== "open-line"), ...(open ? [open] : [])],
    }),
    edges: edges.map((e): Edge => (e === at ? { ...e, road: true, byUser: true } : e)),
    localPlan: localPlan && (!localPlan.zone || localPlan.zoneByUser) ? { ...localPlan, zone: (plots.length > 1 ? largestZone(plots, localPlan.plan) : typed) || localPlan.zoneRead || "", zoneByUser: true } : localPlan,
  };
}

/** The ground without road zones and without road plots. Plan ratios refer to it. */
export const plotGround = (card: ParcelCard): Polygon[] => {
  const lots = lotsOf(card);
  return subtract(lots.length < card.plots.length ? lots.map((p) => p.polygon) : [card.polygon], card.zones.filter((z) => z.road).flatMap((z) => z.polygons));
};
export const plotArea = (card: ParcelCard) =>
  lotsOf(card).length < card.plots.length ? areaOf(plotGround(card)) : card.measurements.area * (1 - card.zones.filter((z) => z.road).reduce((sum, z) => sum + z.share, 0));
