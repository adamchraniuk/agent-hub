import * as THREE from "three";
import { inPicture, type Picture, type UV } from "./pictures";

export type V = THREE.Vector3;
export type Colour = THREE.Color;
export const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const UP = v(0, 1, 0);
export const TURN = Math.PI * 2;
export const GOLDEN = 2.39996;

export type Random = () => number;
/** The same plant always looks the same. */
export function random(seed: number): Random {
  let s = seed * 7919 + 17;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

export const tone = (colour: string, k = 1) => new THREE.Color(colour).multiplyScalar(k);
export const bright = (colour: Colour, k: number) => colour.clone().multiplyScalar(k);
export const mix = (a: Colour, b: Colour, t: number) => a.clone().lerp(b, t);
export const WHITE = tone("#ffffff");
/** The same colour, purer. Strong light washes colours out and turns orange into yellow. */
export function pure(colour: Colour, k: number) {
  const most = Math.max(colour.r, colour.g, colour.b, 0.001);
  return new THREE.Color(...([colour.r, colour.g, colour.b].map((part) => most * (part / most) ** (1 + k)) as [number, number, number]));
}
/** From a turn around the plant and an angle above the ground, in radians. */
export const dir = (turn: number, high: number) => v(Math.cos(turn) * Math.cos(high), Math.sin(high), Math.sin(turn) * Math.cos(high));

const PLAIN = inPicture("white", 0.5, 0.5);

interface Sheet {
  length: number;
  width: number;
  picture: Picture;
  low: Colour;
  high?: Colour;
  /** How far it bends to the ground, in radians. */
  droop?: number;
  /** Bends more towards its end. */
  late?: boolean;
  /** How high its edges stand over its middle. */
  fold?: number;
  /** Turn around its own length, in radians. */
  roll?: number;
  segments?: number;
  /** Ends in one point, which saves a triangle. */
  pointed?: boolean;
}

interface Pinned { p: V; u: number; w: number }

/** Triangles with colours, written one after another. */
export class Mesh {
  private readonly at: number[] = [];
  private readonly colours: number[] = [];
  private readonly uv: number[] = [];
  private readonly soft: number[] = [];
  private readonly middles: (V | null)[] = [];
  /** 1 for foliage, which takes the light and shade of the whole crown; 0 for trunks and flowers. */
  foliage = 1;
  /** The middle of a round flower head, whose faces take the light of a ball. */
  ball: V | null = null;

  get triangles() { return this.at.length / 9; }

  tri(a: V, b: V, c: V, ca: Colour, cb = ca, cc = ca, uv: [UV, UV, UV] = [PLAIN, PLAIN, PLAIN]) {
    for (const [p, k, t] of [[a, ca, uv[0]], [b, cb, uv[1]], [c, cc, uv[2]]] as const) {
      this.at.push(p.x, Math.max(0, p.y), p.z);
      this.colours.push(k.r, k.g, k.b);
      this.uv.push(...t);
      this.soft.push(this.foliage);
      this.middles.push(this.ball);
    }
  }

  /** A triangle of a picture. `u` and `w` are places in it, from 0 to 1. */
  pictured([a, b, c]: [Pinned, Pinned, Pinned], picture: Picture, [ca, cb, cc]: [Colour, Colour, Colour]) {
    this.tri(a.p, b.p, c.p, ca, cb, cc, [inPicture(picture, a.u, a.w), inPicture(picture, b.u, b.w), inPicture(picture, c.u, c.w)]);
  }

  quad(a: V, b: V, c: V, d: V, low: Colour, high = low) {
    this.tri(a, b, c, low, low, high);
    this.tri(a, c, d, low, high, high);
  }

  /** Four corners with the picture of dense leaves on them, cut so that the leaves keep their form. */
  leaves(a: V, b: V, c: V, d: V, low: Colour, high: Colour, mirrored: boolean) {
    const long = a.distanceTo(d) / Math.max(0.001, a.distanceTo(b), c.distanceTo(d));
    const uv = (x: number, y: number) => inPicture("dense-leaves", (mirrored ? 1 - x : x) * Math.min(1, 1 / long), y * Math.min(1, long));
    this.tri(a, b, c, low, low, high, [uv(0, 0), uv(1, 0), uv(1, 1)]);
    this.tri(a, c, d, low, high, high, [uv(0, 0), uv(1, 1), uv(0, 1)]);
  }

  /** The smallest round thing: eight faces. */
  bead(p: V, radius: number, colour: Colour) {
    for (const y of [1, -1]) for (let i = 0; i < 4; i++) {
      const [a, b] = [i, i + 1].map((k) => p.clone().add(v(Math.cos((k * TURN) / 4) * radius, 0, Math.sin((k * TURN) / 4) * radius))) as [V, V];
      this.tri(a, b, p.clone().add(v(0, y * radius * 1.15, 0)), y > 0 ? colour : bright(colour, 0.7));
    }
  }

  blade(p: V, d: V, length: number, width: number, droop: number, segments: number, low: Colour, high = low): { end: V; way: V } {
    const side = d.clone().cross(UP).normalize();
    if (side.lengthSq() < 0.5) side.set(1, 0, 0);
    const at = p.clone();
    const way = d.clone().normalize();
    let [a, b] = [1, -1].map((s) => at.clone().addScaledVector(side, (s * width) / 2)) as [V, V];
    for (let i = 1; i <= segments; i++) {
      at.addScaledVector(way, length / segments);
      way.applyAxisAngle(side, -droop / segments);
      const [c0, c1] = [mix(low, high, (i - 1) / segments), mix(low, high, i / segments)];
      if (i === segments) { this.tri(a, b, at, c0, c0, c1); break; }
      const w = (width / 2) * (1 - i / segments) ** 0.6;
      const [c, e] = [at.clone().addScaledVector(side, w), at.clone().addScaledVector(side, -w)];
      this.tri(a, b, e, c0, c0, c1);
      this.tri(a, e, c, c0, c1, c1);
      [a, b] = [c, e];
    }
    return { end: at, way };
  }

  tube(points: V[], radii: number[], sides: number, colour: (ring: number) => Colour) {
    const rings = points.map((p, i) => {
      const way = (points[i + 1] ?? p).clone().sub(points[i - 1] ?? p).normalize();
      const x = (Math.abs(way.y) > 0.9 ? v(1, 0, 0) : UP).clone().cross(way).normalize();
      const z = way.clone().cross(x).normalize();
      return Array.from({ length: sides }, (_, k) => p.clone().addScaledVector(x, Math.cos((k / sides) * TURN) * radii[i]!).addScaledVector(z, Math.sin((k / sides) * TURN) * radii[i]!));
    });
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) {
      const m = (k + 1) % sides;
      this.quad(rings[i]![k]!, rings[i]![m]!, rings[i + 1]![m]!, rings[i + 1]![k]!, colour(i), colour(i + 1));
    }
  }

  whorls(p: V, way: V, length: number, radius: number, count: number, low: Colour, high: Colour) {
    const x = (Math.abs(way.y) > 0.9 ? v(1, 0, 0) : UP).clone().cross(way).normalize();
    const z = way.clone().cross(x).normalize();
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const base = p.clone().addScaledVector(way, t * length);
      const top = base.clone().addScaledVector(way, (length / count) * 1.5);
      const r = radius * (0.6 + 0.5 * Math.sin((t * 0.9 + 0.2) * Math.PI));
      const ring = [0, 1, 2].map((k) => { const a = ((k + (i % 2) / 2) / 3) * TURN; return base.clone().addScaledVector(x, Math.cos(a) * r).addScaledVector(z, Math.sin(a) * r); });
      ring.forEach((q, k) => this.tri(q, ring[(k + 1) % 3]!, top, mix(low, high, t), mix(low, high, t), high));
    }
  }

  /** A flat picture that stands on `p`. `bend` takes its top back, `fold` lifts its edges, `hang` turns the picture upside down. */
  card(p: V, normal: V, up: V, width: number, height: number, picture: Picture, colour: Colour, { bend = 0, fold = 0, hang = false } = {}) {
    const side = up.clone().cross(normal).normalize().multiplyScalar(width / 2);
    const top = normal.clone().cross(side).normalize().multiplyScalar(height);
    const place = (s: number, k: number) => p.clone().addScaledVector(side, s).addScaledVector(top, k).addScaledVector(normal, -bend * k * k * height + Math.abs(s) * fold * width);
    const uv = (s: number, k: number) => inPicture(picture, (s + 1) / 2, hang ? 1 - k : k);
    const [rows, xs] = [bend ? 2 : 1, fold ? [-1, 0, 1] : [-1, 1]];
    for (let i = 0; i < rows; i++) for (let j = 0; j + 1 < xs.length; j++) {
      const [k0, k1, s0, s1] = [i / rows, (i + 1) / rows, xs[j]!, xs[j + 1]!];
      this.tri(place(s0, k0), place(s1, k0), place(s1, k1), colour, colour, colour, [uv(s0, k0), uv(s1, k0), uv(s1, k1)]);
      this.tri(place(s0, k0), place(s1, k1), place(s0, k1), colour, colour, colour, [uv(s0, k0), uv(s1, k1), uv(s0, k1)]);
    }
  }

  sheet(p: V, d: V, { length, width, picture, low, high = low, droop = 0, late = false, fold = 0, roll = 0, segments = 1, pointed = false }: Sheet): V[] {
    const axis = d.clone().cross(UP).normalize();
    const way = d.clone().normalize();
    const at = p.clone();
    const xs = fold ? [-1, 0, 1] : [-1, 1];
    const line = () => {
      const side = axis.clone().applyAxisAngle(way, roll);
      const normal = side.clone().cross(way).normalize();
      return xs.map((s) => at.clone().addScaledVector(side, (s * width) / 2).addScaledVector(normal, Math.abs(s) * fold * width));
    };
    const uv = (s: number, k: number) => inPicture(picture, (s + 1) / 2, k);
    let last = line();
    const middle = [at.clone()];
    for (let i = 1; i <= segments; i++) {
      at.addScaledVector(way, length / segments);
      middle.push(at.clone());
      way.applyAxisAngle(axis, (-droop * (late ? 2 * i - 1 : segments)) / segments ** 2);
      const now = line();
      const [k0, k1] = [(i - 1) / segments, i / segments];
      const [c0, c1] = [mix(low, high, k0), mix(low, high, k1)];
      for (let j = 0; j + 1 < xs.length; j++) {
        const [s0, s1] = [xs[j]!, xs[j + 1]!];
        if (pointed && i === segments) { this.tri(last[j]!, last[j + 1]!, at, c0, c0, c1, [uv(s0, k0), uv(s1, k0), uv(0, 1)]); continue; }
        this.tri(last[j]!, last[j + 1]!, now[j + 1]!, c0, c0, c1, [uv(s0, k0), uv(s1, k0), uv(s1, k1)]);
        this.tri(last[j]!, now[j + 1]!, now[j]!, c0, c1, c1, [uv(s0, k0), uv(s1, k1), uv(s0, k1)]);
      }
      last = now;
    }
    return middle;
  }

  cap(p: V, radius: number, flat: number, picture: Picture, low: Colour, high: Colour, turn: number, sides: number) {
    const angles = [0, 0.75, 1.5, 2.2];
    const at = (i: number, k: number) => {
      const a = turn + ((k + i / 2) / sides) * TURN;
      const e = angles[i]!;
      return {
        p: p.clone().add(v(Math.sin(e) * Math.cos(a) * radius, Math.cos(e) * radius * flat, Math.sin(e) * Math.sin(a) * radius)),
        uv: inPicture(picture, 0.5 + (Math.cos(a) * e) / 4.5, 0.5 + (Math.sin(a) * e) / 4.5),
        colour: mix(high, low, e / 2.2),
      };
    };
    for (let i = 0; i < 3; i++) for (let k = 0; k < sides; k++) {
      const [a, b, c, d] = [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)];
      this.tri(a.p, c.p, d.p, a.colour, c.colour, d.colour, [a.uv, c.uv, d.uv]);
      if (i) this.tri(a.p, b.p, c.p, a.colour, b.colour, c.colour, [a.uv, b.uv, c.uv]);
    }
  }

  /** A faceted lump. Its noise depends on the place of the corner, so the faces stay joined. */
  lump(p: V, radius: number, rough: number, low: Colour, high: Colour, seed: number) {
    const ball = new THREE.IcosahedronGeometry(1, 0);
    const corners = ball.getAttribute("position");
    const at = (i: number) => {
      const q = v().fromBufferAttribute(corners, i);
      const noise = Math.sin(q.x * 91.7 + q.y * 47.3 + q.z * 73.1 + seed * 13.7) * 43758.5;
      return q.multiplyScalar(radius * (1 + rough * (noise - Math.floor(noise) - 0.5) * 2)).add(p);
    };
    for (let i = 0; i < corners.count; i += 3) {
      const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
      this.tri(a, b, c, mix(low, high, Math.min(1, Math.max(0, ((a.y + b.y + c.y) / 3 - p.y) / radius / 2 + 0.5))));
    }
    ball.dispose();
  }

  extent(): { across: number; up: number } {
    let [across, up] = [0, 0];
    for (let i = 0; i < this.at.length; i += 3) {
      across = Math.max(across, 2 * Math.hypot(this.at[i]!, this.at[i + 2]!));
      up = Math.max(up, this.at[i + 1]!);
    }
    return { across, up };
  }

  /** `stretch` fits the plant to its size. Light and shade run over the foliage as over one soft crown around `middle`. */
  geometry(stretch: V, middle: V, crown: V): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colours, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.scale(stretch.x, stretch.y, stretch.z);
    g.computeVertexNormals();
    const [p, n, c] = [g.getAttribute("position"), g.getAttribute("normal"), g.getAttribute("color")];
    for (let i = 0; i < p.count; i++) {
      const at = v().fromBufferAttribute(p, i);
      const ball = this.middles[i];
      if (ball) {
        const out = at.sub(ball.clone().multiply(stretch)).normalize();
        n.setXYZ(i, out.x, out.y, out.z);
        continue;
      }
      const soft = this.soft[i]!;
      const out = at.sub(middle).divide(crown);
      const k = 1 - INSIDE * soft * (1 - Math.min(1, out.length()) ** 1.5);
      c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
      const own = v().fromBufferAttribute(n, i);
      out.y += 0.25;
      out.normalize();
      if (own.dot(out) < 0) own.negate();
      own.lerp(out, SOFT * soft).normalize();
      n.setXYZ(i, own.x, own.y, own.z);
    }
    return g;
  }
}
/** How dark the inside of a crown is, and how far its leaves take the light of the crown and not their own. */
const INSIDE = 0.5;
const SOFT = 0.8;
