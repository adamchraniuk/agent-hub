import * as THREE from "three";
import { speciesOf } from "@/lib/garden/catalogue";
import { formOf, grownPart, lookOf, type Moment, NEUTRAL, plantedHeight } from "@/lib/garden/growth";
import { plantsOf } from "@/lib/garden/plants";
import { registerHeight, sunOn, treeAt } from "@/lib/garden/sun";
import { bounds, type Point, pointInPolygon, pointToSegment, type Polygon, type Ring, segments } from "@/lib/geo/polygon";
import { shapeOf } from "@/lib/rules/check";
import type { Furniture, LayoutElement, ParcelCard } from "@/lib/types";

const EYE = 1.65;
const SPEED = 2.6;
const STEP = 0.35;

export type View = "walk" | "above";
export interface Garden3D {
  show: (elements: LayoutElement[], moment: Moment) => void;
  view: (v: View) => void;
  press: (key: string, down: boolean) => void;
  turn: (dx: number, dy: number) => void;
  zoom: (by: number) => void;
  picture: () => { url: string; width: number; height: number };
  dispose: () => void;
}

/** The plan has y to the north, the scene has height as y and the south as z. */
const at = (x: number, y: number, h = 0) => new THREE.Vector3(x, h, -y);

/** The same garden always looks the same. */
function random(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function shapeFrom(polygon: Polygon): THREE.Shape {
  const [outer, ...holes] = polygon.map((r) => r.map(([x, y]) => new THREE.Vector2(x, y)));
  const shape = new THREE.Shape(outer);
  shape.holes.push(...holes.map((h) => new THREE.Path(h)));
  return shape;
}

const UP = new THREE.Vector3(0, 1, 0);

class Builder {
  readonly group = new THREE.Group();
  private readonly parts = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material; items: { matrix: THREE.Matrix4; color: THREE.Color }[] }>();

  flat(polygon: Polygon, from: number, to: number, color: string, shadow = true) {
    const geometry = new THREE.ExtrudeGeometry(shapeFrom(polygon), { depth: Math.max(0.005, to - from), bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.95 }));
    mesh.position.y = from;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  item(kind: string, make: () => THREE.BufferGeometry, material: () => THREE.Material, color: string, position: THREE.Vector3, scale: [number, number, number], turn: number | THREE.Quaternion = 0) {
    let part = this.parts.get(kind);
    if (!part) this.parts.set(kind, (part = { geometry: make(), material: material(), items: [] }));
    part.items.push({ matrix: new THREE.Matrix4().compose(position, typeof turn === "number" ? new THREE.Quaternion().setFromAxisAngle(UP, turn) : turn, new THREE.Vector3(...scale)), color: new THREE.Color(color) });
  }

  box(e: LayoutElement, u: number, v: number, w: number, d: number, from: number, to: number, color: string) {
    const t = (e.rotation * Math.PI) / 180;
    this.item("box", () => new THREE.BoxGeometry(1, 1, 1), () => new THREE.MeshStandardMaterial({ roughness: 0.85 }), color,
      at(e.x + u * Math.cos(t) - v * Math.sin(t), e.y + u * Math.sin(t) + v * Math.cos(t), (from + to) / 2), [w, to - from, d], t);
  }

  round(x: number, y: number, w: number, d: number, from: number, to: number, color: string, turn = 0) {
    this.item("round", () => new THREE.CylinderGeometry(0.5, 0.5, 1, 24), () => new THREE.MeshStandardMaterial({ roughness: 0.85 }), color, at(x, y, (from + to) / 2), [w, to - from, d], turn);
  }

  blob(position: THREE.Vector3, w: number, h: number, color: string, thin = false, turn = 0) {
    this.item(thin ? "twigs" : "leaves", () => new THREE.IcosahedronGeometry(0.5, thin ? 1 : 2), () => new THREE.MeshStandardMaterial(thin ? { roughness: 1, wireframe: true } : { roughness: 1, flatShading: true }), color, position, [w, h, w], turn);
  }

  /** A thin blade that leans away from the middle of its tuft. */
  blade(position: THREE.Vector3, w: number, h: number, color: string, turn: number, lean: number) {
    this.item("blades", () => new THREE.ConeGeometry(0.5, 1, 4).translate(0, 0.5, 0), () => new THREE.MeshStandardMaterial({ roughness: 1 }), color, position, [w, h, w],
      new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(Math.cos(turn) * lean, 1, -Math.sin(turn) * lean).normalize()));
  }

  done(): THREE.Group {
    for (const { geometry, material, items } of this.parts.values()) {
      const mesh = new THREE.InstancedMesh(geometry, material, items.length);
      items.forEach((x, i) => { mesh.setMatrixAt(i, x.matrix); mesh.setColorAt(i, x.color); });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    return this.group;
  }
}

const WOOD = "#a87b4f";
const CLOTH = "#e6dccb";

function furniture(b: Builder, e: LayoutElement) {
  const [w, d] = [e.width, e.depth];
  const top = (h: number, color = WOOD, k = 1) => (e.round ? b.round(e.x, e.y, w * k, d * k, h - 0.06, h, color, (e.rotation * Math.PI) / 180) : b.box(e, 0, 0, w * k, d * k, h - 0.06, h, color));
  const solid = (h: number, color: string) => (e.round ? b.round(e.x, e.y, w, d, 0, h, color, (e.rotation * Math.PI) / 180) : b.box(e, 0, 0, w, d, 0, h, color));
  const long = w >= d;
  const seats = (n: number, h: number) => {
    for (let i = 0; i < n; i++) for (const side of [-1, 1]) {
      const [u, v] = [((i + 0.5) / n - 0.5) * (long ? w : d) * 0.8, (side * (long ? d : w)) / 2 - side * 0.25];
      const [x, y] = long ? [u, v] : [v, u];
      b.box(e, x, y, 0.42, 0.42, 0, h, CLOTH);
      b.box(e, long ? x : x + side * 0.19, long ? y + side * 0.19 : y, long ? 0.42 : 0.05, long ? 0.05 : 0.42, h, h * 2, CLOTH);
    }
  };
  const things: Partial<Record<Furniture, () => void>> = {
    dining: () => { const [tw, td] = long ? [w * 0.8, Math.max(0.6, d - 1.3)] : [Math.max(0.6, w - 1.3), d * 0.8]; b.box(e, 0, 0, tw, td, 0.7, 0.75, WOOD); b.box(e, 0, 0, tw * 0.5, td * 0.3, 0, 0.7, WOOD); seats(Math.max(1, Math.round((Math.max(w, d) - 0.6) / 0.75)), 0.45); },
    lounge: () => { b.box(e, 0, d / 2 - 0.4, w, 0.8, 0, 0.42, CLOTH); b.box(e, 0, d / 2 - 0.08, w, 0.16, 0.42, 0.8, CLOTH); b.box(e, -w / 2 + 0.4, -0.4, 0.8, Math.max(0.3, d - 0.8), 0, 0.42, CLOTH); b.box(e, 0.4, -d / 4, Math.max(0.4, w * 0.35), Math.max(0.4, d * 0.3), 0, 0.35, WOOD); },
    lounger: () => { b.box(e, 0, 0, w, d, 0.25, 0.35, CLOTH); },
    bench: () => { b.box(e, 0, 0, w, d, 0.4, 0.46, WOOD); b.box(e, 0, 0, w * 0.8, d * 0.5, 0, 0.4, "#6b5038"); },
    hammock: () => { b.box(e, 0, 0, w * 0.8, d * 0.6, 0.5, 0.56, CLOTH); for (const s of [-1, 1]) b.box(e, long ? (s * w) / 2 : 0, long ? 0 : (s * d) / 2, 0.08, 0.08, 0, 1.4, WOOD); },
    grill: () => solid(0.95, "#4b535d"),
    firepit: () => { solid(0.3, "#8d8b86"); top(0.34, "#5a3a26", 0.7); },
    trampoline: () => { top(0.75, "#2f6db0"); top(0.77, "#20242a", 0.85); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; b.round(e.x + (Math.cos(a) * w) / 2.1, e.y + (Math.sin(a) * d) / 2.1, 0.06, 0.06, 0, 2.2, "#5b6470"); } },
    sandbox: () => { solid(0.2, WOOD); b.box(e, 0, 0, w * 0.88, d * 0.88, 0.2, 0.22, "#e8d49b"); },
    swing: () => { for (const s of [-1, 1]) for (const q of [-1, 1]) b.box(e, long ? (s * w) / 2 : (q * w) / 2.2, long ? (q * d) / 2.2 : (s * d) / 2, 0.08, 0.08, 0, 2.2, WOOD); b.box(e, 0, 0, long ? w : 0.1, long ? 0.1 : d, 2.15, 2.25, WOOD); b.box(e, 0, 0, 0.45, 0.25, 0.45, 0.5, "#c0493a"); },
    planter: () => { solid(0.5, WOOD); b.box(e, 0, 0, w * 0.9, d * 0.9, 0.5, 0.65, "#6b8f4a"); },
    compost: () => solid(0.9, "#6b5038"),
    "rain-barrel": () => solid(1, "#4b5a64"),
  };
  (things[e.item ?? "other"] ?? (() => solid(0.6, WOOD)))();
}

function roofed(b: Builder, e: LayoutElement) {
  const [w, d] = [e.width, e.depth];
  if (e.kind === "shed") {
    const h = e.height ?? 2.4;
    b.box(e, 0, 0, w, d, 0, h - 0.15, "#8f6f50");
    return b.box(e, 0, 0, w + 0.3, d + 0.3, h - 0.15, h, "#4a4f57");
  }
  const h = e.kind === "carport" ? 2.6 : 2.8;
  for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) b.box(e, s * (w / 2 - 0.1), t * (d / 2 - 0.1), 0.12, 0.12, 0, h - 0.15, e.kind === "carport" ? "#3b434d" : WOOD);
  b.box(e, 0, 0, w, d, h - 0.15, h, e.kind === "carport" ? "#59636f" : "#7a5236");
  if (e.kind === "gazebo") for (let i = 1; i <= 4; i++) b.box(e, 0, 0, w * (1 - i / 5), d * (1 - i / 5), h + (i - 1) * 0.18, h + i * 0.18, "#7a5236");
}

const PAVED: Partial<Record<LayoutElement["kind"], string>> = { terrace: "#c9a982", path: "#cdbb9c", drive: "#a9adb2", parking: "#a9adb2", waste: "#9a9d96" };

function tree(b: Builder, e: LayoutElement, m: Moment, rnd: () => number) {
  const now = treeAt(e, m.years);
  const h = plantedHeight(e, m.years) || now.width;
  const look = lookOf(e.plants?.[0]?.name ?? "", m.month, "tree");
  b.round(e.x, e.y, now.width * 0.05 + 0.05, now.width * 0.05 + 0.05, 0, h * 0.6, "#6a5140");
  const pine = !look.bare && /sosn|pine|świerk|spruce/i.test(e.plants?.[0]?.name ?? "");
  const n = pine ? 5 : 9;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + rnd();
    const r = i === 0 ? 0 : now.width * (0.2 + rnd() * 0.12);
    const size = i === 0 ? 0.75 : 0.42 + rnd() * 0.16;
    b.blob(at(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, h * (0.62 + (i === 0 ? 0 : (rnd() - 0.45) * 0.3))), now.width * size, h * 0.7 * size, shade(look.fill, rnd), look.bare, rnd() * 6);
  }
}

const shade = (color: string, rnd: () => number) => `#${new THREE.Color(color).multiplyScalar(0.86 + rnd() * 0.22).getHexString()}`;

function plants(b: Builder, e: LayoutElement, m: Moment, rnd: () => number) {
  for (const p of plantsOf(e)) {
    const plant = e.plants![p.plant]!;
    const form = formOf(plant);
    const look = lookOf(plant.name, m.month, form);
    if (look.gone) continue;
    const k = (e.existing ? 1 : grownPart(form, m.years)) * (0.92 + rnd() * 0.16);
    const [w, h] = [p.radius * 2 * k, plant.height * k];
    const [x, y] = p.at;
    if (form === "grass") {
      for (let i = 0; i < 26; i++) {
        const [a, r] = [i * 2.4, Math.sqrt(i / 26)];
        b.blade(at(x + Math.cos(a) * w * 0.16 * r, y + Math.sin(a) * w * 0.16 * r), Math.max(0.02, w * 0.05), h * (0.65 + rnd() * 0.35), shade(look.fill, rnd), a, (w * 0.34 * r) / h);
      }
      continue;
    }
    const leaf = look.blooming ? (speciesOf(plant.name)?.leaf ?? NEUTRAL) : look.fill;
    b.blob(at(x, y, h * 0.45), w * 0.95, h * (look.blooming ? 0.85 : 1), shade(leaf, rnd), look.bare, rnd() * 6);
    if (look.blooming) for (let i = 0; i < 9; i++) { const a = i * 2.4; const r = w * 0.42 * Math.sqrt(i / 9); b.blob(at(x + Math.cos(a) * r, y + Math.sin(a) * r, h * (0.95 - 0.35 * (i / 9))), w * 0.2, Math.min(0.2, h * 0.2), shade(look.fill, rnd)); }
  }
}

function build(card: ParcelCard, elements: LayoutElement[], m: Moment): THREE.Group {
  const b = new Builder();
  const grass = m.month <= 2 || m.month === 12 ? "#8d9a68" : "#7fae55";
  b.flat(card.polygon, 0, 0.02, grass, false);
  for (const x of card.buildings) {
    const h = registerHeight(x);
    b.flat(x.polygon, 0, h - 0.3, x.onParcel ? "#ece7dc" : "#c9c9c4");
    b.flat(x.polygon, h - 0.3, h, x.onParcel ? "#7d4b3c" : "#8b8b88");
  }
  elements.forEach((e, i) => {
    const rnd = random(i * 7919 + 17);
    const paved = PAVED[e.kind];
    if (paved) b.flat([shapeOf(e)], 0.02, e.kind === "terrace" ? 0.1 : 0.05 + i * 0.0005, paved, false);
    else if (e.kind === "water") b.flat([shapeOf(e)], 0.02, 0.035, "#4f8fb0", false);
    else if (e.kind === "building") { const h = e.height ?? (e.storeys ?? 1) * 3 + 1; b.flat([shapeOf(e)], 0, h, "#ece7dc"); }
    else if (e.kind === "furniture") furniture(b, e);
    else if (e.kind === "tree") tree(b, e, m, rnd);
    else if (e.kind === "bed" || e.kind === "hedge") { b.flat([shapeOf(e)], 0.02, 0.05, "#6f5842", false); plants(b, e, m, rnd); }
    else roofed(b, e);
  });
  const ring = card.polygon[0]!;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (length < 0.2) return;
    b.item("box", () => new THREE.BoxGeometry(1, 1, 1), () => new THREE.MeshStandardMaterial({ roughness: 0.85 }), "#5d646c", at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0.06), [length, 0.12, 0.06], Math.atan2(q[1] - p[1], q[0] - p[0]));
  });
  return b.done();
}

function clear(group: THREE.Object3D) {
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    (o.material as THREE.Material).dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}

/** On the lawn, about this far from the terrace. */
const LOOK_FROM = 11;
const CLEAR = 1.5;
function firstPlace(card: ParcelCard, elements: LayoutElement[]): { from: Point; to: Point } {
  const ring = card.polygon[0]!;
  const b = bounds(ring);
  const blocked: Ring[] = [...card.buildings.map((x) => x.polygon[0]!), ...elements.filter((e) => !PAVED[e.kind]).map(shapeOf)];
  const terrace = elements.find((e) => e.kind === "terrace");
  const middle: Point = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
  const places: Point[] = [];
  for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) {
    const p: Point = [b.minX + ((b.maxX - b.minX) * i) / 24, b.minY + ((b.maxY - b.minY) * j) / 24];
    if (pointInPolygon(p, card.polygon) && !blocked.some((r) => pointInPolygon(p, [r]) || segments(r).some((s) => pointToSegment(p, s) < CLEAR))) places.push(p);
  }
  if (!places.length) return { from: middle, to: [middle[0], middle[1] + 1] };
  const goal: Point = terrace ? [terrace.x, terrace.y] : middle;
  const off = (p: Point) => Math.abs(Math.hypot(p[0] - goal[0], p[1] - goal[1]) - LOOK_FROM);
  return { from: places.reduce((q, p) => (off(p) < off(q) ? p : q)), to: goal };
}

export function garden3D(canvas: HTMLCanvasElement, card: ParcelCard, first: LayoutElement[]): Garden3D {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 600);
  const b = bounds(card.polygon[0]!);
  const center = at((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(500, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#a3ad93", roughness: 1 }));
  ground.position.y = -0.05;
  ground.receiveShadow = true;
  const light = new THREE.DirectionalLight("#fff3df", 3);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.04;
  Object.assign(light.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 400 });
  light.target.position.copy(center);
  const sky = new THREE.HemisphereLight("#cfe3f5", "#7c7a62", 1.3);
  scene.add(ground, light, light.target, sky);

  let content: THREE.Group | null = null;
  let mode: View = "walk";
  const keys = new Set<string>();
  const start = firstPlace(card, first);
  const place = at(start.from[0], start.from[1], EYE);
  let yaw = Math.atan2(-(start.to[0] - start.from[0]), start.to[1] - start.from[1]);
  let pitch = -0.08;
  let [orbit, tilt, distance] = [0.5, 0.75, span * 0.95];
  const walls = card.buildings.map((x) => x.polygon);
  const free = (p: THREE.Vector3) => {
    const q: Point = [p.x, -p.z];
    return q[0] > b.minX - 15 && q[0] < b.maxX + 15 && q[1] > b.minY - 15 && q[1] < b.maxY + 15
      && !walls.some((w) => [[0, 0], [STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]].some(([dx, dy]) => pointInPolygon([q[0] + dx!, q[1] + dy!], w)));
  };

  const aim = () => {
    if (mode === "walk") {
      camera.position.copy(place);
      camera.rotation.set(pitch, yaw, 0, "YXZ");
    } else {
      camera.position.set(center.x + Math.sin(orbit) * Math.cos(tilt) * distance, Math.sin(tilt) * distance, center.z + Math.cos(orbit) * Math.cos(tilt) * distance);
      camera.lookAt(center);
    }
  };
  let dirty = true;
  let last = performance.now();
  let frame = 0;
  const size = () => {
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const ratio = Math.min(2, window.devicePixelRatio);
    if (!w || !h || (canvas.width === Math.floor(w * ratio) && canvas.height === Math.floor(h * ratio))) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
  };
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    size();
    const go = (k: string) => (keys.has(k) ? 1 : 0);
    const ahead = go("forward") - go("back");
    const side = go("right") - go("left");
    const spin = go("turn-left") - go("turn-right");
    if (ahead || side || spin) {
      dirty = true;
      if (mode === "above") { orbit += (side + spin) * dt; distance = Math.min(span * 3, Math.max(5, distance * (1 - ahead * dt))); }
      else {
        yaw += spin * dt * 1.6;
        const step = new THREE.Vector3(-Math.sin(yaw) * ahead + Math.cos(yaw) * side, 0, -Math.cos(yaw) * ahead - Math.sin(yaw) * side).setLength(SPEED * dt);
        if (ahead || side) for (const axis of ["x", "z"] as const) {
          const next = place.clone();
          next[axis] += step[axis];
          if (free(next)) place.copy(next);
        }
      }
    }
    if (!dirty) return;
    dirty = false;
    aim();
    renderer.render(scene, camera);
  };
  frame = requestAnimationFrame(tick);

  return {
    show(elements, m) {
      if (content) { scene.remove(content); clear(content); }
      scene.add((content = build(card, elements, m)));
      const sun = sunOn(card, m);
      const up = Math.max(0, Math.sin((sun.altitude * Math.PI) / 180));
      const flat = Math.cos((sun.altitude * Math.PI) / 180);
      light.position.copy(center).add(new THREE.Vector3(sun.towards[0] * flat, Math.max(0.02, up), -sun.towards[1] * flat).multiplyScalar(150));
      light.intensity = sun.altitude <= 0 ? 0 : 1.2 + 2.6 * Math.min(1, up * 2);
      light.color.set(up < 0.25 ? "#ffd3a0" : "#fff3df");
      sky.intensity = sun.altitude <= -6 ? 0.18 : 0.5 + Math.min(1.1, Math.max(0, up) * 2.2);
      scene.background = new THREE.Color(sun.altitude <= -6 ? "#1c2740" : up < 0.12 ? "#e8c9a6" : "#b9d6ee");
      scene.fog = new THREE.Fog(scene.background as THREE.Color, 80, 400);
      dirty = true;
    },
    view(v) { mode = v; dirty = true; },
    press(key, down) { if (down) keys.add(key); else keys.delete(key); },
    turn(dx, dy) {
      if (mode === "walk") { yaw += dx * 0.004; pitch = Math.min(1.2, Math.max(-1.2, pitch + dy * 0.004)); }
      else { orbit -= dx * 0.006; tilt = Math.min(1.5, Math.max(0.12, tilt + dy * 0.005)); }
      dirty = true;
    },
    zoom(by) {
      if (mode === "above") distance = Math.min(span * 3, Math.max(5, distance * by));
      else { camera.fov = Math.min(80, Math.max(25, camera.fov * by)); camera.updateProjectionMatrix(); }
      dirty = true;
    },
    picture() {
      aim();
      renderer.render(scene, camera);
      const k = Math.min(1, 1536 / Math.max(canvas.width, canvas.height));
      const copy = document.createElement("canvas");
      copy.width = Math.round(canvas.width * k);
      copy.height = Math.round(canvas.height * k);
      copy.getContext("2d")!.drawImage(canvas, 0, 0, copy.width, copy.height);
      return { url: copy.toDataURL("image/jpeg", 0.88), width: copy.width, height: copy.height };
    },
    dispose() {
      cancelAnimationFrame(frame);
      if (content) clear(content);
      clear(ground);
      light.dispose();
      renderer.dispose();
    },
  };
}
