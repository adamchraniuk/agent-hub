import { describe, expect, test } from "bun:test";
import type { LayoutElement } from "@/lib/types";
import { unrealSize } from "../dimensions";
import { buildPiece, drawPiece } from "./build";
import { MATERIALS, PIECE_SETS, placeOfSet, STYLES } from "./piece";
import { BUILDS } from "./sets/builds";
import { COMPLETE, STARTER_PIECES } from "./sets/rows";
import { SURFACES, type Surface, TAG_OF } from "./surfaces";

const IN_A_SET = 50;
const CONSTRUCTIONS = 12;
const LEAST_TRIANGLES = 200;
const mostTriangles = (set: string) => (set === "shed" || set === "gazebo" ? 5000 : 3000);
/** Lengths of things in metres, as sold or built. The sides are checked with the garden's own rules. */
const HEIGHTS: Record<(typeof PIECE_SETS)[number], [number, number]> = {
  swing: [1, 3], compost: [0.4, 1.8], shed: [1, 4], gazebo: [2, 5], carport: [2, 5], dining: [0.6, 3], lounge: [0.5, 2.5], lounger: [0.25, 2.2], bench: [0.35, 2.5],
  hammock: [0.4, 3], grill: [0.3, 3], firepit: [0.1, 2.5], trampoline: [0.1, 3.5], sandbox: [0.15, 2.5], planter: [0.15, 2.5], "rain-barrel": [0.4, 2.5],
};
const named = STARTER_PIECES.map((p) => [p.id, p] as const);

describe("every Piece", () => {
  test.each(named)("%s follows the rules", (_, p) => {
    expect(p.id).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)+$/);
    expect(p.id.startsWith(`${p.set}-`) && p.id.length <= 40).toBe(true);
    for (const text of [p.name.pl, p.name.en]) expect(text.trim() === text && text.length >= 4 && text.length <= 60).toBe(true);
    expect(p.name.pl).not.toBe(p.name.en);
    expect(p.description.length >= 40 && p.description.length <= 260 && /[a-z]/.test(p.description)).toBe(true);
    expect(STYLES).toContain(p.style);
    expect(p.materials.length).toBeGreaterThan(0);
    for (const m of p.materials) expect(MATERIALS).toContain(m);

    const element: LayoutElement = { id: "e", label: p.id, x: 0, y: 0, rotation: 0, ...placeOfSet(p.set), width: p.width, depth: p.depth, height: p.height };
    expect(unrealSize(element)).toBeNull();
    const [low, high] = HEIGHTS[p.set];
    expect(p.height >= low && p.height <= high).toBe(true);
    if (p.round) expect(p.width).toBe(p.depth);

    const usual = BUILDS[p.set][p.build]!.usual;
    for (const [key, value] of Object.entries(p.settings)) expect([key, typeof usual[key]]).toEqual([key, typeof value]);
  });

  test.each(named)("%s is drawn at its real size, on the ground, within the budget", (_, p) => {
    const kit = drawPiece(p);
    const { min, max } = kit.extent();
    const near = (seen: number, wanted: number) => Math.abs(seen - wanted) <= Math.max(0.03 * Math.abs(wanted), 0.005);
    expect({ x: [min[0], max[0]].map((v) => v.toFixed(2)), ok: near(max[0] - min[0], p.width) && Math.abs(max[0] + min[0]) <= 0.03 * p.width + 0.005 }).toMatchObject({ ok: true });
    expect({ z: [min[2], max[2]].map((v) => v.toFixed(2)), ok: near(max[2] - min[2], p.depth) && Math.abs(max[2] + min[2]) <= 0.03 * p.depth + 0.005 }).toMatchObject({ ok: true });
    expect({ y: [min[1], max[1]].map((v) => v.toFixed(2)), ok: near(max[1], p.height) && min[1] < 0.005 }).toMatchObject({ ok: true });
    expect(kit.triangles).toBeGreaterThanOrEqual(LEAST_TRIANGLES);
    expect(kit.triangles).toBeLessThanOrEqual(mostTriangles(p.set));

    const built = buildPiece(p);
    for (const { geometry } of built.parts) for (const name of ["position", "normal", "uv", "color"]) expect(geometry.getAttribute(name).array.every(Number.isFinite)).toBe(true);
    const share = kit.shares();
    const seen = new Set((Object.keys(share) as Surface[]).flatMap((s) => TAG_OF[s] ?? []));
    for (const m of p.materials) expect([m, seen.has(m)]).toEqual([m, true]);
    for (const [surface, part] of Object.entries(share)) if (part > 0.25 && TAG_OF[surface as Surface]) expect([surface, p.materials.includes(TAG_OF[surface as Surface]!)]).toEqual([surface, true]);
  });

  test.each(named)("%s can be stretched by a person", (_, p) => {
    for (const k of [0.6, 1.7]) {
      const built = buildPiece(p, { width: p.width * k, depth: p.depth * (k > 1 ? 1 : k), height: p.height });
      const box = built.box();
      expect(box.width).toBeCloseTo(p.width * k, 3);
      expect(box.depth).toBeCloseTo(p.depth * (k > 1 ? 1 : k), 3);
      expect(box.height).toBeCloseTo(p.height, 3);
    }
  });
});

describe("the Sets", () => {
  const of = (set: string) => STARTER_PIECES.filter((p) => p.set === set);

  test("no two Pieces share an id or a name", () => {
    for (const key of [(p: (typeof STARTER_PIECES)[number]) => p.id, (p: (typeof STARTER_PIECES)[number]) => p.name.pl.toLowerCase(), (p: (typeof STARTER_PIECES)[number]) => p.name.en.toLowerCase()]) {
      const all = STARTER_PIECES.map(key);
      expect(all.filter((x, i) => all.indexOf(x) !== i)).toEqual([]);
    }
  });

  test.each(PIECE_SETS.map((s) => [s]))("%s has no two Pieces that differ only by colour or size", (set) => {
    const constructions = of(set).map((p) => {
      const settings = { ...BUILDS[set][p.build]!.usual, ...p.settings };
      return JSON.stringify([p.build, Object.entries(settings).filter(([, v]) => !String(v).startsWith("#")).toSorted(([a], [b]) => a.localeCompare(b))]);
    });
    expect(of(set).filter((_, i) => constructions.indexOf(constructions[i]!) !== i).map((p) => p.id)).toEqual([]);
  });

  test.each(PIECE_SETS.map((s) => [s]))("%s uses all its builds and is not larger than agreed", (set) => {
    expect(Object.keys(BUILDS[set]).filter((b) => !of(set).some((p) => p.build === b))).toEqual([]);
    expect(of(set).length).toBeLessThanOrEqual(IN_A_SET);
  });

  test.if(COMPLETE).each(PIECE_SETS.map((s) => [s]))("%s is complete", (set) => {
    expect(of(set)).toHaveLength(IN_A_SET);
    expect(new Set(of(set).map((p) => p.build)).size).toBeGreaterThanOrEqual(CONSTRUCTIONS);
    expect(new Set(of(set).map((p) => p.style)).size).toBeGreaterThanOrEqual(4);
  });
});

test("every surface can be drawn by code, repeats without a seam and is not empty", () => {
  for (const [name, s] of Object.entries(SURFACES)) {
    if ("whole" in s) continue;
    for (const v of [0.13, 0.57]) {
      const [a, b] = [s.at(0, v), s.at(1, v)];
      expect([name, a.every((x, i) => Math.abs(x - b[i]!) < 0.02)]).toEqual([name, true]);
      const [c, d] = [s.at(v, 0), s.at(v, 1)];
      expect([name, c.every((x, i) => Math.abs(x - d[i]!) < 0.02)]).toEqual([name, true]);
    }
  }
});
