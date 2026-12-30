import { bright, type Colour, dir, GOLDEN, type Mesh, mix, type Random, tone, TURN, UP, v, type V } from "./mesh";

/** What a Shape knows about the plant that it draws. Sizes are those of the grown plant, in metres. */
export interface Drawn {
  mesh: Mesh;
  random: Random;
  seed: number;
  radius: number;
  height: number;
  leaf: Colour;
  summerLeaf: Colour;
  bloom: Colour | null;
  /** Also when nothing blooms now. */
  flower: Colour;
  autumn: boolean;
  /** October and later: what still blooms goes brown. */
  late: boolean;
  bare: boolean;
  winter: boolean;
  /** Stands alone as a tree. A species of trees may also grow in a hedge. */
  tree: boolean;
  /** Dead leaves of a grass that stand through the winter. */
  dry: boolean;
  /** Bare wood with its first small leaves. */
  sprouting: boolean;
  /** Part of the branches and leaves that has already grown. */
  full: number;
}

export const some = (d: Drawn, n: number) => (n ? Math.max(1, Math.round(n * d.full)) : 0);
/** Even places over a round area: 0 in the middle, 1 at the edge. */
export const outward = (i: number, n: number, from = 0.5) => Math.sqrt((i + from) / n);

const BEND = 0.3;
export interface Stem { end: V; middle: V; way: V; out: V }
export function stems(d: Drawn, n: number, reach: number, high: number, width: number, colour: Colour, arch: number): Stem[] {
  d.mesh.foliage = 0.5;
  const all = Array.from({ length: n }, (_, i) => {
    const k = outward(i, n, 0.4);
    const turn = i * GOLDEN + d.random() * 0.5;
    const end = v(Math.cos(turn) * reach * k, high * Math.sqrt(1 - 0.72 * k * k) * (0.9 + d.random() * 0.1), Math.sin(turn) * reach * k);
    const foot = v(end.x * 0.18, 0, end.z * 0.18);
    const middle = foot.clone().lerp(end, 0.5).add(v((d.random() - 0.5) * reach * BEND, arch * high, (d.random() - 0.5) * reach * BEND));
    d.mesh.tube([foot, middle, end], [width, width * 0.8, width * 0.45], 3, () => colour);
    return { end, middle, way: end.clone().sub(middle).normalize(), out: end.clone().setY(end.y * 0.6).normalize() };
  });
  d.mesh.foliage = 1;
  return all;
}

export function twigs(d: Drawn, all: Stem[], length: number, colour: Colour, leaf: number) {
  const { mesh, random } = d;
  mesh.foliage = 0.5;
  for (const s of all) for (let j = 0; j < 5; j++) {
    const way = dir(random() * TURN, 0.75);
    const from = s.middle.clone().lerp(s.end, 0.1 + j * 0.2);
    const { end } = mesh.blade(from, way, length * (0.7 + random() * 0.5), 0.008, 0.4, 2, colour);
    if (!d.sprouting) continue;
    for (const [at, turn] of [[end, 0], [from.clone().lerp(end, 0.55), 2]] as const) mesh.sheet(at, dir(j * GOLDEN + turn, 0.7), { length: leaf, width: leaf * 0.6, picture: "toothed", low: bright(d.leaf, 1.2), droop: 0.3 });
  }
  mesh.foliage = 1;
}

/** Dark lumps in the middle of a shrub, so that one does not see through it. They are smaller while its leaves are few. */
export function filling(d: Drawn, n: number, reach: number, high: number, grown: number) {
  const size = grown * (0.4 + 0.6 * d.full);
  for (let i = 0; i < n; i++) {
    const a = (i * TURN) / Math.max(1, n - 1) + d.seed;
    const k = i ? reach : 0;
    d.mesh.lump(v(Math.cos(a) * k, high * (i ? 0.75 + d.random() * 0.3 : 1.15), Math.sin(a) * k), size * (0.9 + d.random() * 0.25) * (i ? 1 : 1.2), 0.15, bright(d.leaf, 0.25), bright(d.leaf, 0.45), d.seed + i);
  }
}

/** A place on the outer part of a dome with a broad top, with the direction out of it. */
export function onDome(d: Drawn, i: number, n: number, reach: number, high: number, low = 0.05) {
  const y = 1 - (1 - low) * ((i + 0.5) / n) ** 1.3;
  const turn = i * GOLDEN + d.random() * 0.4;
  const w = Math.cbrt(1 - y ** 3);
  const k = 0.82 + d.random() * 0.2;
  return { at: v(Math.cos(turn) * w * reach * k, y * high * k, Math.sin(turn) * w * reach * k), out: v(Math.cos(turn) * w, y + 0.12, Math.sin(turn) * w).normalize(), turn };
}

/** A place on a low mound: every part of the ground under it gets as many leaves as the others. */
export function onMound(d: Drawn, i: number, n: number, reach: number, high: number) {
  const k = outward(i, n);
  const turn = i * GOLDEN + d.random() * 0.4;
  const out = dir(turn, 1.5 - k * 1.1);
  return { at: dir(turn, 0).multiplyScalar(reach * k).setY(high * Math.sqrt(1 - 0.96 * k * k) * (0.8 + d.random() * 0.2)), out, turn, k };
}

/** The colour of one leaf. In autumn some leaves of a low plant are still green. */
export const turning = (d: Drawn, i: number) => (d.leaf.equals(d.summerLeaf) || i % 3 ? d.leaf : mix(d.leaf, d.summerLeaf, 0.7));

/** A leaf at the top of a dome stands up a little, or from the side it is only a line. */
export const steep = (out: V) => out.clone().setY(out.y * 0.5).normalize();

export const upAlong = (out: V) => out.clone().cross(Math.abs(out.y) > 0.98 ? v(1, 0, 0) : UP).cross(out).normalize();

export interface Hung { at: V; out: V }
interface Wood { bark: Colour; twig: Colour; thick: number; branches: number; firstBranch: number; rise: number; crown: (t: number) => number }
/** A trunk with branches that go up and then over. Returns the places for leaves. */
export function treeFrame(d: Drawn, { bark, twig, thick, branches, firstBranch, rise, crown }: Wood) {
  const { mesh, random, radius, height } = d;
  mesh.foliage = 0;
  const lean = (random() - 0.5) * 0.03 * height;
  const axis = (t: number) => v(lean * Math.sin(t * 3), t * height * 0.95, 0.017 * height * Math.sin(t * 4 + d.seed));
  const width = (t: number) => thick * ((1 - t) ** 0.9 + 0.07 + (t < 0.03 ? 0.33 : 0));
  const rings = Array.from({ length: 11 }, (_, i) => (i === 1 ? 0.03 : i / 10));
  mesh.tube(rings.map(axis), rings.map(width), 7, (i) => (i < 9 ? bark : mix(bark, twig, 0.7)));
  const ends: Hung[] = [];
  const n = some(d, branches);
  for (let i = 0; i < n; i++) {
    const t = firstBranch + (0.93 - firstBranch) * (i / n) + random() * 0.03;
    const turn = i * GOLDEN + random() * 0.6;
    const reach = radius * crown((t - firstBranch) / (0.96 - firstBranch)) * (0.68 + random() * 0.22);
    const out = dir(turn, 0);
    const points = [0, 0.35, 0.7, 1].map((k) => axis(t).addScaledVector(out, reach * k).add(v(0, reach * rise * (1.9 * k - 0.9 * k ** 3), 0)));
    mesh.tube(points, [0.22, 0.16, 0.1, 0.04].map((w) => w * thick * (1.25 - t * 0.6)), 3, (k) => (k === 0 ? mix(bark, twig, 0.5) : twig));
    for (const [k, from, to] of [[1, 0, 1], [0.35, 1, 2], [0.7, 1, 2], [1, 1, 2], [0.35, 2, 3], [0.7, 2, 3], [1, 2, 3]] as const) ends.push({ at: points[from]!.clone().lerp(points[to]!, k), out });
  }
  for (let i = 0; i < 6; i++) ends.push({ at: axis(0.88 + i * 0.022), out: dir(i * GOLDEN, 0) });
  mesh.foliage = 1;
  return { ends, axis, width };
}

/** Each part of the crown gets as many leaves as the others, whatever their number. */
export const spread = (ends: Hung[], i: number, n: number) => ends[Math.floor(((i + 0.5) / n) * ends.length)]!;
export const TWIG = tone("#5a3f38");
