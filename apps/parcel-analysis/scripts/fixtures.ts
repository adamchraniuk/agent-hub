import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { endUsage, evalUsage } from "model-usage";
import { readDrawing } from "../src/lib/agent/drawing";
import { resolveCall } from "../src/lib/agent/model";
import { mainPlan } from "../src/lib/card";
import { DEMO_BESIDE, DEMO_PARCELS, fixtureName, resolutionName } from "../src/lib/demo";
import { bounds } from "../src/lib/geo/polygon";
import type { SavedCuts } from "../src/lib/server/service";
import { siteName } from "../src/lib/server/cards";
import { joinSources } from "../src/lib/site";
import { fetchParcel } from "../src/lib/sources/fetchParcel";
import { fetchOrthophoto } from "../src/lib/sources/orthophoto";
import { cutDrawing, VIEWS } from "../src/lib/sources/planDrawing";
import { readResolution } from "../src/lib/sources/resolution";
import type { ParcelSources, PlanReading } from "../src/lib/types";

/** Between plots, because the public registers refuse a computer that asks for much at a time. */
const PAUSE_MS = 10_000;

/** The annexes name private persons who objected to the plan, so they stay out of the repository. */
export function withoutAnnexes(pages: string[]): string[] {
  const annex = pages.findIndex((p, i) => i > 0 && /^\s*(?:Za[łl][ąa]cznik|ZA[ŁL][ĄA]CZNIK)\s*[Nn][Rr]\s*\d/m.test(p));
  return annex > 0 ? pages.slice(0, annex) : pages;
}

async function saveResolution(url: string): Promise<string[]> {
  const path = `fixtures/resolutions/${resolutionName(url)}.json`;
  if (existsSync(path)) return Bun.file(path).json();
  const all = await readResolution(url);
  const pages = withoutAnnexes(all);
  await Bun.write(path, `${JSON.stringify(pages, null, 1)}\n`);
  console.log(url, pages.length, "of", all.length, "pages");
  return pages;
}

async function saveDrawing(sources: ParcelSources, name: string) {
  const act = mainPlan(sources);
  if (!act?.drawings?.length) return;
  const file = (end: string) => `fixtures/parcels/${name}.plan${end}`;
  const names = Object.keys(VIEWS) as (keyof typeof VIEWS)[];
  for (const sheet of act.drawings) {
    const cuts = await cutDrawing(sheet, sources.polygon, sources.crs!, names.map((n) => VIEWS[n]));
    if (!cuts) continue;
    const places = Object.fromEntries(names.map((n, i) => [n, { box: cuts[i]!.box, width: cuts[i]!.width, height: cuts[i]!.height }])) as SavedCuts["places"];
    for (const [i, n] of names.entries()) await Bun.write(file(`-${n}.png`), cuts[i]!.image);
    await Bun.write(file("-cuts.json"), `${JSON.stringify({ plan: act.id, drawing: sheet.url, places } satisfies SavedCuts)}\n`);
    if (existsSync(file(".json"))) return;
    const pages = act.documentUrl ? await saveResolution(act.documentUrl) : null;
    const [near, wide] = [cuts[names.indexOf("near")]!, cuts[names.indexOf("wide")]!];
    const { reading, rejected } = await readDrawing(resolveCall(process.env.DRAWING_MODEL ?? "claude-code:sonnet", process.env, "drawing"), act.id, sources.polygon, near, wide, pages);
    if (!reading.zones.length) throw new Error(`${name}: no zone was read, rejected: ${rejected.join(", ") || "none"}`);
    await Bun.write(file(".json"), `${JSON.stringify({ ...reading, drawing: sheet.url } satisfies PlanReading)}\n`);
    console.log("  read", reading.zones.map((z) => `${z.symbol} ${Math.round(z.share)}%`).join(", "), "lines", reading.lines.length);
    return;
  }
  throw new Error(`${name}: the plot is on no sheet of the plan`);
}

/** The photo and the plan's drawing around the two plots of the demo site. */
async function saveSite(ids: string[]) {
  const parts = await Promise.all(ids.map(async (id) => ({ sources: (await Bun.file(`fixtures/parcels/${fixtureName(id)}.json`).json()) as ParcelSources, fromFixture: true, reading: null })));
  const { sources } = joinSources(parts);
  const file = `fixtures/parcels/${siteName(ids)}`;
  await Bun.write(`${file}.jpg`, (await fetchOrthophoto(bounds(sources.polygon[0]!), sources.crs!)).image);
  const act = mainPlan(sources)!;
  for (const sheet of act.drawings!) {
    const [layer] = (await cutDrawing(sheet, sources.polygon, sources.crs!, [VIEWS.layer])) ?? [];
    if (!layer) continue;
    await Bun.write(`${file}.plan-layer.png`, layer.image);
    await Bun.write(`${file}.plan-cuts.json`, `${JSON.stringify({ plan: act.id, drawing: sheet.url, places: { layer: { box: layer.box, width: layer.width, height: layer.height } } })}\n`);
    return;
  }
}

if (import.meta.main) {
  evalUsage();
  await mkdir("fixtures/parcels", { recursive: true });
  await mkdir("fixtures/resolutions", { recursive: true });
  for (const [i, id] of [...DEMO_PARCELS.map((p) => p.id), DEMO_BESIDE].entries()) {
    if (i) await Bun.sleep(PAUSE_MS);
    const sources = await fetchParcel(id);
    if (sources.failures.length) throw new Error(`${id}: ${JSON.stringify(sources.failures)}`);
    const name = fixtureName(id);
    await Bun.write(`fixtures/parcels/${name}.json`, `${JSON.stringify(sources)}\n`);
    await Bun.write(`fixtures/parcels/${name}.jpg`, (await fetchOrthophoto(bounds(sources.polygon[0]!), sources.crs!)).image);
    console.log(id, "zones", sources.zones.length, "lines", sources.buildingLines.length, "plans", sources.localPlans.map((p) => `${p.id}:${p.share.toFixed(2)}`).join(" ") || "-", "general", sources.generalPlan?.zone);
    for (const plan of sources.localPlans) if (plan.documentUrl) await saveResolution(plan.documentUrl);
    await saveDrawing(sources, name);
  }
  await saveSite([DEMO_BESIDE.replace("/10", "/9"), DEMO_BESIDE]);
  await endUsage();
}
