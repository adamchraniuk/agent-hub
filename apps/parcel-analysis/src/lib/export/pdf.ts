import { join } from "node:path";
import { inSpoken, say } from "language";
import PDFDocument from "pdfkit";
import { checkedByUser, discrepancies, discrepancyText } from "../agent/zoning";
import { bounds, type Point, type Ring } from "../geo/polygon";
import { decimal, named, skillTitle, variantName, VERDICTS } from "../names";
import { inBialystok, plotNumbers } from "../parcelId";
import type { Project, Variant } from "../project";
import { designText } from "../garden/designText";
import { pieceTitle } from "../garden/pieces/names";
import { plantList, plantsOf } from "../garden/plants";
import { allSides, dimensionText, placeSides } from "../garden/dimensions";
import { labelPoints, sizeText } from "../garden/labels";
import { lowFirst } from "../garden/order";
import { checkLayout, NOT_CHECKED, shapeOf } from "../rules/check";
import { GARDEN_NOT_CHECKED } from "../rules/garden";
import { forOtherPlots, insideOf, missingPlots, ONE_SITE, OTHER_PLOTS, siteTitle, plotZones } from "../site";
import type { Skill } from "../skills";
import type { ElementKind, ParcelCard } from "../types";

export const FILL: Record<ElementKind, string> = { building: "#c8553d", parking: "#8d99ae", drive: "#c9ccd3", path: "#e3d5b8", terrace: "#d9a066", waste: "#6b705c",
  bed: "#b9cf9a", hedge: "#6f9a5b", tree: "#8fbf7a", water: "#9cc9e0", carport: "#b4a7c9", gazebo: "#c9a27e", shed: "#a98b6d", furniture: "#f3eadb" };
const FONTS = join(process.cwd(), "node_modules", "dejavu-fonts-ttf", "ttf");
const n = (v: number, digits = 2) => decimal(v.toFixed(digits));
const SCALES = [100, 200, 250, 500, 1000, 2000];
const MM = 72 / 25.4;
const SMALL = 4.5;
const upright = (angle: number) => ((((angle + 90) % 180) + 180) % 180) - 90;

export async function toPdf({ card, project, skill, variant }: { card: ParcelCard; project: Project; skill: Skill; variant: Variant }): Promise<Uint8Array> {
  const name = variantName(variant.layout.name, [skill]);
  const ids = card.plots.map((p) => p.id);
  const site = ids.length > 1;
  const doc = new PDFDocument({ size: "A3", layout: "landscape", margin: 36, info: { Title: `${siteTitle(ids)} – ${name}` } });
  const chunks: Buffer[] = [];
  const finished = new Promise<Uint8Array>((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error", reject);
  });
  doc.registerFont("regular", join(FONTS, "DejaVuSans.ttf"));
  doc.registerFont("bold", join(FONTS, "DejaVuSans-Bold.ttf"));

  const zoning = project.zoning!;
  const garden = skill.rules.use === "garden";
  const check = checkLayout(card, zoning, skill.rules, project.assumptions, variant.layout, project.brief);
  const b = bounds(card.polygon[0]!);
  const frame = { x: 36, y: 72, width: 690, height: 690 };
  const scale = SCALES.find((s) => ((b.maxX - b.minX + 12) * 1000 * MM) / s <= frame.width && ((b.maxY - b.minY + 12) * 1000 * MM) / s <= frame.height) ?? 5000;
  const k = (1000 * MM) / scale;
  const [cx, cy] = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
  const at = ([x, y]: Point): Point => [frame.x + frame.width / 2 + (x - cx) * k, frame.y + frame.height / 2 - (y - cy) * k];
  const trace = (ring: Ring, close = true) => {
    ring.forEach((p, i) => (i ? doc.lineTo(...at(p)) : doc.moveTo(...at(p))));
    if (close) doc.closePath();
    return doc;
  };
  const centered = (text: string, [x, y]: Point, size: number, angle = 0, color = "#1d2530") => {
    doc.save().translate(x, y).rotate(angle).font("regular").fontSize(size).fillColor(color);
    doc.text(text, -100, -size * 0.6, { width: 200, align: "center", lineBreak: false });
    doc.restore();
  };

  doc.font("bold").fontSize(15).fillColor("#1d2530").text(siteTitle(ids), 36, 30);
  doc.font("regular").fontSize(9).text(`${card.region} · ${skillTitle(skill)} · ${name} · ${say("skala", "scale")} 1:${scale} (A3) · ${say("dane z", "data from")} ${card.fetchedAt.slice(0, 10)}`, 36, 50);

  doc.save().rect(frame.x, frame.y, frame.width, frame.height).clip();
  for (const x of card.neighbours) trace(x.polygon[0]!).lineWidth(0.4).stroke("#b8bec8");
  for (const x of card.buildings) trace(x.polygon[0]!).lineWidth(0.4).fillAndStroke("#e6e8ec", "#9aa1ad");
  const outline = () => { for (const ring of card.polygon) trace(ring); return doc; };
  outline().fill("#eaf2e3", "even-odd");
  for (const e of lowFirst(variant.layout.elements)) {
    doc.save().fillOpacity(e.kind === "tree" ? 0.45 : 1);
    trace(shapeOf(e)).lineWidth(0.6).fillAndStroke(FILL[e.kind], "#39414d");
    doc.restore();
    for (const p of plantsOf(e)) doc.circle(...at(p.at), p.radius * k).lineWidth(0.3).stroke("#4f7a3a");
  }
  for (const l of card.buildingLines) trace(l.points, false).lineWidth(1).dash(6, { space: 3 }).stroke("#b0208a").undash();
  for (const line of card.joins) trace(line, false).lineWidth(0.7).dash(4, { space: 3 }).stroke("#4b5563").undash();
  outline().lineWidth(1.6).stroke("#111827");
  if (site) plotNumbers(ids).forEach((number, i) => centered(number, at(insideOf(card.plots[i]!.polygon)), 8, 0, "#4b5563"));
  const ring = card.polygon[0]!;
  for (const s of card.measurements.sides) {
    const [p, q] = [at(ring[s.from]!), at(ring[s.to]!)];
    let angle = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
    if (angle > 90 || angle <= -90) angle += 180;
    const mid: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const middle = at([cx, cy]);
    const away = Math.hypot(mid[0] - middle[0], mid[1] - middle[1]) || 1;
    centered(n(s.length), [mid[0] + ((mid[0] - middle[0]) / away) * 9, mid[1] + ((mid[1] - middle[1]) / away) * 9], 7.5, angle);
  }
  const points = labelPoints(variant.layout.elements);
  if (garden)
    for (const l of placeSides(allSides(card, variant.layout.elements), SMALL / k, [...points.values()].map((at) => ({ at, radius: 4 / k })))) {
      const [w, h] = [l.text.length * SMALL * 0.62, SMALL * 1.1];
      doc.save().translate(...at(l.at)).rotate(-l.angle).rect(-w / 2, -h / 2, w, h).fillOpacity(0.85).fill("#ffffff").restore();
      centered(l.text, at(l.at), SMALL, -l.angle, "#0b3fd6");
    }
  for (const [i, e] of variant.layout.elements.entries()) centered(garden ? String(i + 1) : `${e.label}\n${n(e.width)} × ${n(e.depth)}`, at(garden ? points.get(e.id)! : [e.x, e.y]), garden ? 7 : 6, e.depth > 2 * e.width ? upright(90 - e.rotation) : 0);
  if (project.assumptions.access) doc.circle(...at(project.assumptions.access), 4).fill("#d00000");
  doc.restore();
  doc.rect(frame.x, frame.y, frame.width, frame.height).lineWidth(0.5).stroke("#9aa1ad");
  const north: Point = [frame.x + frame.width - 24, frame.y + 20];
  doc.moveTo(north[0], north[1]).lineTo(north[0] - 6, north[1] + 18).lineTo(north[0] + 6, north[1] + 18).closePath().fill("#1d2530");
  centered("N", [north[0], north[1] - 7], 9);

  const x = 750;
  const width = 1190.55 - 36 - x;
  doc.y = 72;
  const heading = (t: string) => doc.moveDown(0.6).font("bold").fontSize(10).fillColor("#1d2530").text(t, x, doc.y, { width });
  const line = (t: string, color = "#1d2530") => {
    doc.font("regular").fontSize(7.8).fillColor(color);
    if (doc.y + doc.heightOfString(t, { width }) > 760) {
      doc.addPage();
      doc.y = 40;
    }
    doc.text(t, x, doc.y, { width });
  };
  const m = check.metrics;
  heading(site ? say("Teren", "Site") : say("Działka", "Plot"));
  if (missingPlots(card, project)) line(missingPlots(card, project), "#a4161a");
  if (site) {
    line(ONE_SITE());
    const zones = plotZones(card);
    card.plots.forEach((p, i) => line(`• ${p.id}: ${n(p.area, 1)} m²${p.registeredArea ? say(` (ewidencja ${n(p.registeredArea, 0)} m²)`, ` (register ${n(p.registeredArea, 0)} m²)`) : ""}. ${zones[i]}`));
  }
  line(say(`Powierzchnia z geometrii ${n(card.measurements.area, 1)} m², obwód ${n(card.measurements.perimeter)} m`, `Area from the geometry ${n(card.measurements.area, 1)} m², perimeter ${n(card.measurements.perimeter)} m`));
  const share = card.localPlan?.zoneShare;
  const mixed = share === undefined ? "" : say(` (główna z kilku na działce, ok. ${Math.round(share)}%)`, ` (the main one of several on the plot, about ${Math.round(share)}%)`);
  line(say(`Plan: ${card.localPlan ? `nr ${card.localPlan.plan}, strefa ${card.localPlan.zone}${mixed}` : card.failed.includes("localPlans") ? "nie sprawdzono planów miejscowych" : "brak planu miejscowego"}${card.generalPlan ? `; plan ogólny ${card.generalPlan.zone}` : ""}`, `Plan: ${card.localPlan ? `no. ${card.localPlan.plan}, zone ${card.localPlan.zone}${mixed}` : card.failed.includes("localPlans") ? "local plans were not checked" : "no local plan"}${card.generalPlan ? `; general plan ${card.generalPlan.zone}` : ""}`));
  heading(say("Układ", "Layout"));
  if (m.garden) line(say(`Trawnik ${n(m.garden.lawn, 1)} m², rabaty i żywopłoty ${n(m.garden.planted, 1)} m², nawierzchnie ${n(m.garden.paved, 1)} m², zadaszenia ${n(m.garden.roofed, 1)} m², zieleń ${n(m.green, 1)}%`, `Lawn ${n(m.garden.lawn, 1)} m², beds and hedges ${n(m.garden.planted, 1)} m², paving ${n(m.garden.paved, 1)} m², roofs ${n(m.garden.roofed, 1)} m², green area ${n(m.green, 1)}%`));
  else line(say(`Zabudowa ${n(m.coverage, 1)}%, intensywność ${n(m.floorAreaRatio)}, zieleń ${n(m.green, 1)}%, miejsca postojowe ${m.spaces}${m.requiredSpaces === null ? "" : ` (wymagane ${m.requiredSpaces})`}`, `Coverage ${n(m.coverage, 1)}%, floor area ratio ${n(m.floorAreaRatio)}, green area ${n(m.green, 1)}%, parking spaces ${m.spaces}${m.requiredSpaces === null ? "" : ` (required ${m.requiredSpaces})`}`));
  line(designText(variant.layout));
  if (garden) {
    heading(say("Elementy (numery na rysunku)", "Elements (numbers on the drawing)"));
    variant.layout.elements.forEach((e, i) => line(`${i + 1}. ${pieceTitle(e)}: ${dimensionText(e)}${e.existing ? say(" (istnieje)", " (exists)") : ""}`));
    heading(say("Rośliny", "Plants"));
    for (const p of plantList(variant.layout.elements)) line(say(`${p.count} × ${p.name}, szerokość ${n(p.spread, 1)} m, wysokość ${n(p.height, 1)} m: ${p.places.join(", ")}`, `${p.count} × ${p.name}, width ${n(p.spread, 1)} m, height ${n(p.height, 1)} m: ${p.places.join(", ")}`));
  }
  heading(check.ok ? say("Spełnia sprawdzone reguły", "Meets the checked rules") : say("Nie spełnia reguł", "Does not meet the rules"));
  if (!checkedByUser(zoning) && !garden) line(say(`Parametry zabudowy ${zoning.confirmed ? "przyjął agent i nikt ich nie sprawdził" : "nie są zatwierdzone"}. Wynik sprawdzenia jest wstępny.`, `The parameters of the plan ${zoning.confirmed ? "were accepted by the agent and nobody has checked them" : "are not confirmed"}. The result of the check is preliminary.`), "#a4161a");
  for (const r of check.results.filter((r) => r.status === "fail")) line(`✗ ${named(r.source)}, ${named(r.title)}: ${r.detail}`, "#a4161a");
  const verify = check.results.filter((r) => r.status === "verify");
  if (verify.length) heading(say("Do sprawdzenia", "To check"));
  for (const r of verify) line(`? ${named(r.source)}, ${named(r.title)}: ${r.detail}`);
  heading(say("Założenia i braki", "Assumptions and gaps"));
  if (project.assumptions.access) line(say("• Miejsce zjazdu wskazał użytkownik (czerwony punkt).", "• The user chose the access point (red dot)."));
  if (zoning.origin !== "local-plan") line(say("• Parametry zabudowy są założeniem, nie wynikają z planu miejscowego.", "• The limits for building are an assumption, not taken from a local plan."));
  for (const d of discrepancies(zoning, card.localPlan ? card.generalPlan : null)) line(`• ${discrepancyText(d)}`);
  for (const g of card.gaps) line(`• ${named(g.title)}: ${g.detail}`);
  const findings = project.tasks.filter((t) => t.done);
  if (findings.length) heading(say("Ustalenia zespołu", "Findings of the team"));
  for (const t of findings) line(`• ${named(t.about)}: ${t.result} (${named(t.person)})`);
  heading(say("Niesprawdzone", "Not checked"));
  line(inSpoken(garden ? GARDEN_NOT_CHECKED : NOT_CHECKED).join("; "));
  if (project.decision) {
    heading(say("Decyzja", "Decision"));
    line(`${inSpoken(VERDICTS[project.decision.verdict])} (${named(project.decision.person)}): ${project.decision.reason}`);
    if (forOtherPlots(project)) line(OTHER_PLOTS());
  }
  heading(say("Źródła", "Sources"));
  line(say("GUGiK: ULDK, EGiB, NMT; Rejestr Urbanistyczny.", "GUGiK: ULDK, EGiB, NMT; the planning register (Rejestr Urbanistyczny).") + (inBialystok(card.id) ? say(" Urząd Miejski w Białymstoku: plany miejscowe i użytki.", " The city of Białystok: local plans and land use.") : ""));
  if (card.localPlan?.documentUrl) line(card.localPlan.documentUrl);
  line(say("Wymiary obliczono z geometrii rejestru publicznego. To nie jest pomiar ani mapa do celów projektowych. Wymaga potwierdzenia przez geodetę.", "The dimensions come from the geometry of a public register. This is not a survey or a map for design. A surveyor must confirm it."), "#a4161a");
  doc.end();
  return finished;
}
