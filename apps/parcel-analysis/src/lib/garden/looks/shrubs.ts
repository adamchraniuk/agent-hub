import { bright, type Colour, dir, GOLDEN, mix, tone, TURN, UP, v, type V, WHITE } from "./mesh";
import { type Drawn, filling, onDome, outward, some, steep, upAlong } from "./parts";
import type { Picture } from "./pictures";
import type { Builders } from "./shapes";

const LEAF = { fine: "fine-sprig", oval: "sprig", toothed: "toothed-sprig", heart: "heart-sprig", lobed: "lobed-sprig", paired: "paired-sprig" } as const satisfies Record<string, Picture>;
const BERRY = tone("#c4231a");

interface Rod { end: V; way: V; on: (t: number) => V }
/** More stems than this are simpler, to keep to the budget. */
const MANY = 30;
/** Stems from one stool. `spreading` takes them from a sheaf to a fountain. */
function rods(d: Drawn, n: number, high: number, width: number, colour: Colour, spreading: number, reach = 0.88): Rod[] {
  const { mesh, random, radius } = d;
  mesh.foliage = 0;
  const all = Array.from({ length: n }, (_, i) => {
    const k = outward(i, n, 0.4);
    const out = dir(i * GOLDEN + random() * 0.5, 0);
    const top = high * (1 - (0.12 + 0.4 * spreading) * k * k) * (0.88 + random() * 0.12);
    const foot = out.clone().multiplyScalar(radius * 0.22 * k);
    const end = out.clone().multiplyScalar(radius * reach * k).setY(top);
    const simple = n > MANY || !d.bare;
    const bends = simple ? [0.5] : [0.36, 0.7];
    const points = [foot, ...bends.map((t) => {
      const bow = Math.sin(Math.PI * t);
      const aside = dir(random() * TURN, 0).multiplyScalar(radius * (simple ? 0.04 : 0.11) * (0.5 + random()));
      return foot.clone().lerp(end, t).addScaledVector(out, radius * k * 0.1 * (1 - 2 * spreading) * bow).add(v(0, spreading * 0.08 * high * k * bow, 0)).add(aside);
    }), end];
    mesh.tube(points, points.map((_, j) => width * (1 - (0.65 * j) / (points.length - 1))), 3, () => colour);
    const parts = points.length - 1;
    const on = (t: number) => { const j = Math.min(parts - 1, Math.floor(t * parts)); return points[j]!.clone().lerp(points[j + 1]!, t * parts - j); };
    return { end, way: end.clone().sub(points[parts - 1]!).normalize(), on };
  });
  mesh.foliage = 1;
  return all;
}

/** Side twigs, and in April a first leaf on each. */
function sideTwigs(d: Drawn, all: Rod[], each: number, length: number, colour: Colour) {
  const { mesh, random } = d;
  mesh.foliage = 0;
  for (const s of all) for (let j = 0; j < each; j++) {
    const way = s.way.clone().addScaledVector(dir(random() * TURN, 0.2), 0.75).normalize();
    const { end } = mesh.blade(s.on(0.42 + (0.55 * (j + 0.3)) / each), way, length * (0.7 + random() * 0.5), 0.003 + d.height * 0.004, 0.15, d.sprouting ? 1 : 2, colour);
    if (d.sprouting) mesh.sheet(end, dir(random() * TURN, 0.6), { length: length * 0.35, width: length * 0.2, picture: "toothed", low: bright(d.leaf, 1.2) });
  }
  mesh.foliage = 1;
}

/** A place on the outside of a shrub that nobody clips: uneven, and narrower at the foot. */
function onCrown(d: Drawn, i: number, n: number, part: number, low: number) {
  const p = onDome(d, i, n, d.radius * part, d.height * part, low);
  const y = p.at.y / d.height;
  const k = (0.84 + 0.16 * Math.min(1, y / 0.4)) * (0.95 + 0.1 * Math.sin(p.turn * 3 + d.seed + y * 5));
  p.at.multiply(v(k, 1, k));
  return p;
}

function sprigs(d: Drawn, n: number, size: number, picture: Picture, low: number) {
  const { mesh, random } = d;
  for (let i = 0; i < n; i++) {
    const p = onCrown(d, i, n, 1, low);
    if (i % 4 === 0) p.at.multiply(v(0.65, 0.8, 0.65));
    mesh.card(p.at.addScaledVector(p.out, -0.2 * size), steep(p.out).applyAxisAngle(UP, (random() - 0.5) * 1.3), UP, size, size, picture, bright(d.leaf, 0.95 + random() * 0.45), { bend: 0.15 });
  }
}

function cone(d: Drawn, foot: V, way: V, length: number, width: number, colour: Colour) {
  const { mesh } = d;
  mesh.foliage = 0;
  mesh.ball = foot.clone().addScaledVector(way, -length * 0.5);
  const side = way.clone().cross(Math.abs(way.y) > 0.98 ? v(1, 0, 0) : UP).normalize();
  for (let a = 0; a < 3; a++) mesh.card(foot, side.clone().applyAxisAngle(way, (a * Math.PI) / 3), way, width, length, "panicle", bright(colour, 0.92 + a * 0.08));
  const flat = side.clone().multiplyScalar(-width * 0.42);
  mesh.card(foot.clone().addScaledVector(way, length * 0.24).add(flat), way, side, width * 0.84, width * 0.84, "umbel", colour);
  mesh.ball = null;
  mesh.foliage = 1;
}

/** A head of many small flowers, from a flat plate to half a ball. */
function plate(d: Drawn, at: V, out: V, size: number, domed: number, colour: Colour) {
  const { mesh } = d;
  const x = upAlong(out);
  const z = out.clone().cross(x);
  const r = (size / 2) * 1.4;
  const turn = d.random() * TURN;
  const rise = r * (0.12 + 0.75 * domed);
  const on = (k: number, i: number, up: number) => {
    const a = turn + ((i + (k < 1 ? 0.5 : 0)) / 4) * TURN;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return { p: at.clone().addScaledVector(x, c * r * k).addScaledVector(z, s * r * k).addScaledVector(out, up * rise), u: 0.5 + 0.49 * k * c, w: 0.5 + 0.49 * k * s };
  };
  const dark = bright(colour, 0.78);
  mesh.foliage = 0;
  mesh.ball = at.clone().addScaledVector(out, -r * (1.6 - domed));
  for (let i = 0; i < 4; i++) {
    const [top, a, b, c, e] = [on(0, 0, 1), on(0.6, i, 0.85), on(0.6, i + 1, 0.85), on(1, i + 1, 0.15), on(1, i, 0.15)];
    mesh.pictured([top, a, b], "umbel", [colour, colour, colour]);
    mesh.pictured([a, c, b], "umbel", [colour, dark, colour]);
    mesh.pictured([a, e, c], "umbel", [colour, dark, dark]);
  }
  mesh.ball = null;
  mesh.foliage = 1;
}

/** Seven open bells in a round bunch. */
function truss(d: Drawn, at: V, out: V, size: number, colour: Colour) {
  const { mesh, random } = d;
  const x = upAlong(out);
  const z = out.clone().cross(x);
  const turn = random() * TURN;
  mesh.foliage = 0;
  mesh.ball = at.clone().addScaledVector(out, -size * 0.35);
  for (let i = 0; i < 7; i++) {
    const a = turn + i * 1.047;
    const way = i ? x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)).addScaledVector(out, 0.75).normalize() : out;
    const up = upAlong(way);
    const width = size * (0.5 + random() * 0.08);
    mesh.card(at.clone().addScaledVector(way, size * 0.36).addScaledVector(up, -width / 2), way, up, width, width, "five", bright(colour, 0.8 + random() * 0.4));
  }
  mesh.ball = null;
  mesh.foliage = 1;
}

export const SHRUBS: Pick<Builders, "cone-heads" | "flat-heads" | "garlands" | "leathery-bush" | "shoots"> = {
  "cone-heads"(d, { heads, headLength, headWidth, pairs, dryHeads, leaves, leafSize, leaf, legs, bark }) {
    const { random, radius, height } = d;
    const wood = tone(bark);
    const n = some(d, heads);
    const dry = d.bare && dryHeads && !d.sprouting;
    const colour = d.bloom ?? (d.autumn && dryHeads ? mix(d.flower, tone("#d07a78"), 0.6) : dry ? tone("#b1936c") : null);
    if (d.bare) {
      const all = rods(d, some(d, 16), height * 0.92, 0.006 + height * 0.004, wood, 0.35);
      sideTwigs(d, all, 5, height * 0.17, wood);
      if (colour) for (const s of all.slice(0, heads)) cone(d, s.end, s.way.clone().add(v(0, 0.6, 0)).normalize(), headLength * 0.8, headWidth * 0.75, bright(colour, 0.85 + random() * 0.25));
      return;
    }
    if (legs) rods(d, 6, height * Math.max(0.5, legs + 0.2), 0.008 + height * 0.004, wood, 0.2, 0.5);
    filling(d, 3, radius * 0.22, height * (0.4 + legs * 0.4), radius * 0.36);
    sprigs(d, some(d, leaves), leafSize, LEAF[leaf], legs);
    if (!colour) return;
    const places = pairs ? Math.ceil(n / 2) : n;
    for (let i = 0; i < n; i++) {
      const p = onCrown(d, pairs ? i >> 1 : i, places, 0.88, 0.25 + legs);
      if (pairs) p.at.add(dir(i * Math.PI + (i >> 1), 0).multiplyScalar(headWidth * 0.45));
      const way = p.out.clone().multiplyScalar(0.5).add(v(0, 0.85, 0)).add(pairs ? dir(i * Math.PI + (i >> 1), 0).multiplyScalar(0.28) : v()).normalize();
      cone(d, p.at, way, headLength * (0.85 + random() * 0.3), headWidth * (0.9 + random() * 0.2), bright(colour, 1.2 + random() * 0.2));
    }
  },

  "flat-heads"(d, { stems, stemColour, spreading, heads, headSize, domed, leaves, leafSize, leaf }) {
    const { random, radius, height } = d;
    const wood = tone(stemColour);
    const thick = 0.002 + height * 0.005;
    if (d.bare) return sideTwigs(d, rods(d, some(d, stems), height * 0.96, thick, wood, spreading), 2, height * 0.16, wood);
    rods(d, Math.min(6, some(d, stems)), height * 0.7, thick, wood, spreading, 0.5);
    filling(d, 1, 0, height * 0.36, radius * 0.42);
    sprigs(d, some(d, leaves), leafSize, LEAF[leaf], 0.04);
    if (!d.bloom) return;
    const n = some(d, heads);
    for (let i = 0; i < n; i++) {
      const p = onCrown(d, i + 0.3, n, 0.98, 0.5 - 0.3 * domed);
      plate(d, p.at, p.out.clone().add(v(0, 0.6, 0)).normalize(), headSize * (0.85 + random() * 0.3), domed, bright(d.bloom, 1.15 + random() * 0.2));
    }
  },

  garlands(d, { branches, arch, bark, sprayWidth, flowersEverywhere, berries }) {
    const { mesh, random, radius, height } = d;
    const wood = tone(bark);
    const n = some(d, branches);
    const sprays: V[][] = [];
    const spray = (i: number, picture: Picture, colour: Colour, aside = 0, of = n) => {
      const k = outward(i, of);
      const turn = i * GOLDEN + aside;
      const way = dir(turn, 1.5 - k * (0.3 + 0.55 * arch));
      const droop = arch * (0.4 + 1.5 * k);
      const whole = height * 0.85 * (1 - k) + Math.hypot(radius, height * 0.7) * k;
      // Every third spray starts at the ground and the others higher, so that the bush is full from top to bottom.
      const from = whole * (i % 3) * 0.2;
      const bent = way.clone().applyAxisAngle(way.clone().cross(UP).normalize(), (-droop * from) / whole / 2);
      const length = (whole - from) * (0.92 + random() * 0.16);
      const middle = mesh.sheet(dir(turn, 0).multiplyScalar(radius * 0.12 * k).addScaledVector(bent, from), bent, { length, width: sprayWidth * (0.85 + random() * 0.3), picture, low: bright(colour, 0.75), high: bright(colour, 1.2), droop, segments: 3, roll: (random() - 0.5) * 1.2 });
      sprays.push(middle);
    };
    if (d.bare) {
      mesh.foliage = 0;
      rods(d, some(d, 14), height * 0.75, 0.004 + height * 0.002, wood, arch);
      mesh.foliage = 0;
      for (let i = 0; i < n; i++) d.sprouting && i % 2 ? spray(i, "leafy-spray", bright(d.leaf, 1.1)) : spray(i, "bare-spray", bright(wood, 1.2));
    } else for (let i = 0; i < n; i++) spray(i, "leafy-spray", bright(d.leaf, 0.95 + random() * 0.35));
    mesh.foliage = 0;
    if (d.bloom && flowersEverywhere) {
      mesh.ball = v(0, -height * 0.6, 0);
      const all = Math.round(n * 1.7);
      for (let i = 0; i < all; i++) spray(i, "blossom-spray", bright(d.bloom, 1.3), 0.25, all);
      mesh.ball = null;
    }
    const ripe = berries && (d.autumn || (d.bare && !d.sprouting));
    const hanging = ripe || (d.bloom && !flowersEverywhere) ? some(d, 60) : 0;
    for (let i = 0; i < hanging; i++) {
      const branch = sprays[(i * 7) % n]!;
      const at = branch[2]!.clone().lerp(branch[i % 3 ? 1 : 3]!, random() * (i % 3 ? 0.8 : 0.3));
      const out = at.clone().setY(at.y * 0.4).normalize();
      mesh.card(at.addScaledVector(out, 0.02).add(v(0, -0.065, 0)), out, UP, 0.07, 0.07, "berries", d.bloom ? bright(d.bloom, 1.2) : BERRY);
    }
    mesh.foliage = 1;
  },

  "leathery-bush"(d, { leaves, leafSize, whorled, heads, headSize, candles }) {
    const { mesh, random, radius, height } = d;
    filling(d, 2, radius * 0.18, height * 0.38, radius * 0.36);
    const n = some(d, leaves);
    const whorls = whorled ? Math.round(n * 0.45) : 0;
    sprigs(d, n - whorls, leafSize, "leathery-sprig", 0.03);
    for (let i = 0; i < whorls; i++) {
      const p = onCrown(d, i, whorls, 1, 0.08);
      const out = p.out.clone().add(v((random() - 0.5) * 0.7, 0.35, (random() - 0.5) * 0.7)).normalize();
      const up = upAlong(out).applyAxisAngle(out, random() * TURN);
      mesh.card(p.at.addScaledVector(up, -leafSize / 2), out, up, leafSize, leafSize, "whorl", bright(d.leaf, 0.95 + random() * 0.5), { fold: -0.16 });
    }
    const open = d.bloom ? some(d, heads) : 0;
    for (let i = 0; i < open; i++) {
      const p = onCrown(d, i + 0.4, open, candles ? 0.86 : 0.96, 0.2);
      const colour = bright(d.bloom!, 1.1 + random() * 0.25);
      if (candles) cone(d, p.at, p.out.clone().add(v(0, 1.4, 0)).normalize(), headSize * 3, headSize, colour);
      else truss(d, p.at, p.out, headSize * (0.9 + random() * 0.2), colour);
    }
  },

  shoots(d, { shoots, shootWidth, flowering }) {
    const { mesh, random, radius, height } = d;
    const n = some(d, shoots);
    for (let i = 0; i < n; i++) {
      const k = outward(i, n);
      const out = dir(i * GOLDEN + random() * 0.4, 0);
      const way = out.clone().multiplyScalar(0.4 * k + (random() - 0.5) * 0.25).add(v(0, 1, 0)).normalize();
      const long = height * (0.7 + random() * 0.25) * (1 - 0.42 * k * k);
      const foot = out.clone().multiplyScalar(radius * 0.8 * k);
      const face = dir(random() * TURN, 0);
      const t = 0.85 + random() * 0.45;
      mesh.card(foot, face, way, shootWidth, long, "shoots", bright(d.leaf, t));
      if (!d.bloom) continue;
      mesh.foliage = 0.4;
      const tall = long * flowering;
      mesh.card(foot.clone().addScaledVector(way, long * 1.06 - tall), face.clone().applyAxisAngle(UP, 0.7), way, shootWidth, tall, "shoots", mix(bright(d.bloom, 0.95 + random() * 0.3), WHITE, 0.08));
      mesh.foliage = 1;
    }
  },
};
