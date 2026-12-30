import * as THREE from "three";
import { mix, type Random, random, tone, TURN, WHITE } from "@/lib/garden/looks/mesh";
import { COLUMNS, type Picture, PICTURES, ROWS } from "@/lib/garden/looks/pictures";

const SIZE = 512;
type G = CanvasRenderingContext2D;
type Point = [number, number];
const grey = (k: number) => `rgb(${k | 0},${k | 0},${k | 0})`;

function leaf(g: G, x: number, y: number, turn: number, length: number, width: number, fill: string, vein: string, belly = 0.35) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(length * belly, -width * 0.72, length * 0.75, -width * 0.5, length, 0);
  g.bezierCurveTo(length * 0.75, width * 0.5, length * belly, width * 0.72, 0, 0);
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = vein;
  g.lineWidth = Math.max(1, width * 0.05);
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(length * 0.9, 0);
  g.stroke();
  g.restore();
}

function floret(g: G, x: number, y: number, size: number, turn: number, light: number) {
  const s = size / 100;
  for (let q = 0; q < 4; q++) {
    g.save();
    g.translate(x, y);
    g.rotate(turn + (q * Math.PI) / 2);
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(25 * s, -62 * s, 98 * s, -58 * s, 99 * s, 0);
    g.bezierCurveTo(98 * s, 58 * s, 25 * s, 62 * s, 0, 0);
    const shade = g.createLinearGradient(0, 0, 100 * s, 0);
    shade.addColorStop(0, grey(light * 0.72));
    shade.addColorStop(0.55, grey(light));
    g.fillStyle = shade;
    g.fill();
    g.lineWidth = Math.max(1.6, 3 * s);
    g.strokeStyle = "rgba(40,45,95,.5)";
    g.stroke();
    g.restore();
  }
  g.fillStyle = "rgb(255,250,205)";
  g.beginPath();
  g.arc(x, y, size * 0.11, 0, TURN);
  g.fill();
}

function inside(g: G, path: () => void, fill: string, draw: () => void) {
  path();
  g.fillStyle = fill;
  g.fill();
  g.save();
  path();
  g.clip();
  draw();
  g.restore();
}
function line(g: G, width: number, colour: string, path: () => void) {
  g.lineWidth = width;
  g.strokeStyle = colour;
  g.beginPath();
  path();
  g.stroke();
}
const BOTH = [-1, 1] as const;

/** A leaf cut into pointed or blunt lobes, which spread from the end of its stalk. */
function lobed(g: G, x: number, y: number, turn: number, size: number, lobes: number, pointed: boolean, light: number) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  const tips = Array.from({ length: lobes }, (_, i) => { const k = i - (lobes - 1) / 2; return { a: k * (pointed ? 0.62 : 0.72), long: size * (1 - Math.abs(k) * (pointed ? 0.14 : 0.2)) }; });
  g.fillStyle = grey(light);
  for (const { a, long } of tips) {
    const wide = pointed ? size * 0.17 : size * 0.3;
    const at = (far: number, aside: number): Point => [Math.cos(a) * far - Math.sin(a) * aside, Math.sin(a) * far + Math.cos(a) * aside];
    g.beginPath();
    g.moveTo(0, 0);
    if (pointed) { g.quadraticCurveTo(...at(long * 0.55, wide * 1.5), ...at(long, 0)); g.quadraticCurveTo(...at(long * 0.55, -wide * 1.5), 0, 0); }
    else for (const p of [at(long * 0.55, wide * 0.7), at(long * 0.86, wide * 0.75), at(long, 0), at(long * 0.86, -wide * 0.75), at(long * 0.55, -wide * 0.7)]) g.lineTo(...p);
    g.fill();
  }
  for (const { a, long } of tips) line(g, Math.max(1.5, size * 0.025), "rgba(255,255,235,.45)", () => { g.moveTo(0, 0); g.lineTo(Math.cos(a) * long * 0.85, Math.sin(a) * long * 0.85); });
  g.restore();
}

/** Twigs that spread from the bottom of the picture, with a place on both sides of each for a leaf. */
function branched(g: G, r: Random, twigs: number, places: number, wide: number, draw: (x: number, y: number, turn: number) => void) {
  for (let s = 0; s < twigs; s++) {
    const k = twigs > 1 ? (s / (twigs - 1)) * 2 - 1 : 0;
    const a = -Math.PI / 2 + k * wide;
    const length = 400 - Math.abs(k) * 90 + r() * 40;
    const along = (t: number): Point => [256 + Math.cos(a) * length * t, 500 + Math.sin(a) * length * t];
    line(g, 5, grey(115), () => { g.moveTo(256, 508); g.lineTo(...along(1)); });
    for (let i = 0; i < places; i++) for (const q of BOTH) draw(...along(0.3 + (0.68 * i) / places + r() * 0.04), a + q * (0.7 + r() * 0.5));
    draw(...along(0.96), a);
  }
}

function blossoms(g: G, r: Random, count: number, size: number, narrow: number) {
  for (let i = 0; i < count; i++) {
    const k = Math.sqrt((count - i - 0.5) / count) * 200;
    const [x, y, turn, light] = [256 + Math.cos(i * 2.39996) * k * (0.85 + r() * 0.3), 256 + Math.sin(i * 2.39996) * k * (0.85 + r() * 0.3), r() * TURN, 212 + r() * 43];
    for (let q = 0; q < 5; q++) leaf(g, x, y, turn + (q * TURN) / 5, size, size * narrow, grey(light - (q % 2) * 14), "rgba(120,90,100,.18)", 0.6);
    g.fillStyle = "rgb(214,196,120)";
    g.beginPath();
    g.arc(x, y, size * 0.17, 0, TURN);
    g.fill();
  }
}

/** One leaf from its edge, given as part of the length and of half the width. */
function cutLeaf(g: G, x: number, y: number, turn: number, length: number, width: number, edge: Point[], fill: string, veins: (at: (k: number, w: number) => Point) => void) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.beginPath();
  g.moveTo(0, 0);
  for (const q of BOTH) for (const [k, w] of q < 0 ? edge : edge.toReversed()) g.lineTo(k * length, (q * w * width) / 2);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  veins((k, w) => [k * length, (w * width) / 2]);
  g.restore();
}
const rib = (g: G, width: number, colour: string, from: Point, to: Point, bend = 0) => line(g, width, colour, () => { g.moveTo(...from); g.quadraticCurveTo((from[0] + to[0]) / 2 + bend, (from[1] + to[1]) / 2, ...to); });
const SAW: Point[] = Array.from({ length: 9 }, (_, i): Point[] => { const t = (i + 1) / 10; const w = Math.sin(Math.PI * t ** 0.75) ** 0.8; return [[t - 0.02, w * 1.08], [t + 0.01, w * 0.86]]; }).flat().concat([[1, 0]]);
const HEART: Point[] = [[-0.09, 0.3], [-0.08, 0.6], [0.02, 0.88], [0.16, 1], [0.34, 0.95], [0.52, 0.74], [0.7, 0.44], [0.86, 0.16], [1, 0]];
const LOBES: Point[] = [[0.06, 0.3], [0.2, 0.62], [0.32, 0.98], [0.42, 0.86], [0.5, 0.92], [0.54, 0.6], [0.52, 0.42], [0.64, 0.5], [0.72, 0.34], [0.84, 0.32], [1, 0]];
const POINTED: Point[] = [[0.06, 0.42], [0.18, 0.8], [0.34, 1], [0.52, 0.95], [0.7, 0.66], [0.86, 0.26], [1, 0]];

/** Three shoots with leaves on both sides, the way most shrubs carry them. */
function shoots(g: G, r: Random, pairs: number, draw: (x: number, y: number, turn: number, light: number, size: number) => void, count = 3) {
  for (let s = 0; s < count; s++) {
    const o = s - (count - 1) / 2;
    const a = -Math.PI / 2 + o * 0.62;
    const length = 330 - Math.abs(o) * 40;
    const along = (k: number): Point => [256 + Math.cos(a) * length * k, 508 + Math.sin(a) * length * k];
    line(g, 7, grey(110), () => { g.moveTo(256, 510); g.lineTo(...along(1)); });
    for (let p = 0; p < pairs; p++) for (const q of BOTH) draw(...along(0.42 + (0.5 * p) / pairs), a + q * (1.15 - p * 0.12), 150 + r() * 85, 1 - p * 0.08);
    draw(...along(0.96), a, 195 + r() * 60, 0.92);
  }
}
/** Thin branches that fan out from the bottom of the picture to its whole width. */
function spray(g: G, r: Random, count: number, wood: string, draw: (x: number, y: number, turn: number, t: number) => void, steps: number) {
  for (let s = 0; s < count; s++) {
    const k = count > 1 ? (s / (count - 1)) * 2 - 1 : 0;
    const [x0, x1, top] = [256 + k * 60, 256 + k * 205 + (r() - 0.5) * 40, 25 + Math.abs(k) * 60 + r() * 90];
    const bow = (r() - 0.5) * 50;
    const at = (t: number): Point => [x0 + (x1 - x0) * t ** 1.4 + bow * Math.sin(Math.PI * t), 512 + (top - 512) * t];
    line(g, 5, wood, () => { g.moveTo(...at(0)); for (let t = 0.1; t < 1.01; t += 0.1) g.lineTo(...at(t)); });
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const [[x, y], [x2, y2]] = [at(t), at(t + 0.03)];
      draw(x, y, Math.atan2(y2 - y, x2 - x), t);
    }
  }
}
/** A long smooth leaf with a shine along it. */
function leathery(g: G, x: number, y: number, turn: number, length: number, width: number, light: number) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  for (const [k, across, shade] of [[1, 1, light * 0.78], [0.8, 0.34, light]] as const) {
    g.fillStyle = grey(shade);
    g.beginPath();
    g.ellipse(length * 0.5, (across < 1 ? -0.22 : 0) * width, (length / 2) * k, (width / 2) * across, 0, 0, TURN);
    g.fill();
  }
  rib(g, 4, "rgba(255,255,215,.9)", [0, 0], [length * 0.95, 0]);
  g.restore();
}
/** A tight bunch of tiny flowers with a dark ground between them. */
function bunch(g: G, r: Random, n: number, size: number, place: (k: number) => Point, petals: number) {
  for (let i = 0; i < n; i++) {
    const [x, y] = place((i + 0.5) / n);
    const light = 175 + (i / n) * 60 + r() * 20;
    const turn = r() * TURN;
    g.fillStyle = grey(light * 0.62);
    g.beginPath();
    g.arc(x, y, size * 1.12, 0, TURN);
    g.fill();
    for (let p = 0; p < petals; p++) {
      const a = turn + (p / petals) * TURN;
      g.fillStyle = grey(light);
      g.beginPath();
      g.ellipse(x + Math.cos(a) * size * 0.55, y + Math.sin(a) * size * 0.55, size * 0.52, size * 0.4, a, 0, TURN);
      g.fill();
    }
  }
}

const DRAW: Record<Picture, (g: G, r: Random) => void> = {
  white(g) {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, SIZE, SIZE);
  },
  birch(g, r) {
    for (let s = 0; s < 8; s++) {
      const k = (s - 3.5) / 3.5;
      let [x, y, a] = [256 + k * 34, 4 + Math.abs(k) * 20, Math.PI / 2 - k * 1.15];
      const steps = 13 + r() * 16;
      for (let i = 0; i < steps && y < 480; i++) {
        const [x0, y0] = [x, y];
        x += Math.cos(a) * 17;
        y += Math.sin(a) * 17;
        a += (Math.PI / 2 - a) * 0.13 + (r() - 0.5) * 0.12;
        line(g, 3, "#6b5548", () => { g.moveTo(x0, y0); g.lineTo(x, y); });
        for (const q of BOTH) if (r() > 0.45) leaf(g, x, y, a + q * (0.5 + r() * 0.8), 27 + r() * 13, 25, grey(160 + r() * 95), "rgba(90,90,60,.4)", 0.2);
      }
    }
  },
  fountain(g, r) {
    for (let i = 0; i < 13; i++) {
      const k = ((i + 0.5) / 13 - 0.5) * 2;
      const [x0, x1, top, w] = [256 + k * 70 + (r() - 0.5) * 30, 256 + k * 225 + (r() - 0.5) * 40, 6 + r() * 170, 17 + r() * 9];
      const middle = (x0 + x1) / 2 - k * 40;
      const light = 150 + r() * 70;
      const shade = g.createLinearGradient(0, 512, 0, top);
      shade.addColorStop(0, grey(light * 0.8));
      shade.addColorStop(1, grey(light + 35));
      g.fillStyle = shade;
      g.beginPath();
      g.moveTo(x0 - w / 2, 512);
      g.quadraticCurveTo(middle - w * 0.7, 250, x1, top);
      g.quadraticCurveTo(middle + w * 0.7, 250, x0 + w / 2, 512);
      g.fill();
      line(g, 4, "rgba(255,255,255,.8)", () => { g.moveTo(x0, 512); g.quadraticCurveTo(middle, 250, x1, top); });
    }
  },
  hair(g, r) {
    for (let i = 0; i < 24; i++) {
      const k = ((i + 0.5) / 24 - 0.5) * 2;
      const [x0, x1, top] = [256 + k * 40 + (r() - 0.5) * 20, 256 + k * 235 + (r() - 0.5) * 30, 6 + r() * 230];
      line(g, 8, grey(150 + r() * 105), () => { g.moveTo(x0, 512); g.quadraticCurveTo((x0 + x1) / 2 - k * 45, 250, x1, top); });
    }
  },
  blade(g) {
    const shade = g.createLinearGradient(40, 0, 472, 0);
    for (const [at, colour] of [[0, grey(150)], [0.38, grey(205)], [0.44, "#fff"], [0.56, "#fff"], [0.62, grey(205)], [1, grey(150)]] as const) shade.addColorStop(at, colour);
    g.fillStyle = shade;
    g.beginPath();
    g.moveTo(130, 512);
    g.bezierCurveTo(20, 330, 60, 130, 250, 0);
    g.lineTo(262, 0);
    g.bezierCurveTo(452, 130, 492, 330, 382, 512);
    g.fill();
  },
  "rose-leaf"(g, r) {
    const vein = "rgba(255,255,255,.5)";
    for (let s = 0; s < 5; s++) {
      const a = -Math.PI / 2 + (s - 2) * 0.62;
      const length = 190 + r() * 60;
      const [x, y] = [256 + (s - 2) * 14, 470 - Math.abs(s - 2) * 20];
      const along = (k: number): Point => [x + Math.cos(a) * length * k, y + Math.sin(a) * length * k];
      line(g, 6, "#7c8f57", () => { g.moveTo(256, 508); g.lineTo(x, y); g.lineTo(...along(1)); });
      for (const k of [0.35, 0.68]) for (const q of BOTH) leaf(g, ...along(k), a + q * 1.05, 92, 66, grey(140 + r() * 110), vein);
      leaf(g, ...along(0.95), a, 108, 78, grey(170 + r() * 80), vein);
    }
  },
  rose(g, r) {
    const deep = tone("#ffa9c4");
    for (const [n, k, w] of [[7, 135, 105], [6, 95, 88], [5, 58, 66], [4, 30, 44]] as const) for (let i = 0; i < n; i++) {
      const a = (i / n) * TURN + k;
      const shade = g.createRadialGradient(256, 256, k * 0.4, 256, 256, k + w);
      for (const [at, light, pale] of [[0, 0.42, 0], [0.7, 0.72, 0.35], [1, 1, 1]] as const) shade.addColorStop(at, `#${mix(deep, WHITE, pale).multiplyScalar(light).getHexString()}`);
      g.fillStyle = shade;
      g.strokeStyle = "rgba(120,40,70,.4)";
      g.lineWidth = 4;
      g.beginPath();
      g.ellipse(256 + Math.cos(a) * k, 256 + Math.sin(a) * k, w, w * 1.05, a, 0, TURN);
      g.fill();
      g.stroke();
    }
    for (let i = 0; i < 22; i++) {
      g.fillStyle = i % 3 ? "#ffd95a" : "#e0a030";
      g.beginPath();
      g.arc(256 + (r() - 0.5) * 62, 256 + (r() - 0.5) * 62, 8, 0, TURN);
      g.fill();
    }
  },
  plume(g, r) {
    for (let i = 0; i < 30; i++) {
      const q = (i / 29 - 0.5) * 2;
      const [x0, y0, x1, y1] = [256, 500 - r() * 170, 256 + q * (150 + r() * 50) + 60, 40 + Math.abs(q) * 150 + r() * 60];
      for (let t = 0; t < 1; t += 0.018) {
        g.fillStyle = grey(185 + r() * 70);
        g.beginPath();
        g.ellipse(x0 + (x1 - x0) * t ** 1.5 + (r() - 0.5) * 9, y0 + (y1 - y0) * t, 3.2, 8, q * 0.6, 0, TURN);
        g.fill();
      }
    }
    line(g, 6, grey(150), () => { g.moveTo(256, 512); g.lineTo(262, 260); });
  },
  heart(g) {
    const half = (q: number) => { g.bezierCurveTo(256 + q * 40, 520, 256 + q * 250, 540, 256 + q * 251, 300); g.bezierCurveTo(256 + q * 251, 120, 256 + q * 95, 62, 256, 4); };
    const path = () => {
      for (const q of BOTH) { g[q < 0 ? "beginPath" : "closePath"](); g.moveTo(256, 446); half(q); }
      g.closePath();
    };
    inside(g, path, grey(200), () => {
      g.lineCap = "round";
      for (let i = 8; i >= 0; i--) for (const q of BOTH) {
        const w = i * 31;
        const rib = (o: number) => () => { g.moveTo(256 + q * (3 + o), 444); g.bezierCurveTo(256 + q * (w * 1.25 + o), 444 + w * 0.35, 256 + q * (w * 1.45 + o), 150, 256 + q * w * 0.05, 8); };
        line(g, 15, "rgba(35,62,55,.13)", rib(0));
        line(g, 6, "rgba(255,255,255,.2)", rib(13));
      }
      line(g, 10, "rgba(255,255,255,.7)", () => { g.moveTo(256, 446); g.lineTo(256, 16); });
    });
  },
  toothed(g) {
    const wide = (t: number) => 215 * Math.sin(Math.PI * t ** 0.78) ** 0.75;
    const path = () => {
      g.beginPath();
      g.moveTo(256, 508);
      for (const q of BOTH) {
        const edge = Array.from({ length: 15 }, (_, i): Point[] => { const t = (i + 1) / 15; return i === 14 ? [[256, 6]] : [[256 + q * (wide(t - 0.012) + 15), 500 - (t + 0.012) * 486], [256 + q * (wide(t) - 7), 500 - (t + 0.006) * 486]]; }).flat();
        for (const p of q < 0 ? edge : edge.toReversed()) g.lineTo(...p);
      }
      g.closePath();
    };
    inside(g, path, grey(190), () => {
      for (let i = 0; i < 8; i++) for (const q of BOTH) {
        const y = 455 - i * 55;
        const vein = (o: number) => () => { g.moveTo(256, y + o); g.quadraticCurveTo(256 + q * 125, y - 30 + o, 256 + q * 225, y - 140 + o); };
        line(g, 20, "rgba(25,50,20,.3)", vein(16));
        line(g, 7, "rgba(255,255,235,.75)", vein(0));
      }
      line(g, 13, "rgba(255,255,235,.9)", () => { g.moveTo(256, 512); g.lineTo(256, 12); });
    });
  },
  head(g, r) {
    g.fillStyle = grey(120);
    g.beginPath();
    g.arc(256, 256, 226, 0, TURN);
    g.fill();
    for (let i = 0; i < 92; i++) {
      const k = Math.sqrt((91.5 - i) / 92) * 224;
      const a = i * 2.39996;
      floret(g, 256 + Math.cos(a) * k, 256 + Math.sin(a) * k, 30, r() * 2, 205 + r() * 50);
    }
  },
  floret(g) { floret(g, 256, 256, 235, Math.PI / 4, 240); },
  sprig(g, r) {
    for (let s = 0; s < 5; s++) {
      const a = -Math.PI / 2 + (s - 2) * 0.55;
      const length = 330 + r() * 90 - Math.abs(s - 2) * 40;
      const along = (k: number): Point => [256 + Math.cos(a) * length * k, 505 + Math.sin(a) * length * k];
      line(g, 6, grey(120), () => { g.moveTo(256, 510); g.lineTo(...along(1)); });
      for (const k of [0.4, 0.62, 0.84]) for (const q of BOTH) leaf(g, ...along(k), a + q * 0.95, 98 + r() * 20, 62, grey(145 + r() * 105), "rgba(255,255,255,.4)");
      leaf(g, ...along(0.95), a, 80, 60, grey(180 + r() * 70), "rgba(255,255,255,.4)");
    }
  },
  "simple-flower"(g) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TURN;
      const shade = g.createRadialGradient(256, 256, 20, 256, 256, 245);
      shade.addColorStop(0, grey(170));
      shade.addColorStop(1, grey(250));
      g.fillStyle = shade;
      g.strokeStyle = "rgba(60,50,60,.35)";
      g.lineWidth = 4;
      g.beginPath();
      g.ellipse(256 + Math.cos(a) * 140, 256 + Math.sin(a) * 140, 108, 78, a, 0, TURN);
      g.fill();
      g.stroke();
    }
    g.fillStyle = "rgb(255,236,150)";
    g.beginPath();
    g.arc(256, 256, 46, 0, TURN);
    g.fill();
  },
  "maple-leaves"(g, r) { branched(g, r, 5, 3, 1.05, (x, y, a) => lobed(g, x, y, a, 66 + r() * 22, 5, false, 150 + r() * 105)); },
  "palm-leaves"(g, r) { branched(g, r, 5, 3, 1.1, (x, y, a) => lobed(g, x, y, a, 84 + r() * 26, 7, true, 150 + r() * 105)); },
  "pleated-leaves"(g, r) {
    branched(g, r, 4, 4, 0.95, (x, y, a) => {
      const [length, width] = [84 + r() * 16, 52];
      leaf(g, x, y, a, length, width, grey(165 + r() * 80), "rgba(255,255,235,.7)", 0.3);
      g.save();
      g.translate(x, y);
      g.rotate(a);
      for (let i = 1; i < 7; i++) for (const q of BOTH) line(g, 2.5, "rgba(20,40,15,.3)", () => { g.moveTo(length * (i / 8), 0); g.lineTo(length * (i / 8 + 0.14), q * width * 0.34 * Math.sin((Math.PI * (i + 1)) / 8.5)); });
      g.restore();
    });
  },
  blossom(g, r) { blossoms(g, r, 24, 44, 0.95); },
  "starry-blossom"(g, r) { blossoms(g, r, 24, 56, 0.42); },
  "small-leaves"(g, r) { branched(g, r, 7, 6, 1.15, (x, y, a) => leaf(g, x, y, a, 50 + r() * 10, 36, grey(150 + r() * 105), "rgba(255,255,255,.35)", 0.35)); },
  "dense-leaves"(g, r) {
    g.fillStyle = grey(70);
    g.fillRect(0, 0, SIZE, SIZE);
    for (let i = 0; i < 1500; i++) leaf(g, r() * SIZE, r() * SIZE, -Math.PI / 2 + (r() - 0.5) * 2.6, 28 + r() * 10, 20, grey(85 + (i / 1500) * 90 + r() * 75), "rgba(255,255,255,.2)");
  },
  "scale-spray"(g, r) {
    const spray = (x: number, y: number, a: number, length: number, width: number, deep: number) => {
      const steps = Math.ceil(length / 15);
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        const [px, py] = [x + Math.cos(a) * length * t, y + Math.sin(a) * length * t];
        if (deep) for (const q of BOTH) if (i > 1 && i % 4 === (q > 0 ? 0 : 2)) spray(px, py, a + q * 0.66, length * 0.5 * (1 - t * 0.72), width * 0.72, deep - 1);
        leaf(g, px, py, a, 27, width * (1.25 - t * 0.5), grey(145 + t * 60 + r() * 50), "rgba(20,45,20,.35)", 0.5);
      }
    };
    for (const k of [-1, 1, 0]) spray(256 + k * 12, 505, -Math.PI / 2 + k * 0.5, 440 - Math.abs(k) * 70, 15, 2);
  },
  "needle-spray"(g, r) {
    const shoot = (x: number, y: number, a: number, length: number) => {
      line(g, 7, grey(125), () => { g.moveTo(x, y); g.lineTo(x + Math.cos(a) * length, y + Math.sin(a) * length); });
      for (let i = 0; i < length / 9; i++) for (const q of BOTH) {
        const t = (i * 9) / length;
        leaf(g, x + Math.cos(a) * length * t, y + Math.sin(a) * length * t, a + q * (1.12 - t * 0.35), 62 * (1 - t * 0.45), 11, grey(140 + r() * 115), "rgba(255,255,255,.25)", 0.4);
      }
    };
    for (const q of BOTH) for (const [t, long] of [[0.12, 250], [0.42, 180]] as const) shoot(256, 505 - 470 * t, -Math.PI / 2 + q * 0.68, long);
    shoot(256, 508, -Math.PI / 2, 470);
  },
  needles(g, r) {
    line(g, 13, "#8a735c", () => { g.moveTo(256, 512); g.lineTo(256, 170); });
    for (let i = 0; i < 150; i++) {
      const t = i / 150;
      const a = -Math.PI / 2 + (r() - 0.5) * (2.5 - t * 1.1);
      const [x, y, long] = [256 + (r() - 0.5) * 12, 490 - t * 330, 165 + r() * 55];
      line(g, 6.5, grey(120 + t * 50 + r() * 85), () => { g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * long * 0.6, y + Math.sin(a) * long * 0.6, x + Math.cos(a) * long, y + Math.sin(a) * long - 14); });
    }
  },
  "oval-leaves"(g, r) {
    branched(g, r, 3, 3, 0.75, (x, y, a) => {
      leaf(g, x, y, a, 128 + r() * 16, 92, grey(150 + r() * 85), "rgba(255,255,220,.95)", 0.3);
      g.save();
      g.translate(x, y);
      g.rotate(a);
      for (let i = 1; i < 5; i++) for (const q of BOTH) line(g, 2.5, "rgba(255,255,220,.6)", () => { g.moveTo(22 * i, 0); g.lineTo(22 * i + 20, q * 24); });
      g.restore();
    });
  },
  "toothed-sprig"(g, r) {
    shoots(g, r, 2, (x, y, turn, light, size) => cutLeaf(g, x, y, turn, 165 * size, 96 * size, SAW, grey(light), (at) => {
      for (const k of [0.2, 0.4, 0.6]) for (const q of BOTH) rib(g, 3, "rgba(30,50,20,.3)", at(k, 0), at(k + 0.2, q * 0.75));
      rib(g, 5, "rgba(255,255,235,.6)", at(0, 0), at(0.94, 0));
    }));
  },
  "heart-sprig"(g, r) {
    shoots(g, r, 2, (x, y, turn, light, size) => cutLeaf(g, x, y, turn, 158 * size, 138 * size, HEART, grey(light), (at) => {
      for (const k of [0.08, 0.3]) for (const q of BOTH) rib(g, 3, "rgba(255,255,235,.35)", at(k * 0.5, 0), at(k + 0.3, q * 0.6));
      rib(g, 5, "rgba(255,255,235,.6)", at(0, 0), at(0.92, 0));
    }));
  },
  "lobed-sprig"(g, r) {
    shoots(g, r, 2, (x, y, turn, light, size) => cutLeaf(g, x, y, turn, 165 * size, 165 * size, LOBES, grey(light), (at) => {
      for (const q of BOTH) rib(g, 4, "rgba(255,240,235,.4)", at(0.02, 0), at(0.38, q * 0.8));
      rib(g, 5, "rgba(255,240,235,.45)", at(0, 0), at(0.92, 0));
    }));
  },
  "paired-sprig"(g, r) {
    shoots(g, r, 2, (x, y, turn, light, size) => cutLeaf(g, x, y, turn, 180 * size, 98 * size, POINTED, grey(light), (at) => {
      for (const k of [0.08, 0.24, 0.4]) for (const q of BOTH) rib(g, 4, "rgba(40,60,30,.28)", at(k, 0), at(k + 0.38, q * 0.62), 14);
      rib(g, 5, "rgba(255,255,240,.65)", at(0, 0), at(0.95, 0));
    }));
  },
  fingers(g, r) {
    shoots(g, r, 5, (x, y, turn, light, size) => {
      for (let i = 0; i < 5; i++) leaf(g, x, y, turn + (i - 2) * 0.5, 62 * size * (1 - Math.abs(i - 2) * 0.12), 14, grey(light + 15), "rgba(255,255,255,.3)");
    }, 6);
  },
  "fine-sprig"(g, r) {
    shoots(g, r, 5, (x, y, turn, light, size) => leaf(g, x, y, turn, 82 * size, 31, grey(light), "rgba(255,255,255,.35)", 0.3), 5);
  },
  saucers(g, r) {
    for (const [x, y] of [[140, 110], [390, 160], [120, 370], [370, 410]] as const) {
      const turn = r() * TURN;
      for (let i = 0; i < 5; i++) {
        const a = turn + (i / 5) * TURN;
        g.fillStyle = grey(225 + r() * 30);
        g.strokeStyle = "rgba(120,80,0,.45)";
        g.lineWidth = 3;
        g.beginPath();
        g.ellipse(x + Math.cos(a) * 50, y + Math.sin(a) * 50, 41, 39, a, 0, TURN);
        g.fill();
        g.stroke();
      }
      g.fillStyle = "#c08a2c";
      g.beginPath();
      g.arc(x, y, 19, 0, TURN);
      g.fill();
    }
  },
  panicle(g, r) {
    line(g, 12, grey(130), () => { g.moveTo(256, 512); g.lineTo(256, 80); });
    bunch(g, r, 120, 25, (k) => { const t = (k * 7.13) % 1; const h = t ** 1.35; return [256 + (r() * 2 - 1) * 205 * (1 - h) ** 0.55 * Math.min(1, 0.6 + h * 5), 470 - h * 440]; }, 4);
  },
  umbel(g, r) {
    bunch(g, r, 130, 22, (k) => { const [w, a] = [Math.sqrt(1 - k) * 155, k * 130 * 2.39996]; return [256 + Math.cos(a) * w, 256 + Math.sin(a) * w]; }, 5);
  },
  whorl(g, r) {
    for (let i = 0; i < 8; i++) leathery(g, 256, 256, (i / 8) * TURN + (r() - 0.5) * 0.25, (i % 2 ? 245 : 190) * (0.92 + r() * 0.08), 64, 165 + r() * 85);
    for (let i = 0; i < 4; i++) leathery(g, 256, 256, (i / 4) * TURN + 0.4, 110, 34, 225 + r() * 30);
  },
  "leathery-sprig"(g, r) {
    for (const [o, tall] of [[-0.62, 300], [0.62, 310], [0, 350]] as const) {
      const a = -Math.PI / 2 + o;
      const along = (k: number): Point => [256 + Math.cos(a) * tall * k, 508 + Math.sin(a) * tall * k];
      line(g, 9, grey(150), () => { g.moveTo(256, 510); g.lineTo(...along(0.9)); });
      for (let i = 0; i < 5; i++) leathery(g, ...along(0.25 + i * 0.15), a + (i % 2 ? 1 : -1) * (0.95 - i * 0.11), 175 - i * 8, 72, 160 + r() * 90);
      leathery(g, ...along(0.85), a, 165, 64, 225 + r() * 30);
    }
  },
  "leafy-spray"(g, r) {
    spray(g, r, 7, "#7d604c", (x, y, turn, t) => {
      if (t < 0.12) return;
      for (const q of BOTH) leaf(g, x, y, turn + q * (0.6 + r() * 0.5), 40 + r() * 16, 21, grey(150 + r() * 105), "rgba(255,255,255,.3)", 0.65);
    }, 19);
  },
  "blossom-spray"(g, r) {
    spray(g, r, 8, "rgba(0,0,0,0)", (x, y, _, t) => {
      if (t > 0.15) bunch(g, r, 6, 12, () => [x + (r() - 0.5) * 34 * (1.2 - t * 0.6), y + (r() - 0.5) * 26], 5);
    }, 22);
  },
  "bare-spray"(g, r) {
    spray(g, r, 9, grey(170), (x, y, turn, t) => {
      if (t > 0.2) line(g, 4, grey(150 + r() * 80), () => { const a = turn + (r() - 0.5) * 1.6; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 60 * (1.2 - t), y + Math.sin(a) * 60 * (1.2 - t)); });
    }, 9);
  },
  berries(g, r) {
    for (let i = 0; i < 5; i++) {
      const [x, y] = [90 + i * 83, 230 + r() * 170];
      line(g, 9, "#8a6a4a", () => { g.moveTo(256, 20); g.quadraticCurveTo(x, 60, x, y); });
      const shine = g.createRadialGradient(x - 14, y - 22, 5, x, y, 72);
      shine.addColorStop(0, "#fff");
      shine.addColorStop(0.35, grey(225));
      shine.addColorStop(1, grey(140));
      g.fillStyle = shine;
      g.beginPath();
      g.ellipse(x, y, 42, 66, 0, 0, TURN);
      g.fill();
    }
  },
  shoots(g, r) {
    spray(g, r, 8, grey(105), (x, y, turn) => {
      for (const q of BOTH) {
        g.fillStyle = grey(140 + r() * 115);
        g.beginPath();
        g.ellipse(x + Math.sin(turn) * q * 11, y + (r() - 0.5) * 8, 13 + r() * 4, 8, turn + q * 0.7, 0, TURN);
        g.fill();
      }
    }, 30);
  },
  leaf(g, r) {
    const path = () => {
      g.beginPath();
      g.moveTo(256, 510);
      for (const q of BOTH) {
        if (q > 0) g.moveTo(256, 510);
        g.bezierCurveTo(256 + q * 190, 455, 256 + q * 330, 210, 256, 4);
      }
    };
    inside(g, path, grey(205), () => {
      for (let i = 0; i < 7; i++) for (const q of BOTH) {
        const y = 470 - i * 62;
        line(g, 22, `rgba(20,40,20,${0.05 + r() * 0.05})`, () => { g.moveTo(256, y + 14); g.quadraticCurveTo(256 + q * 100, y - 40, 256 + q * 190, y - 130); });
        line(g, 4, "rgba(255,255,240,.28)", () => { g.moveTo(256, y); g.quadraticCurveTo(256 + q * 100, y - 54, 256 + q * 190, y - 144); });
      }
      line(g, 12, "rgba(255,255,240,.9)", () => { g.moveTo(256, 512); g.lineTo(256, 14); });
    });
  },
  lobed(g) {
    const [x, y] = [256, 300];
    const edge = (a: number) => {
      const lobe = Math.abs(Math.cos(a * 3.5)) ** 0.6;
      const tooth = 0.045 * Math.abs(Math.sin(a * 17.5));
      return 250 * (0.47 + 0.48 * lobe + tooth) * (Math.abs(a) > 2.75 ? 0.42 : 1);
    };
    const path = () => {
      g.beginPath();
      for (let i = 0; i <= 180; i++) {
        const a = (i / 180 - 0.5) * TURN;
        g.lineTo(x + Math.sin(a) * Math.min(246, edge(a)), y - Math.cos(a) * edge(a) * 1.02);
      }
      g.closePath();
    };
    inside(g, path, grey(200), () => {
      for (let i = -3; i <= 3; i++) {
        const a = (i * Math.PI) / 3.5;
        const to = (k: number, turn = 0): Point => [x + Math.sin(a + turn) * 240 * k, y + 70 - Math.cos(a + turn) * 290 * k];
        for (const turn of [-0.26, 0.26]) line(g, 30, "rgba(20,30,20,.16)", () => { g.moveTo(x, y + 70); g.lineTo(...to(1, turn)); });
        line(g, 9, "rgba(255,255,235,.7)", () => { g.moveTo(x, y + 70); g.lineTo(...to(1)); });
        for (const turn of [-0.17, 0.17]) line(g, 4, "rgba(255,255,235,.5)", () => { g.moveTo(...to(0.5)); g.lineTo(...to(0.85, turn)); });
      }
    });
  },
  frond(g, r) {
    for (let i = 0; i < 15; i++) for (const q of BOTH) {
      const t = i / 15;
      const y = 478 - t * 440;
      const long = 238 * Math.min(1, 0.5 + t * 1.8) * (1 - t) ** 0.65 + 8;
      const light = 160 + r() * 75;
      const a = 0.28 + t * 0.55;
      for (let k = 0; k < 9; k++) {
        const u = (k + 0.4) / 9;
        const wide = 14.5 * (1 - u) ** 0.7 * (0.55 + 0.45 * (1 - t)) + 2;
        for (const o of BOTH) {
          g.fillStyle = grey(light + u * 25);
          g.beginPath();
          g.ellipse(256 + q * Math.cos(a) * long * u + o * q * Math.sin(a) * wide * 0.5, y - Math.sin(a) * long * u + o * Math.cos(a) * wide * 0.5, long * 0.05 + 1, wide * 0.72, -q * (a - 0.3), 0, TURN);
          g.fill();
        }
      }
      line(g, 3, "rgba(255,255,235,.5)", () => { g.moveTo(256, y); g.lineTo(256 + q * Math.cos(a) * long * 0.85, y - Math.sin(a) * long * 0.85); });
    }
    line(g, 10, "rgb(235,225,180)", () => { g.moveTo(256, 512); g.lineTo(256, 20); });
  },
  divided(g, r) {
    const vein = "rgba(255,255,255,.5)";
    const three = (x: number, y: number, a: number, size: number) => {
      for (const [turn, k] of [[-0.62, 0.82], [0.62, 0.82], [0, 1]] as const) leaf(g, x, y, a + turn, 215 * size * k, 70 * size, grey(150 + r() * 95), vein, 0.3);
    };
    for (const [to, size] of [[[120, 330], 0.8], [[392, 330], 0.8], [[256, 262], 1.12]] as [Point, number][]) {
      line(g, 9, "#a08a70", () => { g.moveTo(256, 510); g.quadraticCurveTo(256, 400, ...to); });
      three(...to, Math.atan2(to[1] - 430, to[0] - 256), size);
    }
  },
  daisy(g, r) {
    for (let i = 0; i < 14; i++) {
      const light = 205 + r() * 50;
      g.save();
      g.translate(256, 256);
      g.rotate((i / 14) * TURN);
      const shade = g.createLinearGradient(50, 0, 250, 0);
      shade.addColorStop(0, grey(light * 0.68));
      shade.addColorStop(0.5, grey(light));
      g.fillStyle = shade;
      g.beginPath();
      g.moveTo(30, -12);
      g.bezierCurveTo(110, -40, 215, -48, 250, -8);
      g.lineTo(242, 0);
      g.lineTo(250, 10);
      g.bezierCurveTo(215, 48, 110, 40, 30, 12);
      g.fill();
      g.strokeStyle = "rgba(40,20,40,.4)";
      g.lineWidth = 4;
      g.stroke();
      g.restore();
    }
  },
  five(g) {
    for (let i = 0; i < 5; i++) {
      g.save();
      g.translate(256, 256);
      g.rotate((i / 5) * TURN - Math.PI / 2);
      const shade = g.createLinearGradient(0, 0, 240, 0);
      shade.addColorStop(0, grey(255));
      shade.addColorStop(0.3, grey(200));
      shade.addColorStop(1, grey(240));
      g.fillStyle = shade;
      g.beginPath();
      g.moveTo(10, 0);
      g.bezierCurveTo(70, -80, 190, -150, 238, -60);
      g.quadraticCurveTo(252, 0, 238, 60);
      g.bezierCurveTo(190, 150, 70, 80, 10, 0);
      g.fill();
      g.strokeStyle = "rgba(50,30,60,.4)";
      g.lineWidth = 5;
      g.stroke();
      g.restore();
    }
    g.fillStyle = "rgb(255,250,200)";
    g.beginPath();
    g.arc(256, 256, 30, 0, TURN);
    g.fill();
  },
  brush(g, r) {
    g.lineCap = "round";
    for (let i = 0; i < 420; i++) {
      const t = i / 420;
      const y = 505 - t * 440;
      const wide = 235 * Math.sin(Math.PI * (0.12 + t * 0.8)) ** 0.6 * (0.7 + r() * 0.3);
      const q = r() * 2 - 1;
      line(g, 6, grey(140 + r() * 115), () => { g.moveTo(256 + q * 30, y); g.lineTo(256 + q * wide, Math.max(4, y - 40 - (1 - Math.abs(q)) * 45)); });
    }
  },
  "star-head"(g, r) {
    g.fillStyle = grey(105);
    g.beginPath();
    for (let i = 0; i < 48; i++) { const a = (i / 48) * TURN; const k = 226 + (i % 2) * 18; g.lineTo(256 + Math.cos(a) * k, 256 + Math.sin(a) * k); }
    g.fill();
    for (let i = 0; i < 170; i++) {
      const k = Math.sqrt((i + 0.5) / 170) * 232;
      const a = i * 2.39996;
      const [x, y, light] = [256 + Math.cos(a) * k, 256 + Math.sin(a) * k, 175 + r() * 80];
      g.fillStyle = grey(light);
      for (let q = 0; q < 5; q++) {
        const b = (q / 5) * TURN + i;
        g.beginPath();
        g.ellipse(x + Math.cos(b) * 9, y + Math.sin(b) * 9, 9, 5, b, 0, TURN);
        g.fill();
      }
    }
  },
  feather(g, r) {
    for (let i = 0; i < 13; i++) for (const q of BOTH) {
      const t = i / 13;
      const y = 478 - t * 420;
      const long = 235 * (1 - t) ** 0.9 * (0.75 + r() * 0.25) + 12;
      for (let u = 0; u < 1; u += 10 / long) {
        g.fillStyle = grey(165 + r() * 90);
        g.beginPath();
        g.arc(256 + q * long * u, y - long * (0.35 * u + 0.3 * u * u) + (r() - 0.5) * 9, 11 - u * 6 + r() * 2, 0, TURN);
        g.fill();
      }
    }
    line(g, 9, grey(175), () => { g.moveTo(256, 512); g.lineTo(256, 40); });
  },
  spray(g, r) {
    line(g, 13, "rgb(150,95,95)", () => { g.moveTo(256, 512); g.lineTo(256, 30); });
    for (let i = 0; i < 8; i++) {
      const q = i % 2 ? 1 : -1;
      const t = i / 8;
      const y = 285 - t * 240;
      const long = (110 + r() * 100) * (1 - t * 0.6);
      const [x1, y1] = [256 + q * long, y - long * 0.3];
      line(g, 8, "rgb(160,105,105)", () => { g.moveTo(256, y); g.lineTo(x1, y1); });
      for (const k of [0.55, 1]) {
        g.fillStyle = grey(215 + r() * 40);
        g.beginPath();
        g.ellipse(256 + (x1 - 256) * k, y + (y1 - y) * k + 12, 15, 20, 0, 0, TURN);
        g.fill();
      }
    }
    g.fillStyle = grey(240);
    g.beginPath();
    g.ellipse(256, 32, 18, 24, 0, 0, TURN);
    g.fill();
  },
  paddle(g) {
    const path = () => {
      g.beginPath();
      for (const q of BOTH) {
        g.moveTo(256, 500);
        g.bezierCurveTo(256 + q * 90, 512, 256 + q * 250, 440, 256 + q * 246, 240);
        g.bezierCurveTo(256 + q * 240, 70, 256 + q * 120, 8, 256, 8);
      }
    };
    inside(g, path, grey(196), () => {
      const shine = g.createRadialGradient(190, 190, 10, 190, 190, 260);
      shine.addColorStop(0, "rgba(255,255,255,.5)");
      shine.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = shine;
      g.fillRect(0, 0, SIZE, SIZE);
      for (let i = 0; i < 4; i++) for (const q of BOTH) line(g, 6, "rgba(255,255,235,.32)", () => { g.moveTo(256, 450 - i * 90); g.quadraticCurveTo(256 + q * 110, 420 - i * 95, 256 + q * 215, 300 - i * 95); });
      line(g, 15, "rgba(255,245,235,.85)", () => { g.moveTo(256, 512); g.lineTo(256, 60); });
    });
  },
  "ring-spike"(g, r) {
    line(g, 26, "rgb(150,140,160)", () => { g.moveTo(256, 512); g.lineTo(256, 20); });
    for (let i = 0; i < 11; i++) {
      const t = i / 11;
      const y = 470 - t * 445;
      const wide = 215 * (1 - t * 0.75);
      for (let k = 0; k < 9; k++) {
        const u = (k / 8 - 0.5) * 2;
        g.fillStyle = grey(145 + r() * 110);
        g.beginPath();
        g.ellipse(256 + u * wide * 0.85, y - Math.abs(u) * 16 + (r() - 0.5) * 8, 14 + wide * 0.09, 17 - t * 6, -u * 0.6, 0, TURN);
        g.fill();
      }
    }
  },
};

/** The 3D view and the pictures on the page each have a texture, and both read these pixels, about 60 MB. */
let drawn: WeakRef<Uint8Array<ArrayBuffer>> | null = null;

/** One texture for all plants. It is drawn here, so nothing is downloaded. */
export function plantPictures(): THREE.Texture {
  let pixels = drawn?.deref();
  if (!pixels) drawn = new WeakRef((pixels = drawPictures()));
  const texture = new THREE.DataTexture(pixels, SIZE * COLUMNS, SIZE * ROWS, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function drawPictures(): Uint8Array<ArrayBuffer> {
  const pixels = new Uint8Array(SIZE * COLUMNS * SIZE * ROWS * 4);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  PICTURES.forEach((picture, i) => {
    g.reset();
    DRAW[picture](g, random(i + 11));
    const { data } = g.getImageData(0, 0, SIZE, SIZE);
    const mean = [0, 0, 0];
    let filled = 0;
    for (let p = 0; p < data.length; p += 4) if (data[p + 3]! > 128) {
      filled++;
      for (let k = 0; k < 3; k++) mean[k]! += data[p + k]!;
    }
    const [column, row] = [i % COLUMNS, Math.floor(i / COLUMNS)];
    for (let p = 0; p < SIZE * SIZE; p++) {
      const to = ((row * SIZE + Math.floor(p / SIZE)) * SIZE * COLUMNS + column * SIZE + (p % SIZE)) * 4;
      const alpha = data[p * 4 + 3]!;
      // Empty pixels take the mean colour of the picture, or its edges go dark far away.
      for (let k = 0; k < 3; k++) pixels[to + k] = alpha > 20 ? data[p * 4 + k]! : mean[k]! / filled;
      pixels[to + 3] = alpha;
    }
  });
  return pixels;
}
