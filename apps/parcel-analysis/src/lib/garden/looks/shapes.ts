import { bright, dir, GOLDEN, mix, tone, TURN, UP, v, WHITE } from "./mesh";
import { type Drawn, filling, onDome, onMound, outward, some, spread, steep, stems, treeFrame, turning, TWIG, twigs, upAlong } from "./parts";
import { bunch, PERENNIALS, RED_STALK } from "./perennials";
import type { SettingsOf, ShapeId } from "./settings";
import { SHRUBS } from "./shrubs";
import { body, TREE_BUILDERS } from "./trees";

export type Builders = { [I in ShapeId]: (d: Drawn, settings: SettingsOf<I>) => void };

const LEAF_PICTURE = { rose: "rose-leaf", fingers: "fingers", divided: "divided" } as const;

export const BUILDERS: Builders = {
  ...SHRUBS,

  tuft(d, { blades, bladeWidth, arch, plumes, plumeLength, plumeWidth, bristles, open, leafy }) {
    const { mesh, random, radius, height } = d;
    const hair = bladeWidth < 0.004;
    const [low, high] = [d.dry ? 0.75 : hair ? 0.85 : 0.6, 1.15];
    const place = (k: number, turn: number, long: number, lean: number, droop: number, segments: number) => {
      const foot = radius * 0.3 * k;
      const room = radius * (0.85 + random() * 0.15) - foot;
      const reach = (part: number) => {
        let [far, way] = [0, 1.56 - k * lean * part];
        for (let i = 1; i <= segments; i++) { far += Math.cos(way) / segments; way -= (droop * (2 * i - 1)) / segments ** 2; }
        return Math.max(0.01, far);
      };
      let part = 1;
      while (part > 0.7 && reach(part) * long > room) part *= 0.92;
      return [dir(turn, 0).multiplyScalar(foot), dir(turn, 1.56 - k * lean * part), { length: Math.min(long, room / reach(part)), droop, late: true, segments }] as const;
    };
    const sheaves = hair ? 28 : 24;
    for (let i = 0; i < sheaves; i++) {
      const k = outward(i, sheaves);
      const t = 0.9 + random() * 0.35;
      const [foot, way, bend] = place(k, i * GOLDEN + random() * 0.4, height * leafy * (0.84 + random() * 0.12) * (1 - k * 0.25), 0.05 + arch * 0.5 + open * 0.9, arch * (0.3 + k * 0.9), 3);
      mesh.sheet(foot, way, { ...bend, width: radius * (hair ? 0.85 : 0.7 - 0.3 * open), roll: hair ? (i * 1.9) % 3 : 0, picture: hair ? "hair" : "fountain", low: bright(d.leaf, low * t), high: bright(d.leaf, high * t) });
    }
    for (let i = 0; i < blades; i++) {
      const k = outward(i, blades) ** 0.8;
      const t = 0.95 + random() * 0.35;
      const [foot, way, bend] = place(k, i * GOLDEN + random(), height * leafy * (0.8 + random() * 0.4), 0.05 + arch * 0.6 + open * 0.9, arch * (1.1 + random() * 2.2), 4);
      mesh.sheet(foot, way, { ...bend, width: bladeWidth, picture: "blade", low: bright(d.leaf, low * t), high: bright(d.leaf, (high + 0.15) * t), pointed: true });
    }
    if (!d.bloom && !d.autumn && !d.dry) return;
    mesh.foliage = 0;
    const silk = mix(d.flower, WHITE, d.bloom ? 0 : 0.2);
    for (let i = 0; i < plumes; i++) {
      const k = outward(i, plumes, 0.3);
      const turn = i * GOLDEN + 0.7;
      const long = Math.max(height * 0.2, height * (0.86 + random() * 0.16) - plumeLength * 0.6);
      const lean = Math.min(0.08 + arch * 0.24 + open * 0.6, Math.max(0, radius * 0.7 - plumeLength * 0.25) / long);
      const stalk = mesh.blade(dir(turn, 0).multiplyScalar(radius * 0.25 * k), dir(turn, 1.56 - k * lean), long, 0.012, 0.3 * arch, 2, d.leaf, tone("#c9b184"));
      const foot = stalk.end.clone().addScaledVector(stalk.way, -0.15 * plumeLength);
      mesh.ball = stalk.end.clone().addScaledVector(stalk.way, -0.25 * plumeLength);
      const turned = random();
      for (const a of [0, Math.PI / 2]) mesh.card(foot, dir(turn + a + turned, 0), stalk.way, plumeLength * plumeWidth, plumeLength, bristles ? "brush" : "plume", bright(silk, 0.95), { bend: 0.25 });
      mesh.ball = null;
    }
  },

  "leafy-bush"(d, { leaves, leafSize, flowers, flowerSize, hips, leaf, flower }) {
    const { mesh, random, radius, height } = d;
    const wood = stems(d, some(d, d.bare ? 14 : 9), radius * (d.bare ? 0.92 : 0.7), height * (d.bare ? 0.88 : 0.68), leaf === "rose" ? 0.008 : 0.005, tone(d.bare ? "#7d6a48" : "#5d6b38"), 0.12);
    if (d.bare) {
      twigs(d, wood, 0.16, tone("#7d6a48"), 0.06);
      mesh.foliage = 0;
      if (hips && !d.sprouting) for (const s of wood) mesh.lump(s.end, 0.014, 0, tone("#a32a1c"), tone("#cf3d25"), 1);
      return;
    }
    if (leaf === "fingers") body(d, { from: 0, to: height * 0.74 * (0.4 + 0.6 * d.full), reach: radius * 0.68 * (0.4 + 0.6 * d.full), widest: 0.45, square: 2.3 }, 0.92, 8, 4, 1.15);
    const n = some(d, leaves);
    for (let i = 0; i < n; i++) {
      const p = onDome(d, i, n, radius * 0.92, height * 0.86, 0.02);
      if (i % 4 === 0 && leaf !== "fingers") p.at.multiplyScalar(0.65);
      mesh.card(p.at.addScaledVector(p.out, -0.35 * leafSize), steep(p.out).applyAxisAngle(UP, (random() - 0.5) * 1.4), UP, leafSize, leafSize, LEAF_PICTURE[leaf], bright(d.leaf, 0.95 + random() * 0.5), { bend: 0.15 });
    }
    if (!d.bloom) return;
    mesh.foliage = 0;
    const open = some(d, flowers);
    for (let i = 0; i < open; i++) {
      const p = onDome(d, i + 0.4, open, radius * 0.9, height * (flower === "bowl" ? 0.9 : 0.8), flower === "bowl" ? 0.5 : 0.12);
      if (flower === "saucer") p.at.multiplyScalar(0.96);
      const width = flowerSize * (0.9 + random() * 0.25);
      const up = upAlong(p.out);
      if (flower === "saucer") {
        const cluster = width * 3;
        mesh.card(p.at.addScaledVector(up, -cluster / 2), p.out, up, cluster, cluster, "saucers", bright(d.bloom, 1.15 + random() * 0.2), { fold: 0.12 });
        continue;
      }
      mesh.card(p.at.addScaledVector(up, -width / 2), p.out, up, width, width, "rose", bright(mix(d.bloom, WHITE, 0.22), 1.15 + random() * 0.2), { bend: 0.2, fold: flower === "bowl" ? 0.4 : 0.24 });
    }
  },

  "round-heads"(d, { heads, headSize, leafSize, dryHeads }) {
    const { mesh, random, radius, height } = d;
    const wood = d.bare ? stems(d, some(d, 12), radius * 0.8, height * 0.84, 0.011, tone("#8f7d5c"), 0.05) : [];
    if (d.sprouting) return twigs(d, wood, 0.05, tone("#8f7d5c"), 0.11);
    if (!d.bare) filling(d, 3, radius * 0.24, height * 0.4, radius * 0.42);
    const flowers = d.bloom ?? (d.autumn ? mix(d.flower, tone("#d98f7c"), 0.9) : d.bare && dryHeads ? tone("#a98a66") : null);
    const n = some(d, heads);
    const tops = d.bare ? wood.map((s, turn) => ({ at: s.end, out: s.out, turn })) : Array.from({ length: n }, (_, i) => onDome(d, i, n, radius * 0.86, height * 0.84, 0.12));
    tops.forEach((top, i) => {
      if (!d.bare) for (let pair = 0; pair < 2; pair++) for (let o = 0; o < 4 - pair * 2; o++) {
        const across = top.out.clone().cross(dir(top.turn * 3 + i, 0.2)).normalize().applyAxisAngle(top.out, (o * Math.PI) / (2 - pair) + pair * 0.8);
        const length = leafSize * (pair ? 1.12 : 0.88) * (0.9 + random() * 0.25);
        const t = 0.95 + random() * 0.4;
        mesh.sheet(top.at.clone().addScaledVector(top.out, -0.03 - pair * 0.09), across.addScaledVector(top.out, 0.28).normalize(), { length, width: length * 0.74, picture: "toothed", low: bright(d.leaf, t * 0.95), high: bright(d.leaf, t * 1.12), droop: 0.75, fold: 0.12 });
      }
      if (!flowers) return;
      mesh.foliage = 0;
      const size = (headSize / 2) * (d.bare ? 0.82 : 1) * (0.88 + random() * 0.26);
      const at = top.at.clone().addScaledVector(top.out, 0.035);
      const colour = bright(flowers, 1.2 + random() * 0.25);
      mesh.ball = at.clone().add(v(0, -size * 0.2, 0));
      mesh.cap(at, size, 0.84, "head", bright(colour, 0.72), colour, i, 5);
      for (let j = 0; j < 3; j++) {
        const o = dir(j * GOLDEN + i, 1.2 - j * 0.4);
        const up = upAlong(o);
        const width = size * 0.52;
        mesh.card(at.clone().add(v(o.x * size * 1.05, o.y * size * 0.89, o.z * size * 1.05)).addScaledVector(up, -width / 2), o, up, width, width, "floret", bright(mix(colour, WHITE, 0.12), 0.8 + 0.25 * o.y));
      }
      mesh.ball = null;
      mesh.foliage = 1;
    });
  },

  spikes(d, { spikes, spikeLength, cushion, leafWidth, broadLeaves, lean, loose }) {
    const { mesh, random, radius, height } = d;
    const leaves = broadLeaves ? 120 : d.bloom ? 180 : 330;
    for (let i = 0; i < leaves; i++) {
      const p = onDome(d, i, leaves, radius * 0.8, height * cushion);
      if (broadLeaves) {
        const t = 0.8 + random() * 0.4;
        const q = onMound(d, i, leaves, radius * 0.72, height * cushion * 0.72);
        mesh.sheet(q.at, dir(q.turn + (random() - 0.5) * 1.6, 1.15 - q.k * 0.85 + random() * 0.4), { length: leafWidth * (2.8 + random() * 0.8), width: leafWidth, picture: "leaf", low: bright(d.leaf, 0.85 * t), high: bright(d.leaf, 1.15 * t), roll: (random() - 0.5) * 1.2 });
        continue;
      }
      mesh.blade(p.at.clone().multiplyScalar(0.45 + random() * 0.2), p.out.clone().add(v(0, 0.35, 0)).normalize(), height * (0.24 + random() * 0.08), leafWidth, 0, 1, bright(d.leaf, 0.7), bright(d.leaf, 1.15));
    }
    if (!d.bloom) return;
    mesh.foliage = 0;
    const n = some(d, spikes);
    const foot = loose ? 0.8 : 0.4;
    for (let i = 0; i < n; i++) {
      const k = outward(i, n, 0.3);
      const out = dir(i * GOLDEN + random() * 0.3, 1.52 - k * 1.1 * lean);
      const stalk = mesh.blade(v(out.x * radius * foot, height * 0.25, out.z * radius * foot), out, Math.max(0.02, height * (0.6 + random() * 0.16) - spikeLength), 0.006, 0.08, 2, d.leaf);
      if (loose) {
        const turned = random() * 3;
        mesh.ball = stalk.end.clone().addScaledVector(stalk.way, -spikeLength * 0.8);
        for (const a of [0, Math.PI / 2]) mesh.card(stalk.end, dir(turned + a, 0), stalk.way, spikeLength * 0.23, spikeLength, "ring-spike", bright(d.bloom, 1.05 + random() * 0.35));
        mesh.ball = null;
        continue;
      }
      mesh.whorls(stalk.end, stalk.way, spikeLength, 0.005 + spikeLength * 0.1, 4, bright(d.bloom, 0.65), mix(d.bloom, WHITE, 0.12));
    }
  },

  /** Broad leaves on their own stalks. Each lies at another angle, as those of a real one. */
  rosette(d, { leaves, leafSize, roundness, stalks, smooth, bunches }) {
    const { mesh, random, radius, height } = d;
    for (let i = 0; i < leaves; i++) {
      const k = (i + 0.5) / leaves;
      const turn = i * GOLDEN + (random() - 0.5) * 0.7;
      const t = 0.9 + random() * 0.35;
      const rise = 1.42 - k * 0.85;
      const stalk = mesh.blade(v(), dir(turn, rise), Math.min(height * (0.62 - k * 0.24) * (0.85 + random() * 0.3), (0.4 * radius) / Math.cos(rise)), 0.016, 0.4, 1, bright(d.leaf, 0.9), bright(d.leaf, 1.1));
      const young = i < 5;
      const length = radius * leafSize * (young ? 0.7 : 0.75 + random() * 0.45);
      mesh.sheet(stalk.end, dir(turn + (young ? Math.PI : 0) + (random() - 0.5) * 0.9, 0.75 - k * 0.7 + (random() - 0.5) * 0.6), {
        length, width: length * roundness, picture: smooth ? "paddle" : "heart", low: bright(smooth ? turning(d, i) : d.leaf, t), high: bright(smooth ? turning(d, i) : d.leaf, t * 1.12), droop: 0.55 + random() * 0.75, fold: 0.06 + random() * 0.08, roll: (random() - 0.5) * 0.9, segments: 3,
      });
    }
    if (!d.bloom) return;
    mesh.foliage = 0;
    for (let i = 0; i < stalks; i++) {
      const stalk = mesh.blade(v(0, height * 0.25, 0), dir(i * GOLDEN + 0.5, 1.33), height * ((bunches ? 0.62 : 0.86) + random() * 0.1), bunches ? 0.018 : 0.012, 0.12, 2, bunches ? RED_STALK : d.leaf);
      if (bunches) { bunch(d, stalk.end, stalk.way, 14, height * 0.13, height * 0.1); continue; }
      for (let j = 0; j < 10; j++) {
        const at = stalk.end.clone().addScaledVector(stalk.way, -j * 0.027);
        const a = i + j * GOLDEN;
        const side = v(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.017);
        const far = at.clone().addScaledVector(v(Math.cos(a), -0.55, Math.sin(a)).normalize(), 0.055);
        const lip = far.clone().add(v(0, 0.02, 0));
        mesh.tri(at, far.clone().add(side), lip, d.bloom);
        mesh.tri(at, lip, far.clone().sub(side), d.bloom);
        mesh.tri(at, far.clone().sub(side), far.clone().add(side), bright(d.bloom, 0.8));
      }
    }
  },

  "hanging-crown"(d, { bark, marks, branches, foliage, hang }) {
    const { mesh, random, height } = d;
    const thick = 0.012 * height;
    const { ends, axis, width } = treeFrame(d, { bark: tone(bark), twig: TWIG, thick, branches, firstBranch: 0.2, rise: 0.6, crown: (t) => 0.18 + 0.82 * (1 - t) ** 0.65 });
    mesh.foliage = 0;
    if (marks) for (let i = 0; i < 34; i++) {
      const t = i < 9 ? random() * 0.08 : 0.06 + random() ** 1.3 * 0.62;
      const turn = random() * TURN;
      const wide = 0.35 + random() * 0.45;
      const tall = v(0, 0.025 + random() * 0.05 + (i < 9 ? 0.08 : 0), 0);
      const on = (a: number) => axis(t).addScaledVector(dir(turn + a, 0), width(t) * 1.04);
      const [middle, left, right] = [on(0), on(-wide), on(wide)];
      for (const side of [left, right]) for (const end of [middle.clone().add(tall), middle.clone().sub(tall)]) mesh.tri(middle, side, end, tone("#2b2725"));
    }
    if (d.bare) {
      const n = some(d, 330);
      for (let i = 0; i < n; i++) {
        const e = spread(ends, i, n);
        const way = e.out.clone().applyAxisAngle(UP, (random() - 0.5) * 2.4).multiplyScalar(0.8).add(v(0, 0.45, 0)).normalize();
        const twig = mesh.blade(e.at, way, hang * (0.55 + random() * 0.75), 0.035, 1.9, 3, TWIG);
        if (d.sprouting) mesh.card(twig.end, dir(i, 0.2), UP, 0.2, 0.2, "sprig", bright(d.leaf, 1.2));
      }
      return;
    }
    mesh.foliage = 1;
    const n = some(d, foliage);
    for (let i = 0; i < n; i++) {
      const e = spread(ends, i, n);
      const long = hang * (0.6 + random() * 0.55);
      const aside = dir(random() * TURN, 0).multiplyScalar(random() * 0.35);
      mesh.card(e.at.clone().add(aside).add(v(0, 0.3, 0)), dir(random() * TURN, 0), v(0, -1, 0), long * 0.62, long, "birch", bright(d.leaf, 1.25 * (0.82 + random() * 0.36)), { bend: 0.12, hang: true });
    }
  },

  ...TREE_BUILDERS,
  ...PERENNIALS,
};
