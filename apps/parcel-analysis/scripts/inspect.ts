import { demoCard } from "../src/testing/demo";
import { DEMO_PARCELS } from "../src/lib/demo";
import { areaOf } from "../src/lib/geo/polygon";
import { largestRectangle } from "../src/lib/geo/measure";
import { buildableArea, planArea } from "../src/lib/rules/check";

for (const { id } of DEMO_PARCELS) {
  const c = demoCard(id);
  const r = c.measurements;
  console.log(id, r.area.toFixed(1), "m2 narrow", r.narrowestWidth.toFixed(2), "rect", `${r.largestRectangle.width.toFixed(1)}x${r.largestRectangle.depth.toFixed(1)}@${r.largestRectangle.rotation}`);
  console.log("  sides", r.sides.map((s) => s.length.toFixed(2)).join(" "), "| ring", c.polygon[0]!.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" "));
  console.log("  edges", c.edges.map((e) => `${e.side}${e.road ? "R" : ""}:${Math.hypot(e.segment[0][0] - e.segment[1][0], e.segment[0][1] - e.segment[1][1]).toFixed(1)}`).join(" "));
  console.log("  zones", c.zones.map((z) => `${z.symbol} ${(z.share * 100).toFixed(0)}%${z.road ? " road" : ""}`).join(", "), "| lines", c.buildingLines.map((l) => l.points.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ")).join(" | ") || "-", "| plan area", areaOf(planArea(c)).toFixed(0), "| terrain", c.terrain && `${c.terrain.min}-${c.terrain.max} ${c.terrain.slope.toFixed(1)}%`);
  for (const d of [3, 4]) {
    const b = buildableArea(c, d);
    const big = b.toSorted((x, y) => areaOf([y]) - areaOf([x]))[0];
    const q = big && largestRectangle(big);
    console.log(`  buildable ${d} m:`, areaOf(b).toFixed(0), "m2, rect", q && `${q.width.toFixed(1)}x${q.depth.toFixed(1)}@${q.rotation} at ${q.x.toFixed(1)},${q.y.toFixed(1)}`);
  }
  console.log("  gaps", c.gaps.map((g) => g.id).join(" "), "| drafts", c.drafts.length, "| buildings", c.buildings.length);
}
