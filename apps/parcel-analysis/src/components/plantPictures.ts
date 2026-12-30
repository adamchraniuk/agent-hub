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

const DRAW: Record<Picture, (g: G, r: Random) => void> = {
  white(g) {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, SIZE, SIZE);
  },
  birch(g, r) {
    for (let s = 0; s < 5; s++) {
      let [x, y, a] = [256 + (s - 2) * 42, 6 + Math.abs(s - 2) * r() * 60, Math.PI / 2 + (s - 2) * 0.34];
      const steps = 8 + r() * 10;
      for (let i = 0; i < steps; i++) {
        const [x0, y0] = [x, y];
        x += Math.cos(a) * 25;
        y += Math.sin(a) * 25;
        a += (Math.PI / 2 - a) * 0.12;
        line(g, 3, "#6b5548", () => { g.moveTo(x0, y0); g.lineTo(x, y); });
        for (const q of BOTH) if (r() > 0.3) leaf(g, x, y, a + q * (0.7 + r() * 0.5), 44 + r() * 14, 38, grey(170 + r() * 85), "rgba(90,90,60,.4)", 0.2);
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
      for (const [turn, k] of [[-0.62, 0.82], [0.62, 0.82], [0, 1]] as const) leaf(g, x, y, a + turn, 215 * size * k, 84 * size, grey(150 + r() * 95), vein, 0.3);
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
  umbel(g, r) {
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
        g.ellipse(256 + (x1 - 256) * k, y + (y1 - y) * k + 14, 19, 25, 0, 0, TURN);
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

/** One texture for all plants. It is drawn here, so nothing is downloaded. */
export function plantPictures(): THREE.Texture {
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
  const texture = new THREE.DataTexture(pixels, SIZE * COLUMNS, SIZE * ROWS, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
