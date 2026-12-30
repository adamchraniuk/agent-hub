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
