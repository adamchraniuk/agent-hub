import { say } from "language";
import { checkedByUser } from "../agent/zoning";
import { allSides, besideSide } from "../garden/dimensions";
import { sizeText } from "../garden/labels";
import { pieceTitle } from "../garden/pieces/names";
import { plantList, plantsOf } from "../garden/plants";
import { bounds, dist, type Point, type Ring } from "../geo/polygon";
import { named } from "../names";
import type { Project, Variant } from "../project";
import { checkLayout, shapeOf } from "../rules/check";
import { plotNumbers } from "../parcelId";
import { insideOf, missingPlots, ONE_SITE, siteTitle } from "../site";
import type { Skill } from "../skills";
import type { ElementKind, ParcelCard } from "../types";

const LAYERS: Record<string, number> = { PARCEL: 1, PARCEL_PARTS: 9, NEIGHBOURS: 8, BUILDING_LINES: 6, EXISTING: 9, BUILDING: 5, PARKING: 4, DRIVE: 3, PATH: 2, TERRACE: 30, WASTE: 34, BED: 82, HEDGE: 96, TREE: 94, WATER: 140, CARPORT: 14, GAZEBO: 32, SHED: 36, FURNITURE: 40, PLANTS: 72, DIMENSIONS: 7, LABELS: 7, NOTES: 1 };
const LAYER_OF: Record<ElementKind, string> = { building: "BUILDING", parking: "PARKING", drive: "DRIVE", path: "PATH", terrace: "TERRACE", waste: "WASTE",
  bed: "BED", hedge: "HEDGE", tree: "TREE", water: "WATER", carport: "CARPORT", gazebo: "GAZEBO", shed: "SHED", furniture: "FURNITURE" };

/** R12 files are ASCII. AutoCAD and other programs read \U+XXXX as the character, which has no form for emoji, and %% as the start of a code. */
const ascii = (s: string) => s.replace(/[\r\n]+/g, " ").replace(/%(?=%)/g, "% ").replace(/[\u{10000}-\u{10ffff}]/gu, "?").replace(/[^\x20-\x7e]/g, (c) => `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);

const NOTE_WIDTH = 110;
const wrap = (text: string) => {
  const lines = [""];
  for (const word of text.split(/\s+/)) {
    const last = lines.at(-1)!;
    if (last && last.length + word.length >= NOTE_WIDTH) lines.push(`  ${word}`);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines;
};

function notes(card: ParcelCard, project: Project, skill: Skill, variant: Variant): string[] {
  const check = checkLayout(card, project.zoning!, skill.rules, project.assumptions, variant.layout, project.brief);
  const by = (status: string, prefix: string) =>
    check.results.filter((r) => r.status === status).map((r) => `${prefix}: ${named(r.title)} (${named(r.source)}). ${r.detail}`);
  return [
    ...(missingPlots(card, project) ? [missingPlots(card, project)] : []),
    ...(card.plots.length > 1 ? [`${siteTitle(card.plots.map((p) => p.id))}. ${ONE_SITE()}`] : []),
    say(`Układ współrzędnych: PL-2000, ${card.crs}.`, `Coordinate system: PL-2000, ${card.crs}.`),
    say("To nie jest pomiar ani mapa do celów projektowych. Wymaga potwierdzenia przez geodetę.", "This is not a survey or a map for design. A surveyor must confirm it."),
    ...(checkedByUser(project.zoning) || skill.rules.use === "garden" ? [] : [say(`Parametry zabudowy ${project.zoning!.confirmed ? "przyjął agent i nikt ich nie sprawdził" : "nie są zatwierdzone"}. Wynik sprawdzenia jest wstępny.`, `The parameters of the plan ${project.zoning!.confirmed ? "were accepted by the agent and nobody has checked them" : "are not confirmed"}. The result of the check is preliminary.`)]),
    ...(project.zoning!.origin === "local-plan" ? [] : [say("Parametry zabudowy są założeniem, nie wynikają z planu miejscowego.", "The limits for building are an assumption, not taken from a local plan.")]),
    ...(project.assumptions.access ? [say("Miejsce zjazdu wskazał użytkownik.", "The user chose the access point.")] : []),
    ...plantList(variant.layout.elements).map((p) => say(`ROŚLINY: ${p.name}, ${p.count} szt., szerokość ${p.spread} m, wysokość ${p.height} m (${p.places.join(", ")})`, `PLANTS: ${p.name}, ${p.count} pcs, width ${p.spread} m, height ${p.height} m (${p.places.join(", ")})`)),
    ...by("fail", say("NIESPEŁNIONE", "NOT MET")),
    ...by("verify", say("DO SPRAWDZENIA", "TO CHECK")),
  ];
}

/** DXF R12 in the PL-2000 zone of the plot, in metres, so the drawing falls in place on a survey map. */
export function toDxf({ card, project, skill, variant }: { card: ParcelCard; project: Project; skill: Skill; variant: Variant }): string {
  const out: (string | number)[] = [];
  const put = (...pairs: (string | number)[]) => out.push(...pairs);
  const world = ([x, y]: Point): Point => [x + card.origin[0], y + card.origin[1]];
  const at = (p: Point, code = 10) => put(code, world(p)[0].toFixed(4), code + 10, world(p)[1].toFixed(4), code + 20, "0.0");
  const poly = (points: Ring, layer: string, closed: boolean) => {
    put(0, "POLYLINE", 8, layer, 66, 1, 10, "0.0", 20, "0.0", 30, "0.0", 70, closed ? 1 : 0);
    for (const p of points) {
      put(0, "VERTEX", 8, layer);
      at(p);
    }
    put(0, "SEQEND", 8, layer);
  };
  const label = (p: Point, height: number, value: string, layer: string, rotation = 0) => {
    put(0, "TEXT", 8, layer);
    at(p);
    put(40, height, 1, ascii(value), 50, rotation.toFixed(2), 72, 1);
    at(p, 11);
  };

  put(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 9, "$INSUNITS", 70, 6, 0, "ENDSEC");
  put(0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LAYER", 70, Object.keys(LAYERS).length);
  for (const [name, color] of Object.entries(LAYERS)) put(0, "LAYER", 2, name, 70, 0, 62, color, 6, "CONTINUOUS");
  put(0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");

  for (const n of card.neighbours) poly(n.polygon[0]!, "NEIGHBOURS", true);
  for (const b of card.buildings) poly(b.polygon[0]!, "EXISTING", true);
  for (const l of card.buildingLines) poly(l.points, "BUILDING_LINES", false);
  for (const ring of card.polygon) poly(ring, "PARCEL", true);
  if (card.plots.length > 1) {
    const numbers = plotNumbers(card.plots.map((p) => p.id));
    card.plots.forEach((p, i) => {
      for (const ring of p.polygon) poly(ring, "PARCEL_PARTS", true);
      label(insideOf(p.polygon), 0.8, numbers[i]!, "PARCEL_PARTS");
    });
  }
  const ring = card.polygon[0]!;
  for (const { from, to } of card.measurements.sides) {
    const [a, b] = [ring[from]!, ring[to]!];
    let angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    if (angle > 90 || angle <= -90) angle += 180;
    label([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 0.6, dist(a, b).toFixed(2), "DIMENSIONS", angle);
  }
  for (const e of variant.layout.elements) {
    poly(shapeOf(e), LAYER_OF[e.kind], true);
    label([e.x, e.y], 0.5, e.outline || e.round ? `${pieceTitle(e)} ${sizeText(e)}` : `${pieceTitle(e)} ${e.width.toFixed(2)} x ${e.depth.toFixed(2)}`, "LABELS", ((((e.rotation + 90) % 180) + 180) % 180) - 90);
  }
  for (const { segment: [a, b], ring: shape } of skill.rules.use === "garden" ? allSides(card, variant.layout.elements) : []) {
    if (dist(a, b) < 0.3) continue;
    const { at: beside, angle } = besideSide([a, b], shape, 0.2);
    label(beside, 0.2, dist(a, b).toFixed(2), "DIMENSIONS", angle);
  }
  for (const p of variant.layout.elements.flatMap(plantsOf)) {
    put(0, "CIRCLE", 8, "PLANTS");
    at(p.at);
    put(40, p.radius.toFixed(3));
  }
  const { access } = project.assumptions;
  if (access) {
    put(0, "CIRCLE", 8, "NOTES");
    at(access);
    put(40, "0.5");
    label([access[0], access[1] - 1.2], 0.5, say("Zjazd: założenie użytkownika", "Access: user's assumption"), "NOTES");
  }
  const { minX, minY } = bounds(ring);
  notes(card, project, skill, variant).flatMap(wrap).forEach((text, i) => {
    put(0, "TEXT", 8, "NOTES");
    at([minX, minY - 4 - i * 1.2]);
    put(40, 0.6, 1, ascii(text));
  });
  put(0, "ENDSEC", 0, "EOF");
  const lines: string[] = [];
  for (let i = 0; i < out.length; i += 2) lines.push(String(out[i]).padStart(3), String(out[i + 1]));
  return `${lines.join("\r\n")}\r\n`;
}
