import { define } from "@/lib/garden/pieces/define";
import type { Kit } from "@/lib/garden/pieces/kit";
import * as paint from "@/lib/garden/pieces/paints";
import type { Piece } from "@/lib/garden/pieces/piece";
import { PLANTINGS, type Planting } from "@/lib/garden/pieces/plantings";
import { BUILDS } from "@/lib/garden/pieces/sets/builds";

const sample = (id: string, [width, depth, height]: [number, number, number], draw: (k: Kit) => void): Piece => {
  BUILDS.planter[id] = define({}, draw);
  return { id, set: "planter", name: { pl: id, en: id }, style: "classic", materials: ["wood"], width, depth, height, build: id, settings: {}, traits: {}, description: "" };
};

const surfaces = Object.entries(paint).flatMap(([name, make]) => (typeof make !== "function" || name === "chains" ? [] : [sample(name, [1.4, 0.9, 1], (k) => {
  const own = make();
  k.box([-0.3, 0, -0.1], [0.8, 1, 0.3], own);
  k.pole([0.45, 0, 0.1], [0.45, 0.8, 0.1], 0.14, own, { sides: 20 });
  k.slab([[-0.7, 0.08, 0.45], [0.7, 0.08, 0.45], [0.7, 0.3, 0.05], [-0.7, 0.3, 0.05]], 0.03, own);
})]));

const helpers = [
  ...(["gable", "hip", "mono", "flat"] as const).map((kind, i) => sample(`roof-${kind}`, [3, 2.2, 2.6], (k) => {
    k.wall([-1.35, 0, 0.95], [1.35, 0, 0.95], 1.8, { lie: i % 2 === 0 }, paint.wood());
    k.wall([1.35, 0, 0.95], [1.35, 0, -0.95], 1.8, { lie: i % 2 === 0 }, paint.wood());
    k.wall([-1.35, 0, -0.95], [-1.35, 0, 0.95], 1.8, { lie: i % 2 === 0 }, paint.wood());
    k.roof(kind, { at: [0, 1.8, 0], size: [3, 2.2], rise: 0.76, paint: [paint.shingles(), paint.tiles(), paint.corrugated(), paint.felt()][i]!, gable: paint.wood(), trim: paint.paintedWood("#e9e4d8") });
  })),
  sample("roof-gable-z", [2.2, 3, 2.6], (k) => { k.box([0, 0, 0], [1.9, 1.8, 2.7], paint.redBrick()); k.roof("gable", { at: [0, 1.8, 0], size: [2.2, 3], rise: 0.76, paint: paint.shakes(), gable: paint.wood(), trim: paint.wood() }); }),
  sample("pointedRoof", [3, 3, 3], (k) => { k.around(6, 1.3, ([x, , z]) => k.box([x, 0, z], [0.1, 2.1, 0.1], paint.wood()), Math.PI / 6); k.pointedRoof([0, 2.1, 0], 1.6, 0.8, 6, paint.shingles()); }),
  sample("deck-legs-cushion", [1.8, 0.8, 0.8], (k) => { k.deck([0, 0.36, 0], [1.8, 0.8], {}, paint.wood()); k.legs([0, 0, 0], [1.8, 0.36, 0.8], 0.06, paint.wood(), { inset: 0.05, splay: 0.05 }); k.cushion([-0.4, 0.39, 0], [0.7, 0.14, 0.7], paint.fabric()); k.cushion([0.4, 0.39, -0.25], [0.6, 0.45, 0.14], paint.fabric("#b86b4b"), { turn: [-0.3, 0, 0] }); }),
  sample("wheels", [1.4, 0.5, 0.8], (k) => { k.wheel([-0.35, 0.3, 0], 0.3, 0.08, paint.rubber(), paint.metal("#b03a2e"), { axle: "z" }); k.wheel([0.35, 0.3, 0], 0.3, 0.05, paint.wood(), paint.wood(), { axle: "z", spokes: 8 }); }),
  sample("rocks-stoneRing", [2, 1.2, 0.5], (k) => { k.stoneRing([-0.5, 0, 0], 0.4, 0.3, [0.24, 0.1, 0.16], paint.stone()); k.rock([0.5, 0, 0.2], [0.5, 0.35, 0.4], paint.stone()); k.rock([0.7, 0, -0.3], [0.6, 0.5, 0.5], paint.stone("#b09a80"), true); }),
  sample("sheet-stripe-rope-chain", [2.4, 1, 1.2], (k) => { k.sheet((u, v) => [(u - 0.5) * 2, 0.9 - 0.4 * Math.sin(u * Math.PI), (0.5 - v) * 0.8], paint.fabric("#efe6d2"), { parts: [14, 6], stripe: paint.fabric("#3f6f8f") }); k.rope([-1.2, 1.2, 0], [1.2, 1.2, 0], paint.ropes(), { sag: 0.2, radius: 0.02 }); k.chain([1.15, 0, 0.4], [1.15, 1.2, 0.4], paint.chains()); }),
  sample("lathe-pot-barrel", [1.6, 0.8, 0.9], (k) => { k.lathe([-0.4, 0, 0], [[0, 0], [0.2, 0], [0.32, 0.45], [0.36, 0.45], [0.36, 0.52], [0.31, 0.52], [0.29, 0.44], [0, 0.44]], paint.tiles("#c06a45"), { sides: 18 }); k.lathe([0.4, 0, 0], [[0.28, 0], [0.34, 0.4], [0.28, 0.85], [0.25, 0.85], [0.25, 0.8], [0, 0.8]], paint.wood(), { sides: 18, upright: true }); }),
  sample("fire", [1, 1, 0.9], (k) => { k.stoneRing([0, 0, 0], 0.4, 0.2, [0.22, 0.1, 0.15], paint.stone()); k.disc([0, 0, 0], 0.34, 0.08, paint.ash()); k.fire([0, 0.08, 0], 0.28, 0.8); }),
  ...(Object.keys(PLANTINGS) as Planting[]).map((kind) => sample(`plant-${kind}`, [0.5, 0.5, 0.6], (k) => { k.box([0, 0, 0], [0.4, 0.25, 0.4], paint.paintedWood("#dfe3e0")); k.plant([0, 0.24, 0], kind, { spread: 0.45, height: 0.36 }); })),
];

/** To look up, not a part of the garden: what every surface and helper looks like. */
export const SAMPLES: Record<string, Piece[]> = { surfaces, helpers };
