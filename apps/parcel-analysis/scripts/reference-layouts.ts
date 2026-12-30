import { DEMO_PARCELS, fixtureName, resolutionName } from "../src/lib/demo";
import type { Point } from "../src/lib/geo/polygon";
import { readdir } from "node:fs/promises";
import { gardenAnswer, toGarden } from "../src/lib/agent/garden";
import { type Extraction, gardenZoning, verifyExtraction, zoningFromGeneralPlan } from "../src/lib/agent/zoning";
import { checkLayout } from "../src/lib/rules/check";
import { loadSkills } from "../src/lib/skills";
import type { LayoutElement, Zoning } from "../src/lib/types";
import { showSpecies } from "../src/lib/garden/catalogue";
import { demoCard } from "../src/testing/demo";
import { emptyStore } from "../src/testing/store";
import { showPieces } from "@/lib/garden/pieces/known";
import { STARTER_PIECES } from "@/lib/garden/pieces/sets/rows";

type Spec = Omit<LayoutElement, "x" | "y" | "rotation" | "width" | "depth"> & { u: [number, number]; v: [number, number] };

/** Elements given along a road: u runs along `along`, v runs into the parcel, front walls face the road. */
function place(origin: Point, along: Point, specs: Spec[]): LayoutElement[] {
  const length = Math.hypot(...along);
  const [ux, uy] = [along[0] / length, along[1] / length];
  const [vx, vy] = [uy, -ux];
  const rotation = (Math.atan2(-vx, vy) * 180) / Math.PI;
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return specs.map(({ u, v, ...rest }) => {
    const [cu, cv] = [(u[0] + u[1]) / 2, (v[0] + v[1]) / 2];
    return { ...rest, x: round(origin[0] + cu * ux + cv * vx), y: round(origin[1] + cu * uy + cv * vy), width: u[1] - u[0], depth: v[1] - v[0], rotation: round(rotation) };
  });
}

const semi = (d: number, storeys: number): Spec[] => [
  { id: "house", kind: "building", label: "Budynek bliźniaczy", u: [4.2, 26], v: [8.6, 8.6 + d], storeys, height: storeys === 2 ? 8 : 5.5, dwellings: 2, openings: ["front", "back"] },
  { id: "parking", kind: "parking", label: "Parking", u: [4, 14], v: [3.2, 8.2], spaces: 4 },
  { id: "drive", kind: "drive", label: "Podjazd", u: [4, 14], v: [0.05, 3.2] },
  { id: "path-a", kind: "path", label: "Dojście A", u: [14.2, 15.4], v: [0.1, 8.6] },
  { id: "path-b", kind: "path", label: "Dojście B", u: [20, 21.2], v: [0.1, 8.6] },
  { id: "terrace-a", kind: "terrace", label: "Taras A", u: [6, 12], v: [8.6 + d, 11.6 + d] },
  { id: "terrace-b", kind: "terrace", label: "Taras B", u: [18, 24], v: [8.6 + d, 11.6 + d] },
];
const service = (u: [number, number], depth: number, spaces: number): Spec[] => {
  const row = spaces * 2.5;
  return [
    { id: "hall", kind: "building", label: "Budynek usługowy", u, v: [row + 6, row + 6 + depth], storeys: 1, height: 6, dwellings: 0, openings: ["front"] },
    { id: "drive", kind: "drive", label: "Dojazd", u: [17, 23], v: [0.05, row + 3] },
    { id: "parking-n", kind: "parking", label: "Parking północny", u: [23, 28], v: [3, 3 + row], spaces },
    { id: "parking-s", kind: "parking", label: "Parking południowy", u: [12, 17], v: [3, 3 + row], spaces },
    { id: "path", kind: "path", label: "Dojście", u: [19, 21], v: [row + 3, row + 6] },
    { id: "waste", kind: "waste", label: "Odpady", u: [7, 10], v: [3, 6] },
  ];
};
const narrow = (depth: number, storeys: number): Spec[] => [
  { id: "house", kind: "building", label: "Dom", u: [4.3, 14.9], v: [12, 12 + depth], storeys, height: storeys === 2 ? 7.5 : 5.5, dwellings: 1, openings: ["front", "back"] },
  { id: "parking", kind: "parking", label: "Parking", u: [3.5, 8.5], v: [4.5, 9.5], spaces: 2 },
  { id: "drive", kind: "drive", label: "Podjazd", u: [4, 8], v: [0.05, 4.5] },
  { id: "path", kind: "path", label: "Dojście", u: [9.5, 10.8], v: [0.1, 12] },
  { id: "terrace", kind: "terrace", label: "Taras", u: [5, 11], v: [12 + depth, 16 + depth] },
];
const deep = (u: [number, number], depth: number, storeys: number): Spec[] => [
  { id: "house", kind: "building", label: "Dom", u, v: [10.5, 10.5 + depth], storeys, height: storeys === 2 ? 8 : 5.5, dwellings: 1, openings: ["front", "right", "back", "left"] },
  { id: "parking", kind: "parking", label: "Parking", u: [4, 9], v: [3.2, 8.2], spaces: 2 },
  { id: "drive", kind: "drive", label: "Podjazd", u: [4.5, 8.5], v: [-2.3, 3.2] },
  { id: "path", kind: "path", label: "Dojście", u: [14, 15.5], v: [-0.5, 10.5] },
  { id: "terrace", kind: "terrace", label: "Taras", u: [11, 18], v: [10.5 + depth, 14 + depth] },
];

const LAYOUTS: Record<string, LayoutElement[][]> = {
  "326201_1.2010.9/36": [semi(12.5, 2), semi(8.5, 2)].map((s) => place([66.4, 18.7], [-47.5, -14.1], s)),
  "326201_1.4119.16/9": [narrow(14, 1), narrow(9, 2)].map((s) => place([26.5, 54.5], [17.3, -11], s)),
  "326201_1.4209.93/7": [service([0, 36], 16, 5), service([4, 28], 14, 4)].map((s) => place([66.6, 30.2], [-21.5, -29.6], s)),
  "326201_1.4114.111/4": [deep([8, 22], 12, 1), deep([9, 19], 9, 2)].map((s) => place([19.8, 2.2], [-34.4, 33.1], s)),
};

const skills = await loadSkills();
let failed = false;
for (const { id, skill } of DEMO_PARCELS) {
  const card = demoCard(id);
  const plan = card.localPlan;
  const zoning: Zoning = plan
    ? verifyExtraction((await Bun.file(`fixtures/zoning/${plan.plan}-${plan.zone}.json`).json()) as Extraction, await Bun.file(`fixtures/resolutions/${resolutionName(plan.documentUrl!)}.json`).json())
    : zoningFromGeneralPlan(card.generalPlan);
  if (!plan) zoning.values.parkingPerDwelling = 1;
  for (const [i, elements] of LAYOUTS[id]!.entries()) {
    const check = checkLayout(card, zoning, skills.find((s) => s.id === skill)!.rules, { access: null }, { name: "", priority: "", rationale: "", elements }, { buildingType: "", minArea: null, wishes: "" });
    const m = check.metrics;
    console.log(id, `v${i + 1}`, check.ok ? "OK" : "FAIL", `coverage ${m.coverage.toFixed(1)} ratio ${m.floorAreaRatio.toFixed(2)} green ${m.green.toFixed(1)} spaces ${m.spaces}/${m.requiredSpaces}`);
    for (const r of check.results.filter((r) => r.status !== "pass")) console.log("   ", r.status, r.source, r.title, "-", r.detail);
    failed ||= !check.ok;
  }
  await Bun.write(`fixtures/layouts/${fixtureName(id)}.json`, `${JSON.stringify(LAYOUTS[id], null, 1)}\n`);
}

showSpecies(await (await emptyStore()).species.all()); showPieces(STARTER_PIECES);
const gardenRules = skills.find((s) => s.id === "garden")!.rules;
for (const file of await readdir("fixtures/gardens")) {
  const { id } = DEMO_PARCELS.find((p) => `${fixtureName(p.id)}.json` === file)!;
  const card = demoCard(id);
  const { layout } = toGarden(gardenAnswer.parse(await Bun.file(`fixtures/gardens/${file}`).json()), card, { name: "", priority: "" });
  const check = checkLayout(card, gardenZoning(null, card), gardenRules, { access: null }, layout, { buildingType: "", minArea: null, wishes: "" });
  console.log(id, "garden", check.ok ? "OK" : "FAIL");
  for (const r of check.results.filter((r) => r.status !== "pass")) console.log("   ", r.status, r.source, r.title, "-", r.detail);
  failed ||= !check.ok;
}
process.exit(failed ? 1 : 0);
