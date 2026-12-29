import { mkdir } from "node:fs/promises";
import { fetchParcel } from "../src/lib/sources/fetchParcel";
import { bounds } from "../src/lib/geo/polygon";
import { orthophotoUrl } from "../src/lib/sources/orthophoto";
import { fetchBytes } from "../src/lib/sources/http";
import { DEMO_PARCELS, fixtureName } from "../src/lib/demo";
import { readResolution } from "../src/lib/sources/resolution";

await mkdir("fixtures/parcels", { recursive: true });
await mkdir("fixtures/resolutions", { recursive: true });
const documents = new Set<string>();
await Promise.all(
  DEMO_PARCELS.map(async ({ id }) => {
    const sources = await fetchParcel(id);
    if (sources.failures.length) throw new Error(`${id}: ${JSON.stringify(sources.failures)}`);
    await Bun.write(`fixtures/parcels/${fixtureName(id)}.json`, `${JSON.stringify(sources)}\n`);
    await Bun.write(`fixtures/parcels/${fixtureName(id)}.jpg`, await fetchBytes(orthophotoUrl(bounds(sources.polygon[0]!), sources.crs!, "HighResolution")));
    for (const plan of sources.localPlans) if (plan.documentUrl) documents.add(plan.documentUrl);
    console.log(id, "zones", sources.zones.length, "lines", sources.buildingLines.length, "plans", sources.localPlans.map((p) => `${p.id}:${p.share.toFixed(2)}`).join(" ") || "-", "general", sources.generalPlan?.zone);
  }),
);
for (const url of documents) {
  const all = await readResolution(url);
  // The annexes name private persons who objected to the plan, so they stay out of the repository.
  const annex = all.findIndex((p, i) => i > 0 && /^\s*Za[łl][ąa]cznik\s*Nr/i.test(p));
  const pages = annex > 0 ? all.slice(0, annex) : all;
  await Bun.write(`fixtures/resolutions/${url.split("/").at(-1)!.replace(/\.pdf$/i, "")}.json`, `${JSON.stringify(pages, null, 1)}\n`);
  console.log(url, pages.length, "pages", pages.reduce((n, p) => n + p.length, 0), "chars");
}
