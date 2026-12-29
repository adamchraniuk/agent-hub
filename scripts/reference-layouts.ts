import { buildCard } from "../src/lib/card";
import { DEMO_PARCELS, fixtureName } from "../src/lib/demo";
import type { Point } from "../src/lib/geo/polygon";
import { type Extraction, verifyExtraction, zoningFromGeneralPlan } from "../src/lib/agent/zoning";
import { checkLayout } from "../src/lib/rules/check";
import { loadSkills } from "../src/lib/skills";
import type { LayoutElement, ParcelSources, Zoning } from "../src/lib/types";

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
  { id: "house", kind: "building", label: "Dom", u: [4.3, 14.9], v: [12, 12 + depth], storeys, height: storeys === 2 ? 8 : 5.5, dwellings: 1, openings: ["front", "back"] },
  { id: "parking", kind: "parking", label: "Parking", u: [3.2, 8.2], v: [4.5, 9.5], spaces: 2 },
  { id: "drive", kind: "drive", label: "Podjazd", u: [3.7, 7.7], v: [0.05, 4.5] },
  { id: "path", kind: "path", label: "Dojście", u: [9.5, 10.8], v: [0.1, 12] },
  { id: "terrace", kind: "terrace", label: "Taras", u: [5, 11], v: [12 + depth, 16 + depth] },
];
const wide = (w: number, storeys: number): Spec[] => [
  { id: "house", kind: "building", label: "Dom", u: [20, 20 + w], v: [7.5, 16.7], storeys, height: storeys === 2 ? 8 : 5.5, dwellings: 1, openings: ["front", "right", "back", "left"] },
  { id: "parking", kind: "parking", label: "Parking", u: [10, 15], v: [3.2, 8.2], spaces: 2 },
  { id: "drive", kind: "drive", label: "Podjazd", u: [10, 15], v: [0.05, 3.2] },
  { id: "path", kind: "path", label: "Dojście", u: [22, 23.5], v: [0.1, 7.5] },
  { id: "terrace", kind: "terrace", label: "Taras", u: [23, 30], v: [16.7, 19.6] },
];

const LAYOUTS: Record<string, LayoutElement[][]> = {
  "206101_1.0013.366/46": [semi(12.5, 2), semi(8.5, 2)].map((s) => place([41.4, 0.8], [-40.7, 19.9], s)),
  "206101_1.0002.506/19": [narrow(16.5, 1), narrow(9, 2)].map((s) => place([0.2, 39.6], [13.6, 13.8], s)),
  "206101_1.0018.71/6": [service([-5, 38], 17, 8), service([2, 29], 15, 5)].map((s) => place([4.9, 39.8], [22.1, 33.8], s)),
  "206101_1.0014.1670/15": [wide(18, 1), wide(10, 2)].map((s) => place([0.3, 24.6], [65.6, 8.3], s)),
};
const ZONING: Record<string, [string, string]> = {
  "206101_1.0013.366/46": ["143-1.3MN,U,ZP", "143XXXIII53817txt1"],
  "206101_1.0002.506/19": ["84-1.8MN", "84XXIX33208txt1"],
  "206101_1.0018.71/6": ["75-4.8P,U", "75XLV64421txt1"],
};

const skills = await loadSkills();
let failed = false;
for (const { id, skill } of DEMO_PARCELS) {
  const card = buildCard((await Bun.file(`fixtures/parcels/${fixtureName(id)}.json`).json()) as ParcelSources, true);
  const source = ZONING[id];
  const zoning: Zoning = source
    ? verifyExtraction((await Bun.file(`fixtures/zoning/${source[0]}.json`).json()) as Extraction, await Bun.file(`fixtures/resolutions/${source[1]}.json`).json())
    : { ...zoningFromGeneralPlan(card.generalPlan) };
  if (!source) zoning.values.parkingPerDwelling = 1;
  for (const [i, elements] of LAYOUTS[id]!.entries()) {
    const check = checkLayout(card, zoning, skills.find((s) => s.id === skill)!.rules, { access: null }, { name: "", priority: "", rationale: "", elements }, { buildingType: "", minArea: null, wishes: "" });
    const m = check.metrics;
    console.log(id, `v${i + 1}`, check.ok ? "OK" : "FAIL", `coverage ${m.coverage.toFixed(1)} ratio ${m.floorAreaRatio.toFixed(2)} green ${m.green.toFixed(1)} spaces ${m.spaces}/${m.requiredSpaces}`);
    for (const r of check.results.filter((r) => r.status !== "pass")) console.log("   ", r.status, r.source, r.title, "-", r.detail);
    failed ||= !check.ok;
  }
  await Bun.write(`fixtures/layouts/${fixtureName(id)}.json`, `${JSON.stringify(LAYOUTS[id], null, 1)}\n`);
}
if (failed) process.exit(1);
