import { bright, type Colour, dir, GOLDEN, mix, tone, TURN, UP, v, type V, WHITE } from "./mesh";
import { type Drawn, outward, some, stems, TWIG, twigs, upAlong } from "./parts";
import type { Picture } from "./pictures";
import type { SettingsOf } from "./settings";

/** A round mass of leaves. `widest` is the part of its height where it is widest, and a higher `square` gives straighter sides and a flatter top. */
interface Mass { from: number; to: number; reach: number; widest: number; square: number; taper?: number }

/** Where a direction from the middle of the mass meets its surface. */
function onMass({ from, to, reach, widest, square, taper = 0 }: Mass, turn: number, y: number) {
  const flat = Math.sqrt(1 - y * y);
  const far = (flat ** square + Math.abs(y) ** square) ** (-1 / square);
  const up = widest + y * far * (y < 0 ? widest : 1 - widest);
  const wide = flat * far * (1 - taper * up ** 1.6);
  return {
    at: v(Math.cos(turn) * wide * reach, from + up * (to - from), Math.sin(turn) * wide * reach),
    out: dir(turn, 0).multiplyScalar(flat ** (square - 1)).add(v(0, Math.sign(y) * Math.abs(y) ** (square - 1) + taper * 0.35, 0)).normalize(),
  };
}
const evenly = (i: number, n: number, lowest = -1) => 1 - ((1 - lowest) * (i + 0.5)) / n;
const middleOf = ({ from, to, widest }: Mass) => v(0, from + widest * (to - from), 0);

/** A closed body with a picture of dense leaves, so that one does not see through the plant and few loose leaves are enough. */
function body(d: Drawn, mass: Mass, part: number, sides: number, rings: number, k: number) {
  const place = (ring: number, side: number) => {
    const y = 1 - (ring / rings) * 1.85;
    const { at } = onMass(mass, ((side % sides) / sides) * TURN + ring * 0.35 + d.seed, y);
    const middle = middleOf(mass);
    const noise = Math.sin((side % sides) * 12.9 + ring * 78.2 + d.seed * 3.7) * 0.05;
    return ring ? at.sub(middle).multiplyScalar(part * (1 + noise)).add(middle) : at.setY(middle.y + (at.y - middle.y) * part);
  };
  const shade = (ring: number) => bright(d.leaf, k * (1.1 - (0.5 * ring) / rings));
  for (let ring = 0; ring < rings; ring++) for (let side = 0; side < sides; side++) {
    const [a, b, c, e] = [place(ring, side), place(ring, side + 1), place(ring + 1, side + 1), place(ring + 1, side)];
    d.mesh.leaves(e, c, b, a, shade(ring + 1), shade(ring), side % 2 === 1);
  }
}

/** A loose bunch of leaves that covers its place on the mass. */
function bunch(d: Drawn, at: V, out: V, size: number, picture: Picture, colour: Colour, { bend = 0, lift = 0.4, askew = 1 } = {}) {
  const normal = out.clone().setY(out.y * 0.5).add(dir(d.random() * TURN, 0).multiplyScalar(0.45 * Math.abs(out.y))).normalize().applyAxisAngle(UP, (d.random() - 0.5) * askew);
  const up = upAlong(normal).applyAxisAngle(normal, (d.random() - 0.5) * askew);
  d.mesh.card(at.clone().addScaledVector(up, -lift * size), normal, up, size, size, picture, colour, { bend });
}

function crownMass(d: Drawn, crownFrom: number, widest: number): Mass {
  return { from: crownFrom * d.height, to: d.height * 0.95, reach: d.radius * 0.92, widest, square: 2.3 };
}

const leafPicture = (lobes: number, pleated: boolean): Picture => (lobes > 5 ? "palm-leaves" : lobes ? "maple-leaves" : pleated ? "pleated-leaves" : "sprig");

/** The same species planted as a shrub, for example in a hedge: leaves from the ground up and few triangles. */
function hedgePlant(d: Drawn, { bark, lobes, pleated, blossom, starry, dryLeaves }: SettingsOf<"broad-crown">) {
  const { mesh, random, radius, height } = d;
  const mass: Mass = { from: 0, to: height * 0.96, reach: radius * 0.92, widest: 0.45, square: 4.5 };
  const size = Math.min(0.7, 0.3 * Math.sqrt(radius * height));
  if (d.bare) {
    const wood = stems(d, some(d, 14), radius * 0.85, height * 0.94, 0.006 + height * 0.004, tone(bark), 0.04);
    twigs(d, wood, Math.min(0.5, height * 0.16), mix(tone(bark), TWIG, 0.5), Math.min(0.08, radius * 0.2));
    const dry = dryLeaves && !d.sprouting ? some(d, 120) : 0;
    for (let i = 0; i < dry; i++) {
      const p = onMass(mass, i * GOLDEN, evenly(i, dry, -0.8));
      bunch(d, p.at.multiplyScalar(0.7 + random() * 0.25), p.out, size * 0.85, leafPicture(lobes, pleated), bright(tone("#a5764c"), 0.8 + random() * 0.4));
    }
    return;
  }
  body(d, mass, 0.86, 8, 6, 0.7);
  const n = some(d, 230);
  for (let i = 0; i < n; i++) {
    const p = onMass(mass, i * GOLDEN, evenly(i, n, -0.95));
    const open = d.bloom && random() < blossom * 0.6;
    mesh.foliage = open ? 0.5 : 1;
    bunch(d, p.at, p.out, size, open ? (starry ? "starry-blossom" : "blossom") : leafPicture(lobes, pleated), open ? bright(d.bloom!, 1 + random() * 0.2) : bright(d.leaf, 0.9 + random() * 0.45));
  }
  mesh.foliage = 1;
}

function bands(d: Drawn, axis: (t: number) => V, width: (t: number) => number, bark: Colour) {
  for (let i = 0; i < 22; i++) {
    const t = 0.05 + ((i + d.random() * 0.8) / 22) * 0.75;
    const turn = i * GOLDEN;
    const wide = 0.5 + d.random() * 0.5;
    const on = (a: number, up: number) => axis(t).addScaledVector(dir(turn + a, 0), width(t) * 1.16).add(v(0, up, 0));
    const tall = 0.012 + d.random() * 0.012;
    d.mesh.quad(on(-wide, -tall), on(0, -tall), on(0, tall), on(-wide, tall), bark);
    d.mesh.quad(on(0, -tall), on(wide, -tall), on(wide, tall), on(0, tall), bark);
  }
}

export const TREE_BUILDERS = {
  "broad-crown"(d: Drawn, settings: SettingsOf<"broad-crown">) {
    if (!d.tree) return hedgePlant(d, settings);
    const { bark, bands: banded, stems: trunks, crownFrom, widest, layers, foliage, leafSize, lobes, pleated, blossom, starry, bronze, fruits, fruit } = settings;
    const { mesh, random, radius, height } = d;
    const mass = crownMass(d, crownFrom, widest);
    const middle = middleOf(mass);
    const tall = mass.to - mass.from;
    const wood = tone(bark);
    const thin = mix(wood, TWIG, 0.6);
    const thick = (0.013 * height + 0.02) / Math.sqrt(0.5 + trunks / 2);
    mesh.foliage = 0;
    const lean = (random() - 0.5) * 0.05 * height;
    const trunksAt = Array.from({ length: trunks }, (_, i) => {
      const turn = (i / trunks) * TURN + d.seed;
      const away = trunks > 1 ? radius : 0;
      const top = mass.from + tall * (trunks > 1 ? 0.72 : 0.86);
      const axis = (t: number) => dir(turn, 0).multiplyScalar(away * (0.05 + 0.42 * t ** 1.3)).add(v(lean * Math.sin(t * 3), t * top, 0.02 * height * Math.sin(t * 4 + d.seed)));
      const width = (t: number) => thick * ((1 - t) ** 0.8 * 0.92 + 0.08 + (t < 0.03 ? 0.35 : 0));
      const rings = trunks > 1 ? [0, 0.04, 0.3, 0.6, 1] : [0, 0.03, 0.15, 0.3, 0.5, 0.7, 1];
      mesh.tube(rings.map(axis), rings.map(width), trunks > 2 ? 5 : 7, (k) => (k < rings.length - 1 ? wood : thin));
      if (banded && !i) bands(d, axis, width, bright(mix(wood, WHITE, 0.2), 1.25));
      return { axis, width, turn, top };
    });

    const limbs = some(d, 26);
    const clumps: V[] = [];
    const twigsFrom: { at: V; out: V }[] = [];
    for (let i = 0; i < limbs; i++) {
      const y = Math.max(-0.7, Math.min(1, evenly(i, limbs, -0.62) + (random() - 0.5) * 0.24));
      const turn = i * GOLDEN + random() * 0.4;
      const { at: rim } = onMass(mass, turn, y);
      clumps.push(middle.clone().lerp(rim, 0.76 + random() * 0.08));
      const end = middle.clone().lerp(rim, 0.76);
      const trunk = trunksAt.reduce((a, b) => (Math.cos(a.turn - turn) >= Math.cos(b.turn - turn) ? a : b));
      const reach = Math.hypot(end.x, end.z);
      const t = Math.min(0.94, Math.max(mass.from * 0.92, end.y - reach * (0.95 - 0.6 * layers) - 0.05 * tall) / trunk.top);
      const start = trunk.axis(t);
      const bow = start.clone().lerp(end, 0.5).add(v(0, reach * (0.02 + 0.22 * layers), 0));
      const w = Math.max(0.01, trunk.width(t) * 0.5);
      mesh.tube([start, bow, end], [w, w * 0.66, w * 0.34], 3, (k) => (k ? thin : wood));
      for (let j = 0; j < 3; j++) {
        const from = j ? bow.clone().lerp(end, j * 0.35) : end;
        const to = middle.clone().lerp(onMass(mass, turn + (j ? (j - 1.5) * 1.1 : random() * 0.3), Math.max(-0.92, Math.min(0.99, y + (random() - 0.4) * 0.3 * (1 - layers)))).at, 0.9 + random() * 0.06);
        mesh.tube([from, to], [w * 0.34, w * 0.12], 3, () => thin);
        for (const k of [0.3, 0.65, 1]) twigsFrom.push({ at: from.clone().lerp(to, k), out: to.clone().sub(from).normalize() });
      }
    }

    const young = bronze ? mix(d.summerLeaf, tone("#96402c"), 0.78) : d.leaf;
    if (d.bare) {
      const long = Math.min(0.9, tall * 0.13);
      const n = twigsFrom.length * 2;
      for (let i = 0; i < n; i++) {
        const { at, out } = twigsFrom[i >> 1]!;
        const way = out.clone().applyAxisAngle(UP, (random() - 0.5) * 2.2).add(v(0, (0.2 + random() * 0.7) * (1 - 0.6 * layers), 0)).normalize();
        const twig = mesh.blade(at, way, long * (0.6 + random() * 0.6), 0.012 + long * 0.018, 0.25, 2, thin);
        if (d.sprouting && i % 2) mesh.card(twig.end, dir(i, 0.3), UP, long * 0.4, long * 0.4, leafPicture(lobes, pleated), bright(young, 1.2));
      }
      return;
    }

    const n = some(d, foliage);
    const fresh = !d.autumn && !d.leaf.equals(d.summerLeaf);
    const green = bronze && fresh ? young : d.leaf;
    const round = 0.3 * Math.min(radius, tall * 0.5) + leafSize * 0.12;
    for (let i = 0; i < n; i++) {
      const k = i % clumps.length;
      const clump = clumps[k]!;
      const y = evenly(Math.floor(i / clumps.length), Math.ceil(n / clumps.length), -0.75);
      const way = dir(i * GOLDEN + random(), Math.asin(y));
      const size = round * (0.85 + ((k * 7) % 5) * 0.09);
      const at = clump.clone().add(v(way.x * size, way.y * size * (1 - 0.72 * layers), way.z * size));
      const shade = 0.72 + 0.32 * (y + 0.75) + random() * 0.3;
      const outside = clump.clone().sub(middle).normalize();
      const out = way.clone().lerp(outside, 0.45).lerp(UP, layers * 0.45).normalize();
      if (d.bloom && random() < blossom) {
        mesh.foliage = 0.6;
        for (const aside of [-1, 1]) bunch(d, at.clone().add(dir(random() * TURN, random() * aside).multiplyScalar(leafSize * 0.3)), out, leafSize * (0.6 + random() * 0.3), starry ? "starry-blossom" : "blossom", bright(d.bloom, shade * 1.05), { lift: 0.5 });
        mesh.foliage = 1;
      } else bunch(d, at, out, leafSize * (0.8 + random() * 0.45), leafPicture(lobes, pleated), bright(green, shade), { bend: i % 2 ? 0.15 : 0, lift: 0.5, askew: 1.5 });
    }
    if (d.bloom || !fruits) return;
    mesh.foliage = 0;
    const size = d.autumn ? 0.062 : 0.05;
    const ripe = d.autumn ? tone(fruit) : mix(tone(fruit), tone("#b9cc52"), 0.8);
    const crop = some(d, fruits);
    for (let i = 0; i < crop; i++) {
      const clump = clumps[(i * 5) % clumps.length]!;
      const out = clump.clone().sub(middle).setY(0).normalize().applyAxisAngle(UP, (random() - 0.5) * 1.6);
      mesh.lump(clump.clone().addScaledVector(out, round * 1.12).add(v(0, (random() - 0.6) * round, 0)), size, 0, bright(ripe, 0.85), bright(ripe, 1.2), i);
    }
  },

  "clipped-evergreen"(d: Drawn, { flatness, sprigs, leafSize }: SettingsOf<"clipped-evergreen">) {
    const { random, radius, height } = d;
    const mass: Mass = { from: 0, to: height * 0.97, reach: radius * 0.96, widest: 0.46, square: 2.3 + flatness * 6 };
    body(d, mass, 0.96, 9, 6, 1);
    const n = some(d, sprigs);
    for (let i = 0; i < n; i++) {
      const p = onMass(mass, i * GOLDEN, evenly(i, n, -0.9));
      bunch(d, p.at.multiplyScalar(0.94 + random() * 0.04), p.out, leafSize * (0.85 + random() * 0.4), "small-leaves", bright(d.leaf, 0.95 + random() * 0.55), { lift: 0.45 });
    }
  },

  conifer(d: Drawn, { taper, sprays, spraySize, scales, loose, berries, winterBronze }: SettingsOf<"conifer">) {
    const { mesh, random, radius, height } = d;
    const green = d.winter && winterBronze ? mix(d.leaf, tone("#7d6a35"), 0.22) : d.leaf;
    const mass: Mass = { from: 0, to: height * 0.95, reach: radius * 0.95, widest: 0.24 + 0.2 * (1 - taper), square: 2.4, taper: taper * 0.86 };
    body({ ...d, leaf: green }, mass, 0.9 - loose * 0.08, 7, 7, 0.75);
    const n = some(d, sprays);
    for (let i = 0; i < n; i++) {
      const p = onMass(mass, i * GOLDEN + random() * 0.3, evenly(i, n, -0.95));
      const size = spraySize * (0.8 + random() * 0.4) * (1 - 0.5 * taper * (p.at.y / height) ** 2);
      const at = p.at.multiplyScalar(1 - loose * 0.22 * random());
      const colour = bright(green, 0.85 + random() * 0.55);
      if (scales && i < 4) mesh.card(v(0, height * 0.9 - size * 0.6, 0), dir((i * Math.PI) / 4, 0), UP, size * 0.6, size * 1.1, "scale-spray", colour);
      else if (scales) bunch(d, at, p.out, size, "scale-spray", colour, { lift: 0.55, askew: 1.7 });
      else {
        const way = p.out.clone().add(v(0, 1.1, 0)).applyAxisAngle(UP, (random() - 0.5) * 0.9).normalize();
        mesh.sheet(at.addScaledVector(way, -0.6 * size), way, { length: size, width: size * 0.85, picture: "needle-spray", low: bright(colour, 0.75), high: bright(colour, 1.5), droop: 0.35, roll: (random() - 0.5) * 1.5 });
      }
    }
    if (!berries || !d.autumn) return;
    mesh.foliage = 0;
    for (let i = 0; i < berries; i++) {
      const p = onMass(mass, i * GOLDEN + 0.6, evenly(i, berries, -0.7) * 0.8);
      mesh.bead(p.at, 0.014, tone("#c62a20"));
    }
  },

  "mountain-pine"(d: Drawn, { shoots, shootSize, cones }: SettingsOf<"mountain-pine">) {
    const { mesh, random, radius, height } = d;
    const bark = tone("#6f6257");
    body({ ...d }, { from: 0, to: height * 0.76, reach: radius * 0.74, widest: 0.35, square: 2.2 }, 0.95, 7, 3, 0.55);
    mesh.foliage = 0.5;
    const wood = 7;
    for (let i = 0; i < wood; i++) {
      const k = outward(i, wood);
      const out = dir(i * GOLDEN + d.seed, 0);
      const high = height * (0.66 - 0.32 * k * k);
      mesh.tube([out.clone().multiplyScalar(radius * 0.08), out.clone().multiplyScalar(radius * 0.6 * k).setY(high * 0.3), out.clone().multiplyScalar(radius * 0.8 * k).setY(high)], [0.035, 0.026, 0.012], 3, () => bark);
    }
    mesh.foliage = 1;
    const mass: Mass = { from: 0, to: height * 0.86, reach: radius * 0.86, widest: 0.32, square: 2.3 };
    const n = some(d, shoots);
    for (let i = 0; i < n; i++) {
      const p = onMass(mass, i * GOLDEN + random() * 0.4, evenly(i, n, -0.75));
      const size = shootSize * (0.75 + random() * 0.45);
      const way = p.out.clone().multiplyScalar(0.75).add(v(0, 0.85, 0)).normalize();
      const foot = p.at.multiplyScalar(0.82 + random() * 0.18).addScaledVector(way, -size * 0.35);
      const colour = bright(d.leaf, 0.85 + random() * 0.55);
      const side = upAlong(way).applyAxisAngle(way, random() * TURN);
      for (const a of [0, Math.PI / 2]) mesh.card(foot, side.clone().applyAxisAngle(way, a), way, size, size, "needles", colour);
      if (i % 5 || i / 5 >= cones) continue;
      mesh.foliage = 0;
      mesh.bead(foot.clone().addScaledVector(way, size * 0.35).addScaledVector(side, 0.05), 0.035, tone("#5a3d28"));
      mesh.foliage = 1;
    }
  },

  "trailing-evergreen"(d: Drawn, { sprigs, shoots, leafSize }: SettingsOf<"trailing-evergreen">) {
    const { mesh, random, radius, height } = d;
    const mass: Mass = { from: 0, to: height * 0.84, reach: radius * 0.8, widest: 0.2, square: 2.2 };
    body(d, mass, 0.82, 8, 3, 0.7);
    const n = some(d, sprigs);
    for (let i = 0; i < n; i++) {
      const p = onMass(mass, i * GOLDEN + random() * 0.4, evenly(i, n, -0.6));
      bunch(d, p.at.multiplyScalar(0.92 + random() * 0.14), p.out, leafSize * (0.8 + random() * 0.4), "oval-leaves", bright(d.leaf, 0.75 + random() * 0.55), { lift: 0.5, askew: 1.8 });
    }
    const trailing = some(d, shoots);
    for (let i = 0; i < trailing; i++) {
      const turn = i * GOLDEN + random();
      const up = i % 3 === 0;
      const at = dir(turn, 0).multiplyScalar(radius * (up ? 0.3 : 0.62)).setY(height * (up ? 0.66 : 0.3));
      const long = up ? height * 0.36 : radius * 0.38;
      for (const roll of [-0.5, 0.5]) mesh.sheet(at, dir(turn, up ? 1.2 : 0.35), { length: long, width: leafSize * 0.8, picture: "oval-leaves", low: bright(d.leaf, 0.9), high: bright(d.leaf, 1.3), droop: up ? 0.2 : 0.7, roll, segments: 2 });
    }
  },
};
