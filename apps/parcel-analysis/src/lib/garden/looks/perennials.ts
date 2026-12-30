import { bright, type Colour, dir, GOLDEN, mix, pure, tone, TURN, UP, v, type V, WHITE } from "./mesh";
import { type Drawn, onDome, onMound, outward, steep, turning, upAlong } from "./parts";
import { inPicture } from "./pictures";
import type { Builders } from "./shapes";

export const RED_STALK = tone("#a8485a");
const DRY = tone("#6b4a32");

/** Small open flowers close together around the end of a stalk. */
export function bunch(d: Drawn, at: V, way: V, n: number, reach: number, size: number) {
  d.mesh.ball = at.clone().addScaledVector(way, -1.6 * reach);
  for (let i = 0; i < n; i++) {
    const out = dir(i * GOLDEN, 1.35 - (i / n) * 1.7);
    const up = upAlong(out);
    d.mesh.card(at.clone().addScaledVector(way, reach * 0.3).add(v(out.x * reach, out.y * reach, out.z * reach)).addScaledVector(up, -size / 2), out, up, size, size, "five", bright(d.bloom ?? d.flower, 0.85 + d.random() * 0.4));
  }
  d.mesh.ball = null;
}

/** A flat flower of four triangles, whose petals may hang, with a raised middle. */
function daisyFlower(d: Drawn, at: V, out: V, size: number, down: number, petals: Colour | null, centre: Colour, high: number, fine: boolean) {
  const { mesh } = d;
  const x = upAlong(out);
  const z = out.clone().cross(x).normalize();
  const place = (turn: number, r: number, y: number) => at.clone().addScaledVector(x, Math.cos(turn) * r).addScaledVector(z, Math.sin(turn) * r).addScaledVector(out, y);
  if (petals) {
    const half = (size / 2) * Math.sqrt(1 - 0.55 * down * down);
    for (let q = 0; q < 4; q++) {
      const [a, b] = [q, q + 1].map((k) => ((k + 0.5) / 4) * TURN) as [number, number];
      const uv = (turn: number) => inDaisy(Math.cos(turn), Math.sin(turn));
      mesh.tri(at, place(a, half * Math.SQRT2, -down * size * 0.42), place(b, half * Math.SQRT2, -down * size * 0.42), petals, petals, petals, [inDaisy(0, 0), uv(a), uv(b)]);
    }
  }
  const r = size * (fine ? 0.185 : 0.15);
  const top = place(0, 0, r * 2 * high);
  const [sides, light] = [fine ? 5 : 4, bright(centre, 1.5)];
  for (let i = 0; i < sides; i++) {
    const [a, b] = [(i / sides) * TURN, ((i + 1) / sides) * TURN];
    if (!fine) { mesh.tri(place(a, r, 0), place(b, r, 0), top, centre, centre, light); continue; }
    const [c, e] = [place(a, r * 0.75, r * 1.4 * high), place(b, r * 0.75, r * 1.4 * high)];
    mesh.quad(place(a, r, -r * 0.2), place(b, r, -r * 0.2), e, c, bright(centre, 0.7), centre);
    mesh.tri(c, e, top, centre, centre, light);
  }
}
const inDaisy = (x: number, y: number) => inPicture("daisy", 0.5 + (x * Math.SQRT2) / 2, 0.5 + (y * Math.SQRT2) / 2);

export const PERENNIALS = {
  daisy(d, { flowers, flowerSize, petalsDown, centre, centreHeight, leaves, leafSize, leafy, bushy, seedHeads }) {
    const { mesh, random, radius, height } = d;
    const low = height * leafy;
    for (let i = 0; i < leaves; i++) {
      const p = onDome(d, i, leaves, radius * 0.86, low * 0.92, 0.04);
      if (i % 4 === 0) p.at.multiplyScalar(0.65);
      const t = 0.85 + random() * 0.45;
      if (bushy) mesh.card(p.at.addScaledVector(p.out, -0.4 * leafSize), steep(p.out).applyAxisAngle(UP, (random() - 0.5) * 1.5), UP, leafSize * 0.75, leafSize, "sprig", bright(d.leaf, t));
      else mesh.sheet(p.at.addScaledVector(p.out, -0.45 * leafSize), steep(p.out).applyAxisAngle(UP, (random() - 0.5) * 0.9), { length: leafSize, width: leafSize * 0.46, picture: "leaf", low: bright(d.leaf, 0.8 * t), high: bright(d.leaf, 1.1 * t), droop: 1 + random() * 0.6, roll: (random() - 0.5) * 0.8, segments: 2 });
    }
    if (!d.bloom && !(d.autumn && seedHeads)) return;
    mesh.foliage = 0;
    const fine = flowers <= 24 && centreHeight > 0.5;
    for (let i = 0; i < flowers; i++) {
      const k = outward(i, flowers, 0.35);
      const turn = i * GOLDEN + random() * 0.5;
      const out = dir(turn, 1.5 - k * (bushy ? 0.9 : 0.55) - random() * 0.15);
      const end = v(Math.cos(turn) * radius * 0.88 * k, height * (bushy ? 0.96 * Math.sqrt(1 - 0.75 * k * k) : 0.97 - 0.2 * k * k - random() * 0.2), Math.sin(turn) * radius * 0.88 * k);
      const size = flowerSize * (0.88 + random() * 0.24);
      if (flowers <= 30) {
        const foot = v(end.x * 0.45, low * 0.35, end.z * 0.45);
        const way = end.clone().sub(foot);
        const thick = 0.002 + flowerSize * 0.02;
        mesh.tube([foot, end], [thick, thick * 0.75], 3, (ring) => bright(d.leaf, ring ? 1.05 : 0.75));
        for (const [t, long] of fine && d.bloom ? [[0.55, 0.6], [0.78, 0.42]] as const : []) mesh.sheet(foot.clone().lerp(end, t), dir(turn + t * 9, 0.75), { length: leafSize * long, width: leafSize * long * 0.36, picture: "leaf", low: bright(d.leaf, 0.9), high: bright(d.leaf, 1.15) });
      }
      daisyFlower(d, end, out, size, petalsDown, d.bloom && bright(d.late ? mix(d.bloom, DRY, 0.12) : d.bloom, 1.05 + random() * 0.25), d.bloom ? tone(centre) : DRY, centreHeight, fine);
    }
  },

  "fleshy-stems"(d, { heads, headSize, dome, leafSize, leafWidth }) {
    const { mesh, random, radius, height } = d;
    const each = Math.min(8, Math.floor(90 / heads));
    for (let i = 0; i < heads; i++) {
      const k = outward(i, heads, 0.35);
      const turn = i * GOLDEN + random() * 0.4;
      const end = v(Math.cos(turn) * radius * 0.8 * k, height * (0.92 - 0.22 * k * k - random() * 0.08), Math.sin(turn) * radius * 0.8 * k);
      const foot = v(end.x * 0.4, 0, end.z * 0.4);
      const way = end.clone().sub(foot).normalize();
      mesh.foliage = 1;
      mesh.blade(foot, way, end.distanceTo(foot), 0.014, 0, 1, bright(d.leaf, 0.75), bright(d.leaf, 1.1));
      for (let j = 0; j < each; j++) {
        const t = 0.9 + random() * 0.3;
        const up = (j + 0.8) / (each + (d.bloom ? 0.8 : 0));
        mesh.sheet(foot.clone().lerp(end, up), dir(turn + j * 1.9, 0.35 + up * 0.5), { length: leafSize * (1.1 - 0.25 * up), width: leafSize * leafWidth, picture: "leaf", low: bright(d.leaf, 0.85 * t), high: bright(d.leaf, 1.15 * t), roll: (random() - 0.5) * 0.7 });
      }
      if (!d.bloom && !d.autumn) continue;
      mesh.foliage = 0;
      const colour = bright(d.bloom ? (d.late ? mix(d.bloom, tone("#8a3a34"), 0.55) : mix(d.bloom, WHITE, 0.12)) : DRY, 1.25 + random() * 0.25);
      mesh.ball = end.clone().add(v(0, -headSize * 0.3, 0));
      mesh.cap(end, (headSize / 2) * (0.85 + random() * 0.3), dome, "star-head", bright(colour, 0.7), colour, i, 5);
      mesh.ball = null;
    }
  },

  "strap-leaves"(d, { leaves, leafWidth, arch, flowers, flowerSize, throat }) {
    const { mesh, random, radius, height } = d;
    for (let i = 0; i < leaves; i++) {
      const k = outward(i, leaves);
      const t = 0.85 + random() * 0.4;
      const long = Math.min(height, radius * 1.7) * (0.85 + random() * 0.3);
      mesh.sheet(dir(i * GOLDEN, 0).multiplyScalar(radius * 0.16 * k), dir(i * GOLDEN + random() * 0.5, 1.5 - k * (0.2 + arch * 0.75)), { length: long, width: leafWidth, picture: "blade", low: bright(d.leaf, 0.65 * t), high: bright(d.leaf, 1.15 * t), droop: arch * (1.4 + random() * 1.5), late: true, segments: 3, pointed: true });
    }
    if (!d.bloom) return;
    mesh.foliage = 0;
    const [deep, open] = [mix(tone(throat), d.bloom, 0.75), bright(pure(d.bloom, 0.7), 0.85)];
    for (let i = 0; i < flowers; i++) {
      const k = outward(i, flowers, 0.3);
      const turn = i * GOLDEN + 0.4;
      const stalk = mesh.blade(v(), dir(turn, 1.5 - k * 0.38), height * (0.8 + random() * 0.14) - flowerSize * 0.2, 0.011, 0.1, 2, d.leaf);
      const out = dir(turn + random(), 0.55 + random() * 0.4);
      const x = upAlong(out);
      const z = out.clone().cross(x);
      const on = (a: number, r: number, y: number) => stalk.end.clone().addScaledVector(x, Math.cos(a) * r * flowerSize).addScaledVector(z, Math.sin(a) * r * flowerSize).addScaledVector(out, y * flowerSize);
      mesh.ball = on(0, 0, -1);
      for (let q = 0; q < 6; q++) {
        const a = (q / 6) * TURN;
        const wide = q % 2 ? 0.52 : 0.38;
        const [left, right, tip] = [on(a - wide, 0.33, 0.36), on(a + wide, 0.33, 0.36), on(a, 0.56, 0.3)];
        mesh.tri(stalk.end, left, right, deep, open, open);
        mesh.tri(left, right, tip, open, open, bright(open, 1.1));
      }
      mesh.ball = null;
      const bud = mesh.blade(stalk.end, dir(turn + 2.5, 0.9), flowerSize * 0.6, 0.02, 0, 1, d.leaf, d.bloom);
      mesh.blade(bud.end.clone().lerp(stalk.end, 0.6), dir(turn + 4, 1.2), flowerSize * 0.5, 0.018, 0, 1, d.leaf, d.bloom);
    }
  },

  "lobed-mound"(d, { leaves, leafSize, leafy, stalks, flowerSize, airy }) {
    const { mesh, random, radius, height } = d;
    const low = height * leafy;
    for (let i = 0; i < leaves; i++) {
      const p = onMound(d, i, leaves, radius * 0.82, low * 0.95);
      const t = 0.85 + random() * 0.4;
      const long = leafSize * (0.8 + random() * 0.35);
      const way = dir(p.turn + (random() - 0.5) * 0.7, 0.35 - p.k * 0.75 + random() * 0.3);
      mesh.sheet(p.at.addScaledVector(way, -(p.k < 0.4 ? 0.65 : 0.45) * long), way, { length: long, width: long, picture: "lobed", low: bright(turning(d, i), 0.95 * t), high: bright(turning(d, i), 1.15 * t), droop: 0.5 + random() * 0.4, fold: 0.1, roll: (random() - 0.5) * 0.6, segments: i % 3 ? 1 : 2 });
    }
    if (!d.bloom) return;
    mesh.foliage = 0;
    for (let i = 0; i < stalks; i++) {
      const k = outward(i, stalks, 0.3);
      const turn = i * GOLDEN + 0.6;
      const foot = dir(turn, 0).multiplyScalar(radius * 0.5 * k).setY(low * 0.5);
      const way = dir(turn, 1.5 - k * 0.5);
      if (airy) {
        const long = height * (0.92 + random() * 0.1) - foot.y;
        mesh.ball = foot.clone().add(v(0, -height, 0));
        for (const a of [0, Math.PI / 2]) mesh.card(foot, dir(turn + a, 0), way, long * 0.36, long, "spray", bright(d.bloom, 1.15));
        mesh.ball = null;
        continue;
      }
      const stalk = mesh.blade(foot, way, height * (0.92 + random() * 0.08) - foot.y, 0.007, 0.15, 1, bright(d.leaf, 0.9), RED_STALK);
      mesh.ball = stalk.end.clone().add(v(0, -flowerSize, 0));
      for (let j = 0; j < 4; j++) {
        const out = dir(turn + j * 1.7, j ? 0.55 : 1.2);
        const up = upAlong(out);
        mesh.card(stalk.end.clone().addScaledVector(out, flowerSize * (j ? 0.75 : 0.35)).addScaledVector(up, -flowerSize / 2), out, up, flowerSize, flowerSize, "five", bright(d.bloom, 1 + random() * 0.3));
      }
      mesh.ball = null;
    }
  },

  /** Fronds stand in a ring and open like a shuttlecock. */
  fern(d, { fronds, frondWidth, arch, leafy, plumes, plumeLength }) {
    const { mesh, random, radius, height } = d;
    for (let i = 0; i < fronds; i++) {
      const k = 0.45 + 0.55 * outward(i, fronds);
      const t = 0.85 + random() * 0.4;
      const long = Math.hypot(height * leafy, radius * 0.75) * (0.85 + random() * 0.2) * (1.1 - 0.35 * k * k);
      const turn = i * GOLDEN + random() * 0.3;
      mesh.sheet(dir(turn, 0).multiplyScalar(radius * 0.08), dir(turn, 1.5 - k * (0.6 + (1 - leafy) * 0.7)), { length: long, width: long * frondWidth, picture: "frond", low: bright(mix(d.leaf, tone("#7a5a34"), 0.25), 0.7 * t), high: bright(d.leaf, 1.2 * t), droop: arch * (0.9 + k * 1.3), late: true, fold: 0.12, segments: 3 });
    }
    if (!plumes || (!d.bloom && !d.autumn)) return;
    mesh.foliage = 0;
    const colour = d.bloom ?? mix(d.flower, tone("#7a5a38"), 0.9);
    for (let i = 0; i < plumes; i++) {
      const k = outward(i, plumes, 0.3);
      const turn = i * GOLDEN + 0.9;
      const long = Math.max(height * 0.3, height * (0.99 - random() * 0.2 - 0.1 * k) - plumeLength * 0.95);
      const stalk = mesh.blade(dir(turn, 0).multiplyScalar(radius * 0.2 * k), dir(turn, 1.54 - k * 0.48), long, 0.01, 0.05, 1, d.leaf, bright(mix(d.leaf, RED_STALK, 0.4), 0.9));
      mesh.ball = stalk.end.clone().addScaledVector(stalk.way, -plumeLength * 0.6);
      const turned = random() * 3;
      for (let a = 0; a < 3; a++) mesh.card(stalk.end.clone().addScaledVector(stalk.way, -0.05 * plumeLength), dir(turned + (a * Math.PI) / 3, 0), stalk.way, plumeLength * 0.5, plumeLength, "feather", bright(mix(colour, WHITE, d.bloom ? 0.08 : 0), 0.95 + random() * 0.3));
      mesh.ball = null;
    }
  },

  "ground-cover"(d, { pairs, leafSize, leafWidth, flowers, flowerSize }) {
    const { mesh, random, radius, height } = d;
    const over = (k: number) => height * 0.72 * Math.sqrt(1 - 0.9 * k ** 4);
    for (let i = 0; i < pairs; i++) {
      const k = outward(i, pairs);
      const turn = i * GOLDEN + random() * 0.4;
      const at = dir(turn, 0).multiplyScalar(radius * 0.9 * k).setY(over(k) * (0.15 + random() * 0.85));
      const along = random() * TURN;
      const t = 0.8 + random() * 0.6;
      for (const side of [0, Math.PI]) mesh.sheet(at, dir(along + side, 0.2 + random() * 0.6), { length: leafSize * (0.85 + random() * 0.3), width: leafSize * leafWidth, picture: "leaf", low: bright(d.leaf, 0.85 * t), high: bright(d.leaf, 1.15 * t), roll: (random() - 0.5) * 0.8 });
      if (i % 5 === 0) mesh.blade(at, dir(turn + 0.6, 0.1), radius * 0.35, 0.005, 0.5, 2, bright(d.leaf, 0.7), d.leaf);
    }
    if (!d.bloom) return;
    mesh.foliage = 0;
    for (let i = 0; i < flowers; i++) {
      const k = outward(i, flowers, 0.4);
      const turn = i * GOLDEN + 1;
      const out = dir(turn + random(), 0.9 + random() * 0.5);
      const up = upAlong(out);
      const at = dir(turn, 0).multiplyScalar(radius * 0.85 * k).setY(over(k) + height * 0.18);
      mesh.card(at.addScaledVector(up, -flowerSize / 2), out, up, flowerSize, flowerSize, "five", bright(d.bloom, 1.1 + random() * 0.25), { fold: 0.08 });
    }
  },
} satisfies Pick<Builders, "daisy" | "fleshy-stems" | "strap-leaves" | "lobed-mound" | "fern" | "ground-cover">;
