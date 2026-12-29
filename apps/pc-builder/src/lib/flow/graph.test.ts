import { expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { propose, revise, understand } from "../server/service";
import { needs } from "@/testing/parts";
import { BOX, BOXES, CANVAS, curve, GROUPS, hops, LINKS, linkKey } from "./graph";
import { type Step, throughHub } from "./trace";

const box = (id: string) => BOXES.find((b) => b.id === id)!;

test("the graph names real files, all API routes and only known boxes", () => {
  for (const b of BOXES) if (b.file) expect(existsSync(b.file)).toBe(true);
  expect(readdirSync("src/app/api").map((d) => `api-${d}`).sort()).toEqual(BOXES.filter((b) => b.id.startsWith("api-")).map((b) => b.id).sort());
  expect(new Set(BOXES.map((b) => b.id)).size).toBe(BOXES.length);
  expect(new Set(LINKS.map((l) => linkKey(l.from, l.to))).size).toBe(LINKS.length);
  for (const l of LINKS) expect(curve(box(l.from), box(l.to))).not.toContain("NaN");
});

test("boxes do not overlap and stay on the canvas", () => {
  for (const a of BOXES) {
    expect(a.x + BOX.width <= CANVAS.width && a.y + BOX.height <= CANVAS.height).toBe(true);
    for (const b of BOXES) if (a !== b) expect(Math.abs(a.x - b.x) >= BOX.width || Math.abs(a.y - b.y) >= BOX.height).toBe(true);
  }
  for (const g of GROUPS) expect(g.x + g.width <= CANVAS.width && g.y + g.height <= CANVAS.height).toBe(true);
});

test("every step of a real run follows links of the graph", async () => {
  process.env.MODEL = "fake:demo";
  const known = new Set(LINKS.map((l) => linkKey(l.from, l.to)));
  const wanted = needs({ budget: 20_000 });
  const read = await understand("Komputer do gier w 1440p, do 20000 zł");
  const made = await propose(wanted, {}, { "cpu-amd-ryzen-5-7600x": 900 });
  if (!("proposals" in made)) throw new Error("no builds");
  const first = made.proposals[0]!;
  const changed = await revise(wanted, {}, {}, first.build, first.name, "ciszej");
  const short = await propose(needs({ budget: 2000 }), {}, {});
  const steps: Step[] = [...read.trace, ...made.trace, ...changed.trace, ...short.trace];
  expect("shortage" in short).toBe(true);
  expect(made.trace.filter((s) => s.title === "Model wybiera części")).toHaveLength(2);
  const inHub = [...read.trace, ...made.trace, ...changed.trace, ...short.trace].map(throughHub);
  expect(inHub.flatMap((s) => s.path)).not.toContain("screen");
  for (const s of [...steps, ...inHub]) for (const [a, b] of hops(s.path)) expect([s.title, a, b, known.has(linkKey(a, b))]).toEqual([s.title, a, b, true]);
  expect(JSON.stringify(steps)).not.toContain("1440p");
});
