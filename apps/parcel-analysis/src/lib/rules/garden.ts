import { type Both, say } from "language";
import { plotArea, plotGround } from "../card";
import { isAssumed } from "../agent/zoning";
import { unrealSize } from "../garden/dimensions";
import { clashesIn } from "../garden/needs";
import { chosenPiece } from "../garden/pieces/known";
import { plantsOf } from "../garden/plants";
import { area, areaOf, capsule, dist, intersect, overlapArea, type Polygon, polygonDistance, segmentDistance, segments, subtract, union } from "../geo/polygon";
import type { Assumptions, ElementKind, Layout, LayoutElement, ParcelCard, Zoning } from "../types";
import { type Add, checkCompany, checkInnerLines, checkSeveralPlans, type CheckResult, m, pct, reachable, type RuleResult, shapeOf, sqm } from "./check";
import type { SkillRules } from "./skillRules";

export const GARDEN_NOT_CHECKED: Both<string[]> = {
  pl: [
    "rury i kable w ziemi",
    "rodzaj gleby, spadki terenu i odpływ wody",
    "dokładne nasłonecznienie i cień sąsiednich budynków",
    "drzwi, okna tarasowe i bramy: ewidencja ich nie podaje",
    "formalności dla wiaty, altany i oczka wodnego",
    "odporność roślin na mróz i to, czy gleba im pasuje",
    "uzgodnienia z sąsiadem przy granicy",
  ],
  en: [
    "pipes and cables in the ground",
    "type of soil, slopes and drainage of water",
    "exact sunlight and the shade of buildings nearby",
    "doors, terrace windows and gates: the register does not give them",
    "formalities for a carport, a gazebo and a pond",
    "hardiness of the plants, and whether the soil suits them",
    "agreements with the neighbour at the boundary",
  ],
};

/** Agreed look of a finished bed: less than this and it reads as bare soil. */
const MIN_COVER = 0.4;
const GROUND = new Set<ElementKind>(["bed", "hedge", "terrace", "path", "drive", "parking", "carport", "gazebo", "shed", "water", "waste"]);
const PAVED = new Set<ElementKind>(["terrace", "path", "drive", "parking"]);
const ROOFED = new Set<ElementKind>(["carport", "gazebo", "shed"]);
const allowedPairs: [ElementKind[], ElementKind[]][] = [
  [["terrace", "path", "drive", "parking"], ["terrace", "path", "drive", "parking"]],
  [["carport"], ["drive", "parking"]],
  [["gazebo"], ["terrace"]],
];
const mayOverlap = (a: ElementKind, b: ElementKind) => allowedPairs.some(([p, q]) => (p.includes(a) && q.includes(b)) || (p.includes(b) && q.includes(a)));

const isFire = (e: LayoutElement) => {
  const piece = chosenPiece(e);
  return piece ? !!piece.traits.fire : e.item === "firepit";
};

/** How far from the boundary a thing must stand, and the id of the rule that says so. */
export function boundaryLimit(e: LayoutElement): { rule: string; metres: number } | null {
  if (isFire(e)) return { rule: "fire", metres: 3 };
  if (e.existing) return null;
  if (e.kind === "terrace") return { rule: "boundary-terrace", metres: 1.5 };
  return ROOFED.has(e.kind) ? { rule: "boundary-roof", metres: 3 } : null;
}
export const tooClose = (distance: number, e: LayoutElement) => distance < (boundaryLimit(e)?.metres ?? 0) - 0.01;

/** To the boundary with other plots. The one with a road does not count. */
export const toBoundary = (card: ParcelCard, e: LayoutElement) =>
  Math.min(Infinity, ...card.edges.filter((x) => !x.road).flatMap((x) => segments(shapeOf(e)).map((s) => segmentDistance(s, x.segment))));

const housesOn = (card: ParcelCard) => card.buildings.filter((b) => b.onParcel).flatMap((b) => intersect([b.polygon], [card.polygon]));
/** From a fire to the house and to everything with a roof. */
export const toRoofs = (card: ParcelCard, elements: LayoutElement[], e: LayoutElement) =>
  Math.min(Infinity, ...[...housesOn(card), ...elements.filter((x) => ROOFED.has(x.kind) && !x.existing).map((x): Polygon => [shapeOf(x)])].map((p) => polygonDistance([shapeOf(e)], p)));

/** Fires that a thing with a roof stands too close to. */
export const firesTooClose = (elements: LayoutElement[], e: LayoutElement) =>
  ROOFED.has(e.kind) && !e.existing ? elements.filter((f) => f.id !== e.id && isFire(f) && tooClose(polygonDistance([shapeOf(f)], [shapeOf(e)]), f)) : [];

/** How much of the plot is paved and how much stays green, in square metres. Shapes that lie on each other count once. */
export function groundOf(card: ParcelCard, elements: LayoutElement[]): { paved: number; green: number } {
  const shapes = (kinds: (kind: ElementKind) => boolean) => elements.filter((e) => kinds(e.kind)).map((e): Polygon => [shapeOf(e)]);
  const hard = union([...housesOn(card), ...shapes((kind) => PAVED.has(kind) || ROOFED.has(kind) || kind === "waste")]);
  return { paved: areaOf(intersect(union(shapes((kind) => PAVED.has(kind))), [card.polygon])), green: plotArea(card) - overlapArea(hard, plotGround(card)) };
}

const sourceOf = (card: ParcelCard, zoning: Zoning, key: "maxCoverage" | "minGreen") =>
  !isAssumed(zoning, key) ? `plan nr ${card.localPlan?.plan ?? "?"}` : zoning.origin === "general-plan" ? "plan ogólny" : "założenie użytkownika";
const GREEN_SLACK = 0.05;

/** The least green area of this plot. Null when nothing says it. */
export function greenLimit(card: ParcelCard, zoning: Zoning): { percent: number; area: number; source: string } | null {
  const percent = zoning.values.minGreen;
  return percent === null ? null : { percent, area: (plotArea(card) * percent) / 100, source: sourceOf(card, zoning, "minGreen") };
}
export const enoughGreen = (card: ParcelCard, green: number, limit: { percent: number }) => (green / plotArea(card)) * 100 >= limit.percent - GREEN_SLACK;

export function checkGarden(card: ParcelCard, zoning: Zoning, skill: SkillRules, assumptions: Assumptions, layout: Layout): CheckResult {
  const results: RuleResult[] = [];
  const add: Add = (level, id, source, title, status, detail, elements = []) => results.push({ id, level, source, title, status, detail, elements });
  const elements = layout.elements;
  const of = (...kinds: ElementKind[]) => elements.filter((e) => kinds.includes(e.kind));
  const shape = (e: LayoutElement): Polygon => [shapeOf(e)];
  const houses = housesOn(card);
  const design = "zasada projektowa";

  const outside = elements.filter((e) => !e.existing).map((e) => ({ e, out: areaOf(subtract([shape(e)], [card.polygon])) })).filter((x) => x.out > 0.1);
  add("layout", "inside", "geometria", "Wszystko mieści się na działce", outside.length ? "fail" : "pass",
    outside.length ? outside.map((x) => say(`${x.e.label}: ${sqm(x.out)} poza działką`, `${x.e.label}: ${sqm(x.out)} outside the plot`)).join("; ") : say("Także korony drzew po wyrośnięciu.", "Also the crowns of grown trees."), outside.map((x) => x.e.id));

  const onHouse = elements.map((e) => ({ e, shared: overlapArea([shape(e)], houses) })).filter((x) => x.shared > (x.e.kind === "tree" ? 0.5 : 0.1));
  add("layout", "existing", "ewidencja", "Ogród omija budynek", onHouse.length ? "fail" : card.failed.includes("buildings") ? "verify" : "pass",
    onHouse.length ? onHouse.map((x) => say(`${x.e.label}: ${sqm(x.shared)} na budynku`, `${x.e.label}: ${sqm(x.shared)} on the building`)).join("; ") : card.failed.includes("buildings") ? say("Nie pobrano danych o budynkach.", "The data about buildings was not loaded.") : say("Nic nie wchodzi na obrys budynku.", "Nothing goes over the outline of the building."), onHouse.map((x) => x.e.id));

  const clashes: { a: LayoutElement; b: LayoutElement; shared: number }[] = [];
  elements.forEach((a, i) => {
    for (const b of elements.slice(i + 1)) {
      const kinds = [a.kind, b.kind];
      const other = a.kind === "furniture" || a.kind === "tree" ? b.kind : a.kind;
      const [p, q] = [a, b].map((e) => (e.kind === "tree" ? [capsule([[e.x, e.y], [e.x, e.y]], 0.2)] : [shape(e)]));
      if (kinds.includes("tree")) {
        if (a.kind === b.kind) {
          if (dist([a.x, a.y], [b.x, b.y]) < (a.width + b.width) * 0.35) clashes.push({ a, b, shared: overlapArea([shape(a)], [shape(b)]) });
          continue;
        }
        if (other === "bed" || other === "terrace") continue;
        if (ROOFED.has(other)) {
          const shared = overlapArea([shape(a)], [shape(b)]);
          if (shared > 0.5) clashes.push({ a, b, shared });
          continue;
        }
      } else if (kinds.includes("furniture")) {
        if (a.kind !== b.kind && (other === "terrace" || other === "gazebo")) continue;
      } else if (!GROUND.has(a.kind) || !GROUND.has(b.kind) || mayOverlap(a.kind, b.kind)) continue;
      const shared = overlapArea(p!, q!);
      if (shared > 0.1) clashes.push({ a, b, shared });
    }
  });
  add("layout", "overlap", "geometria", "Elementy na siebie nie nachodzą", clashes.length ? "fail" : "pass",
    clashes.length ? clashes.map((c) => say(`${c.a.label} i ${c.b.label}: ${sqm(c.shared)}`, `${c.a.label} and ${c.b.label}: ${sqm(c.shared)}`)).join("; ") : say("Meble mogą stać na tarasie i pod altaną, drzewa mogą rosnąć na rabacie.", "Furniture may stand on a terrace and under a gazebo, trees may grow in a bed."), clashes.flatMap((c) => [c.a.id, c.b.id]));

  const furnished = of("gazebo").filter((e) => chosenPiece(e)?.traits.full);
  if (furnished.length) {
    const twice = furnished.flatMap((g) => of("furniture").filter((f) => overlapArea([shape(f)], [shape(g)]) > 0.1).map((f) => ({ g, f })));
    add("layout", "gazebo-full", design, "Pod umeblowaną altaną nie ma drugich mebli", twice.length ? "fail" : "pass",
      twice.length ? twice.map(({ g, f }) => say(`${g.label} ma już własne wyposażenie albo brak w niej miejsca, a stoi tam jeszcze: ${f.label}. Wybierz inną altanę albo przenieś mebel`, `${g.label} has furniture of its own or no room inside, and this stands there too: ${f.label}. Choose another gazebo or move the furniture`)).join("; ") : say("Zachowane.", "Kept."), [...new Set(twice.flatMap(({ g, f }) => [g.id, f.id]))]);
  }

  const unreal = elements.flatMap((e) => { const text = unrealSize(e); return text ? [{ e, text }] : []; });
  add("layout", "real-sizes", design, "Rzeczy mają prawdziwe rozmiary", unreal.length ? "fail" : "pass",
    unreal.length ? unreal.map((x) => x.text).join("; ") : say("Meble, miejsca na auto, altany, domki i ścieżki.", "Furniture, places for cars, gazebos, sheds and paths."), unreal.map((x) => x.e.id));

  const crowded = elements.filter((e) => e.kind !== "tree").flatMap((e) => {
    const placed = plantsOf(e);
    return (e.plants ?? []).flatMap((p, i) => {
      const fits = placed.filter((x) => x.plant === i).length;
      return fits < p.count ? [{ e, text: say(`${e.label}, ${p.name}: mieści się ${fits} z ${p.count}`, `${e.label}, ${p.name}: ${fits} of ${p.count} fit`) }] : [];
    });
  });
  if (of("bed", "hedge").length)
    add("layout", "plants-fit", design, "Rośliny mieszczą się po wyrośnięciu", crowded.length ? "fail" : "pass",
      crowded.length ? crowded.map((c) => c.text).join("; ") : say("Rozstaw liczony z docelowej szerokości roślin.", "The spacing comes from the grown width of the plants."), [...new Set(crowded.map((c) => c.e.id))]);
  const bare = of("bed").filter((e) => !e.existing && e.plants?.length).filter((e) => plantsOf(e).reduce((sum, p) => sum + Math.PI * p.radius ** 2, 0) < MIN_COVER * area(shape(e)));
  if (of("bed").length)
    add("layout", "beds-full", design, "Rabaty są obsadzone", bare.length ? "fail" : "pass",
      bare.length ? say(`Dorosłe rośliny zajmą mniej niż ${MIN_COVER * 100}% powierzchni: ${bare.map((e) => e.label).join(", ")}`, `Grown plants will take less than ${MIN_COVER * 100}% of the area: ${bare.map((e) => e.label).join(", ")}`) : say("Dorosłe rośliny wypełnią rabaty.", "Grown plants will fill the beds."), bare.map((e) => e.id));
  if (of("bed", "hedge").length) {
    const clashes = clashesIn(elements);
    add("layout", "plants-together", design, "Rośliny obok siebie mają zgodne potrzeby", clashes.length ? "verify" : "pass",
      clashes.length ? clashes.map((c) => c.text).join("; ") : say("Światło, gleba i wilgotność według danych o gatunkach.", "Light, soil and moisture by the data about the species."), [...new Set(clashes.map((c) => c.id))]);
  }
  const empty = of("bed", "hedge", "tree").filter((e) => !e.existing && !e.plants?.length);
  if (empty.length) add("layout", "plants-named", design, "Rabaty i drzewa mają podane rośliny", "fail", empty.map((e) => e.label).join(", "), empty.map((e) => e.id));

  const cars = of("carport", "parking");
  if (cars.length) {
    const roads = card.edges.filter((e) => e.road);
    const access = assumptions.access;
    const lines = access ? [[access, access] as [typeof access, typeof access]] : (roads.length ? roads : card.edges).map((e) => e.segment);
    const forCars = of("drive", "parking", "carport");
    const reached = reachable(forCars.filter((d) => segments(shapeOf(d)).some((s) => lines.some((l) => segmentDistance(s, l) <= (access ? 0.6 : 0.3)))), forCars, (a, b) => polygonDistance(shape(a), shape(b)) <= 0.15);
    const cut = cars.filter((c) => !reached.has(c));
    const known = access !== null || roads.length > 0;
    add("layout", "access", "geometria", "Auto dojedzie na miejsce", cut.length ? "fail" : known ? "pass" : "verify",
      cut.length ? say(`Bez dojazdu od granicy działki: ${cut.map((c) => c.label).join(", ")}.`, `Without a drive from the boundary of the plot: ${cut.map((c) => c.label).join(", ")}.`) : known ? say("Dojazd łączy miejsce na auto z wjazdem.", "The drive links the place for the car with the entrance.") : say("Ewidencja nie pokazuje, gdzie jest droga. Wskaż wjazd w zakładce „Zamierzenie”.", "The register does not show where the road is. Point to the entrance in the “Brief” tab."), cut.map((c) => c.id));
  }

  const closer = (list: LayoutElement[]) => list.filter((e) => !e.existing).map((e) => ({ e, d: toBoundary(card, e) })).filter((x) => tooClose(x.d, x.e));
  const terraces = of("terrace");
  if (terraces.length) {
    const bad = closer(terraces);
    add("law", "boundary-terrace", "§ 11 ust. 2 pkt 4", "Taras min. 1,5 m od granicy", bad.length ? "verify" : "pass",
      bad.length ? say(`${bad.map((x) => `${x.e.label}: ${m(x.d)}`).join("; ")}. Sprawdź, czy przepis dotyczy tarasu na gruncie.`, `${bad.map((x) => `${x.e.label}: ${m(x.d)}`).join("; ")}. Check whether the rule applies to a terrace on the ground.`) : say("Zachowane.", "Kept."), bad.map((x) => x.e.id));
  }
  const roofs = of("carport", "gazebo", "shed").filter((e) => !e.existing);
  if (roofs.length) {
    const bad = closer(roofs);
    add("law", "boundary-roof", "§ 11", "Wiata, altana i domek min. 3 m od granicy", bad.length ? "verify" : "pass",
      bad.length ? say(`${bad.map((x) => `${x.e.label}: ${m(x.d)}`).join("; ")}. Sprawdź wyjątki dla małych obiektów albo zgodę sąsiada.`, `${bad.map((x) => `${x.e.label}: ${m(x.d)}`).join("; ")}. Check the exceptions for small structures or ask the neighbour for consent.`) : say("Zachowane.", "Kept."), bad.map((x) => x.e.id));
    checkInnerLines(card, roofs, add);
  }
  const fires = elements.filter((e) => isFire(e));
  if (fires.length) {
    const bad = fires.filter((f) => tooClose(Math.min(toRoofs(card, elements, f), toBoundary(card, f)), f));
    add("layout", "fire", design, "Palenisko min. 3 m od budynków i granicy", bad.length ? "fail" : "pass", bad.length ? bad.map((e) => e.label).join(", ") : say("Zachowane.", "Kept."), bad.map((e) => e.id));
  }

  const plot = plotArea(card);
  const sum = (kinds: Set<ElementKind>) => areaOf(intersect(union(elements.filter((e) => kinds.has(e.kind)).map(shape)), [card.polygon]));
  const roofed = sum(ROOFED);
  const footprint = areaOf(union([...houses, ...of("carport", "gazebo", "shed").map(shape)]));
  const ground = groundOf(card, elements);
  const covered = union([...houses, ...elements.filter((e) => GROUND.has(e.kind)).map(shape)]);
  const floors = card.buildings.filter((b) => b.onParcel).reduce((total, b) => total + overlapArea([b.polygon], [card.polygon]) * (b.storeys ?? 1), 0);
  const metrics = {
    plotArea: plot, footprint, coverage: (footprint / plot) * 100, floorAreaRatio: floors / plot,
    green: Math.max(0, (ground.green / plot) * 100),
    spaces: cars.reduce((n, p) => n + (p.spaces ?? 1), 0), requiredSpaces: null, grossFloorArea: floors, usableArea: 0,
    garden: { lawn: areaOf(subtract([card.polygon], covered)), planted: sum(new Set(["bed", "hedge"])), paved: ground.paved, roofed },
  };

  const v = zoning.values;
  if (v.maxCoverage !== null && roofs.length) {
    const limit = (plot * v.maxCoverage) / 100;
    const ok = footprint <= limit + 0.05;
    add("plan", "plan-coverage", sourceOf(card, zoning, "maxCoverage"), "Powierzchnia zabudowy z wiatą i altaną", ok ? "pass" : "verify",
      ok ? say(`${sqm(footprint)}, maksimum ${sqm(limit)}.`, `${sqm(footprint)}, maximum ${sqm(limit)}.`) : say(`Dom i zadaszenia mają razem ${sqm(footprint)}, a limit to ${sqm(limit)}, czyli o ${sqm(footprint - limit)} za dużo. Ustal w urzędzie, czy wiata wlicza się do limitu.`, `The house and the roofs take ${sqm(footprint)} together, and the limit is ${sqm(limit)}, so ${sqm(footprint - limit)} too much. Ask the office whether a carport counts towards the limit.`), ok ? [] : roofs.map((e) => e.id));
  }
  const least = greenLimit(card, zoning);
  if (least) {
    const ok = enoughGreen(card, ground.green, least);
    add("plan", "plan-green", least.source, "Powierzchnia biologicznie czynna", ok ? "pass" : "fail", `${pct(metrics.green)}, minimum ${pct(least.percent)}.`, ok ? [] : elements.filter((e) => PAVED.has(e.kind) && !e.existing).map((e) => e.id));
  }

  const buildings: LayoutElement[] = [];
  skill.rules.forEach((rule, i) => checkCompany(rule, `company-${i}`, elements.filter((e) => !e.existing), buildings, add));
  if (results.some((r) => r.level === "plan")) checkSeveralPlans(card, results, card.localPlan ? `plan nr ${card.localPlan.plan}` : "plan ogólny", add, true);
  return { results, metrics, ok: !results.some((r) => r.status === "fail") };
}

/** Beds may be drawn roughly: what lies on the house, on paving or outside the parcel is cut off, so they meet edges exactly. */
export function trimBeds(card: ParcelCard, elements: LayoutElement[]): LayoutElement[] {
  const hard: Polygon[] = [
    ...card.buildings.filter((b) => b.onParcel).map((b) => b.polygon),
    ...elements.filter((e) => GROUND.has(e.kind) && e.kind !== "bed").map((e): Polygon => [shapeOf(e)]),
  ];
  return elements.map((e) => {
    if (e.kind !== "bed") return e;
    const before: Polygon = [shapeOf(e)];
    const left = subtract(intersect([before], [card.polygon]), hard).toSorted((a, b) => area(b) - area(a))[0];
    if (!left || left.length > 1 || area(left) > area(before) - 0.02 || area(left) < area(before) * 0.5) return e;
    return { ...e, ...frame(left[0]!) };
  });
}

/** Stores a ring as the rectangle around it and an outline inside. */
export function frame(ring: Polygon[number]): Pick<LayoutElement, "x" | "y" | "width" | "depth" | "rotation" | "outline"> {
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const [x, y] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const width = Math.max(0.05, Math.max(...xs) - Math.min(...xs));
  const depth = Math.max(0.05, Math.max(...ys) - Math.min(...ys));
  return { x, y, width, depth, rotation: 0, outline: ring.map(([px, py]) => [(px - x) / width, (py - y) / depth]) };
}

/** Rounds the corners of a polygon. */
export function smooth(ring: Polygon[number], times = 2): Polygon[number] {
  let points = ring;
  for (let i = 0; i < times; i++)
    points = points.flatMap((p, j) => {
      const q = points[(j + 1) % points.length]!;
      return [[p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]] as Polygon[number];
    });
  return points;
}
