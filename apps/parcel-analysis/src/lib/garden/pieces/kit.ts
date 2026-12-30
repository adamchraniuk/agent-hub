import * as THREE from "three";
import type { Species } from "../catalogue";
import { buildLook } from "../looks/look";
import type { Paint } from "./paints";
import { PLANTINGS, type Planting, type PlantingKind } from "./plantings";
import { type Surface, surfaceKind } from "./surfaces";

/** x to the right, y up, z to the front, in metres. */
export type At = readonly [x: number, y: number, z: number];
type V = THREE.Vector3;
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const vec = (a: At) => v(a[0], a[1], a[2]);
const TURN = Math.PI * 2;
const UP = v(0, 1, 0);

interface Bucket { at: number[]; normal: number[]; uv: number[]; colour: number[] }
interface Corner { p: V; n?: V; u: number; w: number }
interface Brush { surface: Surface; colour: THREE.Color; size: [number, number]; off: [number, number]; whole: boolean; laid: boolean }

export interface BoxOptions {
  /** Turn around x, y and z in radians, around the middle of the underside. */
  turn?: At;
  /** The way of the wood grain. Without it the longest side. */
  grain?: "x" | "y" | "z";
}
export interface PoleOptions { sides?: number; /** Of the two ends, such as the sawn end of a log. */ ends?: Paint; open?: boolean }
export interface TubeOptions { sides?: number; closed?: boolean; /** Rounds the corners: how many pieces between two points. */ curve?: number }
export interface LatheOptions { sides?: number; /** Radius along x and z, for an oval. */ stretch?: [number, number]; turn?: number; /** Keeps every edge of the profile sharp. */ sharp?: boolean; /** Flat sides, as of an eight-sided drum. */ facets?: boolean; /** The grain goes up and not around, as in the staves of a barrel. */ upright?: boolean }
export interface SheetOptions { /** Pieces along u and v. */ parts?: [number, number]; /** Every second strip along u gets this paint. */ stripe?: Paint; thickness?: number; /** Metres of the sheet along u and v, when the picture must not be stretched. */ size?: [number, number] }
export interface RoofOptions {
  /** Middle of the roof at the height of its eaves. */
  at: At;
  /** Outline with the overhang. */
  size: [w: number, d: number];
  rise: number;
  paint: Paint;
  thickness?: number;
  /** Fills the triangles of a gable roof. */
  gable?: Paint;
  /** The way of the ridge. Without it along the longer side. A `mono` roof is higher at the back (z) or on the left (x). */
  ridge?: "x" | "z";
  /** Boards along the edges of the roof. */
  trim?: Paint;
}

/** Draws a Piece. Everything is in metres, with the ground at 0 and the front towards +z. What would reach below the ground is cut to it. */
export class Kit {
  private readonly buckets = new Map<Surface, Bucket>();
  private frame = new THREE.Matrix4();
  private mirrored = false;
  private s: number;

  constructor(seed: string) {
    this.s = [...seed].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 2147483647, 7) || 1;
  }

  /** From 0 to 1. The same Piece always gets the same numbers. */
  random = (from = 0, to = 1) => from + (to - from) * (((this.s = (this.s * 16807) % 2147483647) - 1) / 2147483646);

  get triangles() { let n = 0; for (const b of this.buckets.values()) n += b.at.length / 9; return n; }

  /** Draws in a frame of its own: moved to `at`, turned around the vertical (or by three angles), and stretched. A stretch of -1 mirrors. */
  within(at: At, turn: number | At, draw: () => void, stretch: number | At = 1) {
    const [before, side] = [this.frame, this.mirrored];
    const angles = typeof turn === "number" ? new THREE.Euler(0, turn, 0) : new THREE.Euler(...turn);
    const by = typeof stretch === "number" ? v(stretch, stretch, stretch) : vec(stretch);
    this.frame = before.clone().multiply(new THREE.Matrix4().compose(vec(at), new THREE.Quaternion().setFromEuler(angles), by));
    this.mirrored = this.frame.determinant() < 0;
    draw();
    [this.frame, this.mirrored] = [before, side];
  }

  /** `count` places on a circle or an oval, the first at the front. `turn` makes z point outwards. */
  around(count: number, radius: number | [number, number], draw: (at: At, turn: number, i: number) => void, from = 0) {
    const [rx, rz] = typeof radius === "number" ? [radius, radius] : radius;
    for (let i = 0; i < count; i++) {
      const a = from + (i / count) * TURN;
      draw([Math.sin(a) * rx, 0, Math.cos(a) * rz], a, i);
    }
  }

  private brush({ surface, colour }: Paint): Brush {
    const kind = surfaceKind(surface);
    const k = 1 + (this.random() - 0.5) * (kind.varies ?? 0);
    return { surface, colour: new THREE.Color(colour).multiplyScalar(k), size: kind.size, off: [this.random(), this.random()], whole: !!kind.whole, laid: !!kind.laid };
  }

  private tri(b: Brush, corners: [Corner, Corner, Corner]) {
    let bucket = this.buckets.get(b.surface);
    if (!bucket) this.buckets.set(b.surface, (bucket = { at: [], normal: [], uv: [], colour: [] }));
    const placed = corners.map((c) => { const p = c.p.clone().applyMatrix4(this.frame); p.y = Math.max(0, p.y); return p; });
    const flat = placed[1]!.clone().sub(placed[0]!).cross(placed[2]!.clone().sub(placed[0]!));
    if (flat.lengthSq() < 1e-14) return;
    flat.normalize();
    if (this.mirrored) flat.negate();
    const turned = new THREE.Matrix3().getNormalMatrix(this.frame);
    for (const i of this.mirrored ? [0, 2, 1] : [0, 1, 2]) {
      const [c, p] = [corners[i]!, placed[i]!];
      const n = c.n ? c.n.clone().applyMatrix3(turned).normalize() : flat;
      bucket.at.push(p.x, p.y, p.z);
      bucket.normal.push(n.x, n.y, n.z);
      bucket.uv.push(...(b.whole ? [c.u, c.w] : [c.u / b.size[0] + b.off[0], c.w / b.size[1] + b.off[1]]));
      bucket.colour.push(b.colour.r, b.colour.g, b.colour.b);
    }
  }
  private quad(b: Brush, a: Corner, c: Corner, d: Corner, e: Corner) { this.tri(b, [a, c, d]); this.tri(b, [a, d, e]); }

  /** A box in its own frame: middle `m`, half sides along three axes, grain along the axis `grain`. */
  private block(b: Brush, m: V, half: [V, V, V], grain: 0 | 1 | 2, skip: number[] = []) {
    const long = half.map((h) => h.length());
    for (let axis = 0; axis < 3; axis++) for (const side of [1, -1]) {
      if (skip.includes(axis * 2 + (side > 0 ? 0 : 1))) continue;
      const others = [0, 1, 2].filter((i) => i !== axis) as [number, number];
      const u = b.laid ? (Math.abs(half[others[0]]!.y) / long[others[0]]! <= Math.abs(half[others[1]]!.y) / long[others[1]]! ? others[0] : others[1]) : others.includes(grain) ? grain : long[others[0]]! >= long[others[1]]! ? others[0] : others[1];
      const w = others.find((i) => i !== u)!;
      const n = half[axis]!.clone().multiplyScalar(side).normalize();
      const flip = half[u]!.clone().cross(half[w]!).dot(n) < 0;
      const drop = axis * 0.37 + side * 0.11;
      const corner = (s: number, t: number): Corner => ({ p: m.clone().addScaledVector(half[axis]!, side).addScaledVector(half[u]!, s).addScaledVector(half[w]!, t), n, u: b.whole ? (s + 1) / 2 : s * long[u]!, w: b.whole ? (t + 1) / 2 : t * long[w]! + drop });
      const all = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)] as const;
      if (flip) this.quad(b, all[0], all[3], all[2], all[1]); else this.quad(b, ...all);
    }
  }

  /** A box that stands on `at`, the middle of its underside. `size` is along x, y, z. 12 triangles. */
  box(at: At, [x, y, z]: At, paint: Paint, { turn, grain }: BoxOptions = {}) {
    const draw = () => {
      const longest = x >= y && x >= z ? 0 : y >= z ? 1 : 2;
      this.block(this.brush(paint), v(0, y / 2, 0), [v(x / 2), v(0, y / 2), v(0, 0, z / 2)], grain ? (["x", "y", "z"].indexOf(grain) as 0 | 1 | 2) : longest);
    };
    this.within(at, turn ?? 0, draw);
  }

  /** A post, rail or board between the middles of its two ends. `across` lies flat (along x for an upright one), `high` is the other side. 12 triangles. */
  beam(from: At, to: At, [across, high]: [across: number, high: number], paint: Paint, roll = 0) {
    const [a, z] = [vec(from), vec(to)];
    const way = z.clone().sub(a);
    const half = way.clone().multiplyScalar(0.5);
    if (half.lengthSq() < 1e-10) return;
    way.normalize();
    const side = Math.abs(way.y) > 0.999 ? v(1) : UP.clone().cross(way).normalize();
    side.applyAxisAngle(way, roll);
    const top = way.clone().cross(side).normalize();
    this.block(this.brush(paint), a.add(z).multiplyScalar(0.5), [half, side.multiplyScalar(across / 2), top.multiplyScalar(high / 2)], 0);
  }

  /** The same beam again and again: `count` times, each moved by `step`. For slats, rungs, pickets and decks. */
  slats(from: At, to: At, step: At, count: number, size: [across: number, high: number], paint: Paint, roll = 0) {
    const by = (p: At, i: number): At => [p[0] + step[0] * i, p[1] + step[1] * i, p[2] + step[2] * i];
    for (let i = 0; i < count; i++) this.beam(by(from, i), by(to, i), size, paint, roll);
  }

  /** A deck, table top or seat of boards. `at` is the middle of its underside. The gap is made to fit. */
  deck(at: At, [w, d]: [number, number], { board = 0.12, gap = 0.006, thick = 0.028, along = "x" }: { board?: number; gap?: number; thick?: number; along?: "x" | "z" }, paint: Paint) {
    const [long, wide] = along === "x" ? [w, d] : [d, w];
    const count = Math.max(1, Math.round((wide + gap) / (board + gap)));
    const each = (wide - gap * (count - 1)) / count;
    for (let i = 0; i < count; i++) {
      const s = -wide / 2 + each / 2 + i * (each + gap);
      const at2: At = along === "x" ? [at[0], at[1], at[2] + s] : [at[0] + s, at[1], at[2]];
      this.box(at2, along === "x" ? [long, thick, each] : [each, thick, long], paint);
    }
  }

  /** An upright wall of boards between two points on its foot. `lie`: the boards lie, otherwise they stand. */
  wall(from: At, to: At, height: number, { board = 0.14, gap = 0.004, thick = 0.02, lie = false }: { board?: number; gap?: number; thick?: number; lie?: boolean }, paint: Paint) {
    const [a, b] = [vec(from), vec(to)];
    const long = a.distanceTo(b);
    const wide = lie ? height : long;
    const count = Math.max(1, Math.round((wide + gap) / (board + gap)));
    const each = (wide - gap * (count - 1)) / count;
    const way = b.clone().sub(a).normalize();
    for (let i = 0; i < count; i++) {
      const s = each / 2 + i * (each + gap);
      if (lie) this.beam([a.x, a.y + s, a.z], [b.x, b.y + s, b.z], [thick, each], paint);
      else {
        const p = a.clone().addScaledVector(way, s);
        this.within([p.x, p.y, p.z], Math.atan2(-way.z, way.x), () => this.box([0, 0, 0], [each, height, thick], paint, { grain: "y" }));
      }
    }
  }

  /** A round pole between two points. Two radii make it narrower at the end. `sides` × 4 triangles. */
  pole(from: At, to: At, radius: number | [number, number], paint: Paint, { sides = 8, ends, open = false }: PoleOptions = {}) {
    const [a, z] = [vec(from), vec(to)];
    const way = z.clone().sub(a);
    const long = way.length();
    if (long < 1e-5) return;
    way.divideScalar(long);
    const x = Math.abs(way.y) > 0.999 ? v(1) : UP.clone().cross(way).normalize();
    const y = way.clone().cross(x);
    const [r0, r1] = typeof radius === "number" ? [radius, radius] : radius;
    const b = this.brush(paint);
    const out = (i: number) => { const t = (i / sides) * TURN; return x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y, Math.sin(t)); };
    const across = (i: number) => (i / sides) * this.whole(b, TURN * Math.max(r0, r1), b.laid ? 0 : 1);
    for (let i = 0; i < sides; i++) {
      const [n, m] = [out(i), out(i + 1)];
      const side = (p: V, r: number, o: V, along: number, k: number): Corner => ({ p: p.clone().addScaledVector(o, r), n: o, ...(b.laid ? { u: across(k), w: along } : { u: along, w: across(k) }) });
      this.quad(b, side(a, r0, n, 0, i), side(a, r0, m, 0, i + 1), side(z, r1, m, long, i + 1), side(z, r1, n, long, i));
    }
    if (open) return;
    const cap = ends ? this.brush(ends) : b;
    for (const [middle, r, side] of [[a, r0, -1], [z, r1, 1]] as const) if (r > 0.002) for (let i = 0; i < sides; i++) {
      const corner = (k: number): Corner => { const o = out(k); return { p: middle.clone().addScaledVector(o, r), u: cap.whole ? 0.5 + Math.cos((k / sides) * TURN) * 0.48 : o.dot(x) * r, w: cap.whole ? 0.5 + Math.sin((k / sides) * TURN) * 0.48 : o.dot(y) * r }; };
      const centre: Corner = { p: middle.clone(), u: cap.whole ? 0.5 : 0, w: cap.whole ? 0.5 : 0 };
      if (side > 0) this.tri(cap, [centre, corner(i), corner(i + 1)]); else this.tri(cap, [centre, corner(i + 1), corner(i)]);
    }
  }

  /** The length rounded to whole pictures, so that a ring closes without a seam. */
  private whole(b: Brush, length: number, axis: 0 | 1) { return b.whole ? length : Math.max(1, Math.round(length / b.size[axis])) * b.size[axis]; }

  /** A bent pipe or branch through the points. (points - 1) × `sides` × 2 triangles, times `curve`. */
  tube(points: At[], radius: number, paint: Paint, { sides = 6, closed = false, curve = 1 }: TubeOptions = {}) {
    let path = points.map(vec);
    if (curve > 1) path = new THREE.CatmullRomCurve3(path, closed, "centripetal").getPoints((closed ? points.length : points.length - 1) * curve);
    else if (closed) path.push(path[0]!.clone());
    const b = this.brush(paint);
    const last = path.length - 1;
    const ways = path.map((p, i) => (closed && (i === 0 || i === last) ? path[1]!.clone().sub(path[last - 1]!) : (path[i + 1] ?? p).clone().sub(path[i - 1] ?? p)).normalize());
    let x = (Math.abs(ways[0]!.y) > 0.9 ? v(1) : UP).clone().cross(ways[0]!).normalize();
    let gone = 0;
    const round = this.whole(b, TURN * radius, 1);
    const rings = path.map((p, i) => {
      const way = ways[i]!;
      x = x.clone().addScaledVector(way, -x.dot(way)).normalize();
      const y = way.clone().cross(x);
      if (i) gone += p.distanceTo(path[i - 1]!);
      const wide = i && i < last ? radius / Math.max(0.5, Math.cos(ways[i]!.angleTo(p.clone().sub(path[i - 1]!)))) : radius;
      return Array.from({ length: sides + 1 }, (_, k): Corner => { const t = (k / sides) * TURN; const n = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y, Math.sin(t)); return { p: p.clone().addScaledVector(n, wide), n, u: gone, w: (k / sides) * round }; });
    });
    for (let i = 0; i < last; i++) for (let k = 0; k < sides; k++) this.quad(b, rings[i]![k]!, rings[i]![k + 1]!, rings[i + 1]![k + 1]!, rings[i + 1]![k]!);
    if (!closed) for (const [ring, side] of [[rings[0]!, -1], [rings[last]!, 1]] as const) for (let k = 1; k + 1 < sides; k++) {
      const [p, q, r] = [ring[0]!, ring[k]!, ring[k + 1]!].map(({ p: at, u, w }) => ({ p: at, u, w })) as [Corner, Corner, Corner];
      this.tri(b, side > 0 ? [p, q, r] : [p, r, q]);
    }
  }

  /** A rope that sags by `sag` metres in its middle. */
  rope(from: At, to: At, paint: Paint, { radius = 0.01, sag = 0, sides = 5, parts = 8 }: { radius?: number; sag?: number; sides?: number; parts?: number } = {}) {
    const points = Array.from({ length: sag ? parts + 1 : 2 }, (_, i, all = sag ? parts : 1): At => { const t = i / all; return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - sag * 4 * t * (1 - t), from[2] + (to[2] - from[2]) * t]; });
    this.tube(points, radius, paint, { sides });
  }

  /** A steel chain: two crossed strips with holes, so it costs 4 triangles. */
  chain(from: At, to: At, paint: Paint, width = 0.03) {
    const [a, z] = [vec(from), vec(to)];
    const way = z.clone().sub(a).normalize();
    const x = (Math.abs(way.y) > 0.9 ? v(1) : UP).clone().cross(way).normalize();
    const b = this.brush(paint);
    b.off = [0, 0];
    const long = a.distanceTo(z);
    const high = b.size[1];
    for (const side of [x, way.clone().cross(x)]) {
      const p = (at: V, s: number, u: number): Corner => ({ p: at.clone().addScaledVector(side, (s * width) / 2), n: x, u, w: ((s + 1) / 2) * high });
      this.quad(b, p(a, -1, 0), p(a, 1, 0), p(z, 1, long), p(z, -1, long));
    }
  }

  /**
   * A turned shape around the vertical through `at`: a pot, a barrel, a bowl, a disc. The profile is [radius, height] and goes from the bottom up the outside,
   * then over the rim and down the inside. Up on the left hand is the outside. `sides` × 2 triangles for each step.
   */
  lathe(at: At, profile: [radius: number, height: number][], paint: Paint, { sides = 16, stretch = [1, 1], turn = 0, sharp = false, facets = false, upright = false }: LatheOptions = {}) {
    const b = this.brush(paint);
    const steps = profile.slice(1).map(([r, y], i) => { const [q, w] = profile[i]!; const n = [y - w, q - r] as const; const long = Math.hypot(...n) || 1; return { n: [n[0] / long, n[1] / long] as const, long }; });
    const widest = Math.max(...profile.map(([r]) => r));
    const round = this.whole(b, TURN * widest, upright ? 1 : 0);
    const normalAt = (step: number, end: 0 | 1) => {
      const [own, next] = [steps[step]!, steps[step + (end ? 1 : -1)]];
      if (sharp || !next || own.n[0] * next.n[0] + own.n[1] * next.n[1] < 0.72) return own.n;
      return [own.n[0] + next.n[0], own.n[1] + next.n[1]] as const;
    };
    let gone = 0;
    steps.forEach(({ long }, i) => {
      const [[r0, y0], [r1, y1]] = [profile[i]!, profile[i + 1]!];
      const flat = Math.abs(y1 - y0) < 0.25 * Math.abs(r1 - r0);
      const corner = (k: number, end: 0 | 1): Corner => {
        const t = turn + (k / sides) * TURN;
        const [r, y, n] = [end ? r1 : r0, end ? y1 : y0, normalAt(i, end)];
        const [sx, sz] = [Math.sin(t) * stretch[0], Math.cos(t) * stretch[1]];
        const p = v(at[0] + sx * r, at[1] + y, at[2] + sz * r);
        const out = facets ? undefined : v(Math.sin(t) / stretch[0], 0, Math.cos(t) / stretch[1]).normalize().multiplyScalar(n[0]).add(v(0, n[1])).normalize();
        if (b.whole) return { p, n: out, u: 0.5 + (Math.sin(t) * r) / widest * 0.48, w: 0.5 + (Math.cos(t) * r) / widest * 0.48 };
        const [level, up] = [(k / sides) * round, gone + (end ? long : 0)];
        return { p, n: out, ...(flat ? { u: sx * r, w: sz * r } : upright ? { u: up, w: level } : { u: level, w: up }) };
      };
      for (let k = 0; k < sides; k++) this.quad(b, corner(k, 0), corner(k + 1, 0), corner(k + 1, 1), corner(k, 1));
      gone += long;
    });
  }

  /** A flat round plate that lies on `at`. */
  disc(at: At, radius: number, thick: number, paint: Paint, options: LatheOptions = {}) { this.lathe(at, [[0, 0], [radius, 0], [radius, thick], [0, thick]], paint, { ...options, sharp: true }); }

  /**
   * A flat shape with any outline and a thickness: a roof side, a gable, a side of a bench. Its thickness goes down from the points, and to both sides when it stands upright.
   * The grain lies level. With `grain` it goes that way instead.
   */
  slab(points: At[], thickness: number, paint: Paint, { grain, edge }: { grain?: At; edge?: Paint } = {}) {
    const ring = points.map(vec);
    const n = v();
    ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]!; n.add(v((p.y - q.y) * (p.z + q.z), (p.z - q.z) * (p.x + q.x), (p.x - q.x) * (p.y + q.y))); });
    n.normalize();
    if (n.y < -0.01) { n.negate(); ring.reverse(); }
    const level = Math.abs(n.y) > 0.999 ? v(1) : UP.clone().cross(n).normalize();
    const u = grain ? vec(grain) : level;
    u.addScaledVector(n, -u.dot(n)).normalize();
    const w = n.clone().cross(u);
    const flat = ring.map((p) => new THREE.Vector2(p.dot(u), p.dot(w)));
    const [b, e] = [this.brush(paint), edge ? this.brush(edge) : null];
    const rise = Math.abs(n.y) < 0.01 ? thickness / 2 : 0;
    const corner = (i: number, side: 0 | 1): Corner => ({ p: ring[i]!.clone().addScaledVector(n, rise - side * thickness), u: flat[i]!.x, w: flat[i]!.y });
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(flat, []) as [number, number, number][]) {
      this.tri(b, [corner(i, 0), corner(j, 0), corner(k, 0)]);
      if (thickness) this.tri(b, [corner(i, 1), corner(k, 1), corner(j, 1)]);
    }
    if (thickness) ring.forEach((_, i) => {
      const j = (i + 1) % ring.length;
      const long = ring[i]!.distanceTo(ring[j]!);
      const side = (k: number, s: 0 | 1, along: number): Corner => ({ p: corner(k, s).p, u: along, w: s * thickness });
      this.quad(e ?? b, side(i, 1, 0), side(j, 1, long), side(j, 0, long), side(i, 0, 0));
    });
  }

  /** A roof with a real thickness. Shingles, tiles and sheets lie the right way by themselves. */
  roof(kind: "gable" | "hip" | "mono" | "flat", { at, size: [w, d], rise, paint, thickness = 0.04, gable, ridge = w >= d ? "x" : "z", trim }: RoofOptions) {
    if (ridge === "z") return this.within(at, Math.PI / 2, () => this.roof(kind, { at: [0, 0, 0], size: [d, w], rise, paint, thickness, gable, ridge: "x", trim }));
    this.within(at, 0, () => {
      const [x, z] = [w / 2, d / 2];
      if (kind === "flat") return this.slab([[-x, thickness, z], [x, thickness, z], [x, thickness, -z], [-x, thickness, -z]], thickness, paint, { edge: trim });
      if (kind === "mono") return this.slab([[-x, thickness, z], [x, thickness, z], [x, rise + thickness, -z], [-x, rise + thickness, -z]], thickness, paint, { edge: trim });
      const top = kind === "gable" ? x : Math.max(0, x - z);
      const y = rise + thickness;
      for (const s of [1, -1]) {
        this.slab(top > 0 ? [[-x * s, thickness, z * s], [x * s, thickness, z * s], [top * s, y, 0], [-top * s, y, 0]] : [[-x * s, thickness, z * s], [x * s, thickness, z * s], [0, y, 0]], thickness, paint, { edge: trim });
        if (kind === "hip") this.slab([[x * s, thickness, z * s], [x * s, thickness, -z * s], [top * s, y, 0]], thickness, paint, { edge: trim });
        else if (gable) { const inset = Math.min(0.06, x * 0.1); this.slab([[(x - inset) * s, 0, -z * 0.94], [(x - inset) * s, 0, z * 0.94], [(x - inset) * s, rise * 0.94, 0]], 0.02, gable, { grain: [0, 1, 0] }); }
      }
      if (kind === "gable" && trim) for (const s of [1, -1]) for (const t of [1, -1]) this.beam([s * (x + 0.008), thickness / 2 - 0.03, t * z], [s * (x + 0.008), y - thickness / 2 - 0.03, 0], [0.018, 0.12], trim);
    });
  }

  /** A pointed roof over a round or many-sided floor. `sides` slabs that meet at the top. A side, not a corner, looks to the front. */
  pointedRoof(at: At, radius: number, rise: number, sides: number, paint: Paint, thickness = 0.04) {
    this.within(at, Math.PI / sides, () => this.around(sides, radius, ([x, , z], turn) => {
      const next = turn + TURN / sides;
      this.slab([[x, thickness, z], [Math.sin(next) * radius, thickness, Math.cos(next) * radius], [0, rise + thickness, 0]], thickness, paint);
    }));
  }

  /** A soft cushion that lies on `at`, the middle of its underside. 108 triangles. */
  cushion(at: At, [x, y, z]: At, paint: Paint, { turn = [0, 0, 0], puff = 0.12 }: { turn?: At; puff?: number } = {}) {
    const half = [x / 2, y / 2, z / 2] as const;
    const r = Math.min(y * 0.48, x * 0.25, z * 0.25);
    const b = this.brush(paint);
    this.within(at, turn, () => {
      const stops = (h: number) => [-h, -h + r, h - r, h];
      for (let axis = 0; axis < 3; axis++) for (const side of [1, -1]) {
        const [i, j] = [(axis + 1) % 3, (axis + 2) % 3] as [number, number];
        const point = (a: number, c: number): Corner => {
          const q = [0, 0, 0];
          q[axis] = half[axis]! * side; q[i] = a; q[j] = c;
          const core = q.map((k, m) => Math.max(-half[m]! + r, Math.min(half[m]! - r, k)));
          const n = v(q[0]! - core[0]!, q[1]! - core[1]!, q[2]! - core[2]!).normalize();
          const p = v(core[0]! + n.x * r, core[1]! + n.y * r, core[2]! + n.z * r);
          const middle = (1 - Math.abs(p.x) / half[0]) * (1 - Math.abs(p.z) / half[2]);
          if (axis === 1) { p.y += side * middle * puff * y * 2; n.add(v((p.x / half[0]) * puff, 0, (p.z / half[2]) * puff)).normalize(); }
          p.y = Math.max(0, p.y + half[1]!);
          return { p, n, u: a, w: c };
        };
        const [as, cs] = [stops(half[i]!), stops(half[j]!)];
        for (let m = 0; m < 3; m++) for (let k = 0; k < 3; k++) {
          const all = [point(as[m]!, cs[k]!), point(as[m + 1]!, cs[k]!), point(as[m + 1]!, cs[k + 1]!), point(as[m]!, cs[k + 1]!)] as const;
          if (side > 0) this.quad(b, ...all); else this.quad(b, all[0], all[3], all[2], all[1]);
        }
      }
    });
  }

  /** Any bent surface: a hammock, a canopy, a sail, a net. `place` gives the point for u and v from 0 to 1. Without a thickness it has no edge and is seen from both sides only if its surface is thin. */
  sheet(place: (u: number, v: number) => At, paint: Paint, { parts: [nu, nv] = [8, 8], stripe, thickness = 0, size }: SheetOptions = {}) {
    const e = 1e-3;
    const point = (u: number, w: number) => vec(place(u, w));
    const long = (a: At, c: At, k: At) => vec(a).distanceTo(vec(c)) + vec(c).distanceTo(vec(k));
    const [lu, lv] = size ?? [long(place(0, 0.5), place(0.5, 0.5), place(1, 0.5)), long(place(0.5, 0), place(0.5, 0.5), place(0.5, 1))];
    const brushes = [this.brush(paint), stripe ? this.brush(stripe) : null];
    const corner = (i: number, j: number, down: boolean): Corner => {
      const [u, w] = [i / nu, j / nv];
      const n = point(Math.min(1, u + e), w).sub(point(Math.max(0, u - e), w)).cross(point(u, Math.min(1, w + e)).sub(point(u, Math.max(0, w - e)))).normalize();
      const whole = brushes[0]!.whole;
      return { p: point(u, w).addScaledVector(n, down ? -thickness : 0), n: down ? n.clone().negate() : n, u: whole ? u : u * lu, w: whole ? w : w * lv };
    };
    for (const down of thickness ? [false, true] : [false]) for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const b = (i % 2 && brushes[1]) || brushes[0]!;
      const all = [corner(i, j, down), corner(i + 1, j, down), corner(i + 1, j + 1, down), corner(i, j + 1, down)] as const;
      if (down) this.quad(b, all[0], all[3], all[2], all[1]); else this.quad(b, ...all);
    }
    if (!thickness) return;
    const rim = [...Array.from({ length: nu }, (_, i) => [i, 0, i + 1, 0]), ...Array.from({ length: nv }, (_, j) => [nu, j, nu, j + 1]), ...Array.from({ length: nu }, (_, i) => [nu - i, nv, nu - i - 1, nv]), ...Array.from({ length: nv }, (_, j) => [0, nv - j, 0, nv - j - 1])] as [number, number, number, number][];
    for (const [i, j, k, m] of rim) {
      const bare = ({ p, u, w }: Corner): Corner => ({ p, u, w });
      this.quad(brushes[0]!, bare(corner(i, j, true)), bare(corner(k, m, true)), bare(corner(k, m, false)), bare(corner(i, j, false)));
    }
  }

  /** A stone of its own shape that lies on `at`. 20 triangles, or 80 with `fine`. */
  rock(at: At, [x, y, z]: At, paint: Paint, fine = false) {
    const ball = new THREE.IcosahedronGeometry(1, fine ? 1 : 0);
    const corners = ball.getAttribute("position");
    const [seed, turn, b] = [this.random(0, 50), this.random(0, TURN), this.brush(paint)];
    const point = (i: number): Corner => {
      const p = v().fromBufferAttribute(corners, i);
      const k = 0.88 + 0.12 * Math.sin(p.x * 4.1 + seed) * Math.sin(p.y * 3.7 + seed * 2) + 0.1 * Math.sin(p.z * 5.3 + seed * 3);
      p.multiplyScalar(k).applyAxisAngle(UP, turn);
      const q = v((p.x * x) / 2, Math.max(0, ((p.y * 0.62 + 0.42) * y)), (p.z * z) / 2);
      return { p: q, u: q.x + q.y * 0.5, w: q.z + q.y * 0.7 };
    };
    this.within(at, 0, () => { for (let i = 0; i < corners.count; i += 3) this.tri(b, [point(i), point(i + 1), point(i + 2)]); });
    ball.dispose();
  }

  /** A ring of stones laid in rows, for a fire pit, a well or a raised bed. */
  stoneRing(at: At, radius: number | [number, number], height: number, stone: At, paint: Paint) {
    const [rx, rz] = typeof radius === "number" ? [radius, radius] : radius;
    const rows = Math.max(1, Math.round(height / stone[1]));
    const count = Math.max(5, Math.round((Math.PI * (rx + rz)) / stone[0]));
    for (let row = 0; row < rows; row++) this.around(count, [rx, rz], ([x, , z], turn) => {
      const [w, d] = [stone[0] * this.random(0.86, 0.98), stone[2] * this.random(0.86, 1)];
      this.box([at[0] + x, at[1] + (row * height) / rows, at[2] + z], [w, (height / rows) * this.random(0.93, 1), d], paint, { turn: [0, turn + this.random(-0.05, 0.05), 0] });
    }, ((row % 2) * Math.PI) / count);
  }

  /** Four straight legs under a top of `size` that lies on the height `at[1] + h`. `inset` is how far they stand from its edges, `splay` how far their feet go out. */
  legs(at: At, [w, h, d]: At, thick: number | [number, number], paint: Paint, { inset = 0, splay = 0, round = false }: { inset?: number; splay?: number; round?: boolean } = {}) {
    const [a, b] = typeof thick === "number" ? [thick, thick] : thick;
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const top: At = [at[0] + x * (w / 2 - inset - a / 2 - splay), at[1] + h, at[2] + z * (d / 2 - inset - b / 2 - splay)];
      const foot: At = [top[0] + x * splay, at[1], top[2] + z * splay];
      if (round) this.pole(foot, top, a / 2, paint); else this.beam(foot, top, [a, b], paint);
    }
  }

  /** A wheel with its middle at `at`. The axle goes along x, or along z. */
  wheel(at: At, radius: number, width: number, tyre: Paint, hub: Paint, { axle = "x", spokes = 0 }: { axle?: "x" | "z"; spokes?: number } = {}) {
    this.within(at, axle === "x" ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0], () => {
      const [r, w] = [radius, width / 2];
      this.lathe([0, 0, 0], [[r * 0.72, -w], [r * 0.95, -w], [r, -w * 0.5], [r, w * 0.5], [r * 0.95, w], [r * 0.72, w], ...(spokes ? [[r * 0.72, -w] as [number, number]] : [])], tyre, { sides: 14 });
      if (spokes) for (let i = 0; i < spokes; i++) { const t = (i / spokes) * TURN; this.pole([0, 0, 0], [Math.sin(t) * r * 0.74, 0, Math.cos(t) * r * 0.74], Math.max(0.006, r * 0.05), hub, { sides: 4, open: true }); }
      else this.lathe([0, 0, 0], [[0, -w * 0.6], [r * 0.73, -w * 0.6], [r * 0.73, w * 0.6], [0, w * 0.6]], hub, { sides: 14, sharp: true });
      this.pole([0, -w * 1.15, 0], [0, w * 1.15, 0], r * 0.16, hub);
    });
  }

  /** Burning wood: flames that stand on `at`, and logs if `logs` says how many. 4 triangles a flame. */
  fire(at: At, radius: number, height: number, { logs = 4, flames = 7 }: { logs?: number; flames?: number } = {}) {
    const flame: Paint = { surface: "flame", colour: "#ffffff" };
    this.within(at, 0, () => {
      this.around(logs, radius * 0.75, ([x, , z]) => this.pole([x, 0, z], [-x * 0.12, height * 0.32, -z * 0.12], radius * 0.13, { surface: "bark", colour: "#4a3a2e" }, { sides: 7, ends: { surface: "log-end", colour: "#b98d5c" } }), 0.4);
      for (let i = 0; i < flames; i++) {
        const [turn, out] = [(i / flames) * TURN + this.random(-0.2, 0.2), i ? radius * 0.34 : 0];
        const [wide, tall] = [radius * this.random(0.6, 0.85), height * (i ? this.random(0.5, 0.85) : 1)];
        this.within([Math.sin(turn) * out, 0, Math.cos(turn) * out], turn, () => this.sheet((u, v) => [(u - 0.5) * wide, v * tall / 0.985, -0.12 * v * v * out], flame, { parts: [1, 2] }));
      }
    });
  }

  /** A living plant, drawn like those of the garden. `at` is where it leaves the soil. The kinds and what they cost are in `plantings.ts`. */
  plant(at: At, kind: Planting, { spread, height, flower, turn = this.random(0, TURN) }: { spread: number; height: number; flower?: string; turn?: number }) {
    const { form, leaf, look, bloom }: PlantingKind = PLANTINGS[kind];
    const petals = flower ?? bloom;
    const species: Species = { id: kind, name: { pl: kind, en: kind }, latin: "", form, spread, height, light: [], evergreen: true, leaf, words: [], look, ...(petals && { bloom: [6, 8, petals] }) };
    const { geometry } = buildLook({ species, form, spread: spread / 1.08, height, years: 20, state: petals ? "bloom" : "leaves", variant: Math.floor(this.random(0, 3)) });
    this.within(at, turn, () => {
      let bucket = this.buckets.get("foliage");
      if (!bucket) this.buckets.set("foliage", (bucket = { at: [], normal: [], uv: [], colour: [] }));
      const turned = new THREE.Matrix3().getNormalMatrix(this.frame);
      const [p, n, uv, c] = ["position", "normal", "uv", "color"].map((name) => geometry.getAttribute(name)) as [THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute];
      for (let i = 0; i < p.count; i++) {
        bucket.at.push(...v().fromBufferAttribute(p, i).applyMatrix4(this.frame).toArray());
        bucket.normal.push(...v().fromBufferAttribute(n, i).applyMatrix3(turned).normalize().toArray());
        bucket.uv.push(uv.getX(i), uv.getY(i));
        bucket.colour.push(c.getX(i), c.getY(i), c.getZ(i));
      }
    });
    geometry.dispose();
  }

  extent(): { min: [number, number, number]; max: [number, number, number] } {
    const [min, max] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]] as [[number, number, number], [number, number, number]];
    for (const { at } of this.buckets.values()) for (let i = 0; i < at.length; i++) {
      const axis = i % 3;
      if (at[i]! < min[axis]!) min[axis] = at[i]!;
      if (at[i]! > max[axis]!) max[axis] = at[i]!;
    }
    return { min, max };
  }

  /** The part of the whole area that each surface takes. */
  shares(): Partial<Record<Surface, number>> {
    const areas = [...this.buckets].map(([surface, { at }]) => {
      let area = 0;
      for (let i = 0; i < at.length; i += 9) area += v(at[i + 3]! - at[i]!, at[i + 4]! - at[i + 1]!, at[i + 5]! - at[i + 2]!).cross(v(at[i + 6]! - at[i]!, at[i + 7]! - at[i + 1]!, at[i + 8]! - at[i + 2]!)).length() / 2;
      return [surface, area] as const;
    });
    const all = areas.reduce((sum, [, a]) => sum + a, 0) || 1;
    return Object.fromEntries(areas.map(([s, a]) => [s, a / all]));
  }

  parts(): { surface: Surface; geometry: THREE.BufferGeometry }[] {
    return [...this.buckets].map(([surface, b]) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(b.at, 3));
      geometry.setAttribute("normal", new THREE.Float32BufferAttribute(b.normal, 3));
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
      geometry.setAttribute("color", new THREE.Float32BufferAttribute(b.colour, 3));
      return { surface, geometry };
    });
  }
}
