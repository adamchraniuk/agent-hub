import * as THREE from "three";
import { formOf, GROWN, type Moment, standingTree } from "@/lib/garden/growth";
import { drawnPiece, standsAt } from "@/lib/garden/pieces/drawn";
import { plantsOf } from "@/lib/garden/plants";
import { registerHeight, sunOn } from "@/lib/garden/sun";
import { bounds, type Point, pointInPolygon, pointToSegment, type Polygon, type Ring, segments } from "@/lib/geo/polygon";
import { shapeOf } from "@/lib/rules/check";
import type { LayoutElement, ParcelCard } from "@/lib/types";
import { Pieces3D } from "./pieces3d";
import { Plants3D } from "./plants3d";
import { Sharpness } from "./sharpness";

const EYE = 1.65;
const SPEED = 2.6;
const STEP = 0.35;
/** After this time without a movement the picture is drawn at its full sharpness. */
const REST_MS = 250;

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

/** Shown while walking, but not in a picture, where a model would paint paving in its place. */
const PLOT_LINE = "plot-line";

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

  done(): THREE.Group {
    for (const [kind, { geometry, material, items }] of this.parts) {
      const mesh = new THREE.InstancedMesh(geometry, material, items.length);
      mesh.name = kind;
      items.forEach((x, i) => { mesh.setMatrixAt(i, x.matrix); mesh.setColorAt(i, x.color); });
      mesh.castShadow = kind !== PLOT_LINE;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    return this.group;
  }
}

const OTHER_THING = "#a87b4f";

const PAVED: Partial<Record<LayoutElement["kind"], string>> = { terrace: "#c9a982", path: "#cdbb9c", drive: "#a9adb2", parking: "#a9adb2", waste: "#9a9d96" };

function tree(plants: Plants3D, e: LayoutElement, { month, years }: Moment, rnd: () => number) {
  const plant = e.plants?.[0];
  plants.add({ species: plant?.species, name: plant?.name ?? "", form: "tree", month, ...standingTree(e, years), at: at(e.x, e.y), turn: rnd() * 6, size: 1, tint: tint(rnd) });
}

const tint = (rnd: () => number) => 0.88 + rnd() * 0.2;

function bedPlants(plants: Plants3D, e: LayoutElement, { month, years }: Moment, rnd: () => number) {
  for (const p of plantsOf(e)) {
    const plant = e.plants![p.plant]!;
    plants.add({ species: plant.species, name: plant.name, form: formOf(plant), spread: plant.spread, height: plant.height, month, years: e.existing ? GROWN : years, at: at(p.at[0], p.at[1], 0.05), turn: rnd() * 6, size: 0.92 + rnd() * 0.16, tint: tint(rnd) });
  }
}

function build(card: ParcelCard, elements: LayoutElement[], m: Moment, plants: Plants3D, pieces: Pieces3D): THREE.Group {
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
    const drawn = drawnPiece(e);
    if (drawn) return pieces.add(drawn.piece, drawn, at(e.x, e.y, standsAt(e, elements)), ((e.rotation + (drawn.turned ? 90 : 0)) * Math.PI) / 180);
    if (paved) b.flat([shapeOf(e)], 0.02, e.kind === "terrace" ? 0.1 : 0.05 + i * 0.0005, paved, false);
    else if (e.kind === "water") b.flat([shapeOf(e)], 0.02, 0.035, "#4f8fb0", false);
    else if (e.kind === "building") { const h = e.height ?? (e.storeys ?? 1) * 3 + 1; b.flat([shapeOf(e)], 0, h, "#ece7dc"); }
    else if (e.kind === "furniture") b.flat([shapeOf(e)], 0, 0.6, OTHER_THING);
    else if (e.kind === "tree") tree(plants, e, m, rnd);
    else if (e.kind === "bed" || e.kind === "hedge") { b.flat([shapeOf(e)], 0.02, 0.05, "#6f5842", false); bedPlants(plants, e, m, rnd); }
  });
  for (const ring of card.polygon) ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (length < 0.2) return;
    b.item("box", () => new THREE.BoxGeometry(1, 1, 1), () => new THREE.MeshStandardMaterial({ roughness: 0.85 }), "#5d646c", at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0.06), [length, 0.12, 0.06], Math.atan2(q[1] - p[1], q[0] - p[0]));
  });
  for (const [p, q] of card.joins) {
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const turn = Math.atan2(q[1] - p[1], q[0] - p[0]);
    for (let d = 0.5; d < length; d += 1.5)
      b.item(PLOT_LINE, () => new THREE.BoxGeometry(1, 1, 1), () => new THREE.MeshStandardMaterial({ roughness: 0.85 }), "#f4f1e6", at(p[0] + ((q[0] - p[0]) * d) / length, p[1] + ((q[1] - p[1]) * d) / length, 0.03), [0.8, 0.02, 0.08], turn);
  }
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

export function garden3D(canvas: HTMLCanvasElement, card: ParcelCard, first: LayoutElement[], from?: ReturnType<typeof firstPlace>): Garden3D {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  // Nothing in the garden moves while one walks, so shadows are made again only when the garden or the hour changes.
  renderer.shadowMap.autoUpdate = false;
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

  const plants = new Plants3D();
  const pieces = new Pieces3D();
  let content: THREE.Group | null = null;
  let mode: View = "walk";
  const keys = new Set<string>();
  const start = from ?? firstPlace(card, first);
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
  const sharpness = new Sharpness();
  /** Of the picture on the screen now. */
  let sharp = 1;
  let [drew, moved] = [false, 0];
  let frame = 0;
  const restored = () => { renderer.shadowMap.needsUpdate = true; dirty = true; };
  canvas.addEventListener("webglcontextrestored", restored);
  const size = () => {
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const ratio = Math.min(2, window.devicePixelRatio) * sharp;
    if (!w || !h || (canvas.width === Math.floor(w * ratio) && canvas.height === Math.floor(h * ratio))) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
  };
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const passed = now - last;
    const dt = Math.min(0.1, passed / 1000);
    last = now;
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
    if (dirty) {
      if (drew) sharpness.moved(passed);
      [sharp, moved] = [sharpness.part, now];
    } else if (now - moved > REST_MS) sharp = 1;
    size();
    drew = dirty;
    if (!dirty) return;
    dirty = false;
    aim();
    renderer.render(scene, camera);
  };
  frame = requestAnimationFrame(tick);

  return {
    show(elements, m) {
      if (content) { scene.remove(content); clear(content); }
      scene.add((content = build(card, elements, m, plants, pieces)));
      plants.show(scene);
      pieces.show(scene);
      canvas.dataset.pieces = elements.flatMap((e) => drawnPiece(e)?.piece.id ?? []).join(" ");
      const sun = sunOn(card, m);
      const up = Math.max(0, Math.sin((sun.altitude * Math.PI) / 180));
      const flat = Math.cos((sun.altitude * Math.PI) / 180);
      light.position.copy(center).add(new THREE.Vector3(sun.towards[0] * flat, Math.max(0.02, up), -sun.towards[1] * flat).multiplyScalar(150));
      light.intensity = sun.altitude <= 0 ? 0 : 1.2 + 2.6 * Math.min(1, up * 2);
      light.color.set(up < 0.25 ? "#ffd3a0" : "#fff3df");
      sky.intensity = sun.altitude <= -6 ? 0.18 : 0.5 + Math.min(1.1, Math.max(0, up) * 2.2);
      pieces.materials.brightness(sky.intensity / 1.6);
      // Low sun lights the garden less, and an eye gets used to that.
      renderer.toneMappingExposure = 1 + 0.5 * (1 - Math.min(1, up * 1.4)) * Math.min(1, Math.max(0, sun.altitude + 6) / 12);
      scene.background = new THREE.Color(sun.altitude <= -6 ? "#1c2740" : up < 0.12 ? "#e8c9a6" : "#b9d6ee");
      scene.fog = new THREE.Fog(scene.background as THREE.Color, 80, 400);
      renderer.shadowMap.needsUpdate = true;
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
      sharp = 1;
      size();
      aim();
      const lines = content?.getObjectByName(PLOT_LINE);
      if (lines) lines.visible = false;
      renderer.render(scene, camera);
      if (lines) lines.visible = true;
      dirty = true;
      const k = Math.min(1, 1536 / Math.max(canvas.width, canvas.height));
      const copy = document.createElement("canvas");
      copy.width = Math.round(canvas.width * k);
      copy.height = Math.round(canvas.height * k);
      copy.getContext("2d")!.drawImage(canvas, 0, 0, copy.width, copy.height);
      return { url: copy.toDataURL("image/jpeg", 0.88), width: copy.width, height: copy.height };
    },
    dispose() {
      cancelAnimationFrame(frame);
      canvas.removeEventListener("webglcontextrestored", restored);
      if (content) clear(content);
      plants.dispose(scene);
      pieces.dispose(scene);
      clear(ground);
      light.dispose();
      renderer.dispose();
    },
  };
}
