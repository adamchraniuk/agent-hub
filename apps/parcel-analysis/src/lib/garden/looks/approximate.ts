import type { Form } from "../catalogue";
import { bright, dir, mix, tone, TURN, UP, v, WHITE } from "./mesh";
import { type Drawn, onDome, some, spread, steep, stems, treeFrame, TWIG, twigs, upAlong } from "./parts";
import { BUILDERS } from "./shapes";

/** Flowers are few and simple: they give the colour and do not pretend to be those of the Species. */
function flowers(d: Drawn, n: number, reach: number, high: number, size: number) {
  if (!d.bloom) return;
  d.mesh.foliage = 0;
  for (let i = 0; i < n; i++) {
    const p = onDome(d, i, n, reach, high, 0.25);
    const out = steep(p.out);
    const up = upAlong(out);
    d.mesh.card(p.at.addScaledVector(up, -size / 2), out, up, size, size, "simple-flower", bright(d.bloom, 1.1 + d.random() * 0.2), { fold: 0.15 });
  }
  d.mesh.foliage = 1;
}

function mound(d: Drawn, sprigs: number) {
  const { mesh, random, radius, height } = d;
  const size = Math.min(0.55, 0.55 * Math.max(radius, height * 0.4));
  for (let i = 0; i < sprigs; i++) {
    const p = onDome(d, i, sprigs, radius * 0.92, height * 0.9, 0.02);
    if (i % 3 === 0) p.at.multiplyScalar(0.6);
    mesh.card(p.at.addScaledVector(p.out, -0.4 * size), steep(p.out).applyAxisAngle(UP, (random() - 0.5) * 1.6), UP, size, size, "sprig", bright(d.leaf, 0.9 + random() * 0.45), { bend: 0.15 });
  }
}

/** The general shape of a Form, for a Species without a Look of its own and for a Plant that nobody knows. */
export const APPROXIMATE: Record<Form, (d: Drawn) => void> = {
  tree(d) {
    const { mesh, random, radius, height } = d;
    const { ends } = treeFrame(d, { bark: tone("#7a6350"), twig: TWIG, thick: 0.014 * height + 0.02, branches: 20, firstBranch: 0.28, rise: 0.75, crown: (t) => Math.sin(Math.PI * (0.22 + 0.72 * t)) });
    const size = Math.min(1.1, 0.24 * (radius + height * 0.25));
    if (d.bare) {
      const n = some(d, 300);
      for (let i = 0; i < n; i++) {
        const e = spread(ends, i, n);
        const twig = mesh.blade(e.at, e.out.clone().applyAxisAngle(UP, (random() - 0.5) * 2.6).add(v(0, 0.5 + random() * 0.6, 0)).normalize(), size * (0.6 + random() * 0.5), size * 0.035, 0.3, 2, TWIG);
        if (d.sprouting && i % 2) mesh.card(twig.end, dir(i, 0.3), UP, size * 0.3, size * 0.3, "sprig", bright(d.leaf, 1.2));
      }
      return;
    }
    const n = some(d, 430);
    for (let i = 0; i < n; i++) {
      const e = spread(ends, i, n);
      const out = dir(random() * TURN, (random() - 0.3) * 1.2);
      const blossom = d.bloom && i % 3 !== 0;
      if (blossom) mesh.foliage = 0.6;
      mesh.card(e.at.clone().addScaledVector(out, size * 0.45 * random()).add(v(0, -size * 0.3, 0)), out, UP, size, size, blossom ? "simple-flower" : "sprig", blossom ? bright(d.bloom!, 0.95 + random() * 0.25) : bright(d.leaf, 0.95 + random() * 0.4), { bend: 0.15 });
      mesh.foliage = 1;
    }
  },
  shrub(d) {
    const wood = d.bare ? tone("#7d6a55") : bright(d.leaf, 0.6);
    const all = stems(d, some(d, d.bare ? 13 : 5), d.radius * (d.bare ? 0.85 : 0.6), d.height * (d.bare ? 0.9 : 0.6), 0.01, wood, 0.06);
    if (d.bare) return twigs(d, all, Math.min(0.3, d.radius * 0.45), wood, 0.06);
    mound(d, some(d, 110));
    flowers(d, some(d, 30), d.radius * 0.95, d.height * 0.95, Math.min(0.1, d.radius * 0.28));
  },
  perennial(d) {
    mound(d, 70);
    flowers(d, 22, d.radius * 0.85, d.height * 1.05, Math.min(0.09, d.radius * 0.4));
  },
  grass(d) {
    BUILDERS.tuft({ ...d, flower: mix(d.flower, WHITE, 0.1) }, { blades: 50, bladeWidth: Math.min(0.02, d.radius * 0.06), arch: 0.4, plumes: d.flower.equals(d.summerLeaf) ? 0 : 9, plumeLength: Math.min(0.25, d.height * 0.2), plumeWidth: 0.6, bristles: false, open: 0, leafy: 1 });
  },
};
