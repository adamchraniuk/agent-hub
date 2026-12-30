import * as THREE from "three";
import { type BuiltPiece, buildPiece, type Size } from "@/lib/garden/pieces/build";
import type { Piece } from "@/lib/garden/pieces/piece";
import { drawSurface, PIXELS, type Surface, surfaceKind } from "@/lib/garden/pieces/surfaces";
import { leafMaterial } from "./plants3d";

const picture = (data: Uint8Array, colour: boolean) => {
  const texture = new THREE.DataTexture(data, PIXELS, PIXELS);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  if (colour) texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
};

/** A bright sky over dark ground. Without something to mirror, steel and glass are black. */
function skyToMirror() {
  const [w, h] = [64, 32];
  const data = new Uint8Array(w * h * 4);
  const [ground, edge, high] = [new THREE.Color("#5f6b4c"), new THREE.Color("#f2f5f5"), new THREE.Color("#8fb4d6")];
  for (let j = 0; j < h; j++) {
    const up = (j + 0.5) / h - 0.5;
    const c = up < 0 ? ground.clone().lerp(edge, Math.max(0, 1 + up * 14)) : edge.clone().lerp(high, Math.min(1, up * 3.2));
    c.convertLinearToSRGB();
    for (let i = 0; i < w; i++) data.set([c.r * 255, c.g * 255, c.b * 255, 255], (j * w + i) * 4);
  }
  const texture = new THREE.DataTexture(data, w, h);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const drawn = new Map<Surface, ReturnType<typeof drawSurface>>();
/** Drawing one takes tens of milliseconds, and every opening of the 3D view needs them again. */
function drawnSurface(surface: Surface) {
  let pixels = drawn.get(surface);
  if (!pixels) drawn.set(surface, (pixels = drawSurface(surfaceKind(surface))));
  return pixels;
}

/** The materials of one WebGL context, each made when the first Piece needs it. */
export class PieceMaterials {
  private readonly made = new Map<Surface, THREE.MeshStandardMaterial>();
  private sky: THREE.DataTexture | null = null;
  private light = 1;

  of(surface: Surface): THREE.MeshStandardMaterial {
    let material = this.made.get(surface);
    if (!material) this.made.set(surface, (material = surface === "foliage" ? leafMaterial() : this.make(surface)));
    return material;
  }

  private make(surface: Surface) {
    const kind = surfaceKind(surface);
    const { colour, normal } = drawnSurface(surface);
    const map = picture(colour, true);
    const material = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: kind.roughness, metalness: kind.metalness ?? 0, side: kind.twoSided ? THREE.DoubleSide : THREE.FrontSide });
    if (normal) material.normalMap = picture(normal, false);
    if (kind.cut) material.alphaTest = 0.5;
    if (kind.veil || kind.clear) Object.assign(material, { transparent: true, depthWrite: false, opacity: kind.clear ?? 1 });
    if (kind.mirrors) Object.assign(material, { envMap: (this.sky ??= skyToMirror()), envMapIntensity: this.light });
    if (kind.glows) Object.assign(material, { emissive: new THREE.Color("#ffffff"), emissiveMap: map, emissiveIntensity: kind.glows });
    return material;
  }

  /** What steel and glass mirror gets as dark as the garden: 1 is a bright day. */
  brightness(light: number) {
    this.light = light;
    for (const [surface, material] of this.made) if (surfaceKind(surface).mirrors) material.envMapIntensity = light;
  }

  dispose() {
    for (const m of this.made.values()) { m.map?.dispose(); m.normalMap?.dispose(); m.dispose(); }
    this.made.clear();
    this.sky?.dispose();
    this.sky = null;
  }
}

const shades = (surface: Surface) => { const { veil, clear } = surfaceKind(surface); return !veil && !clear; };

/** One Piece alone, for a picture of it. */
export function pieceObject(built: BuiltPiece, materials: PieceMaterials): THREE.Group {
  const group = new THREE.Group();
  for (const { surface, geometry } of built.parts) {
    const mesh = new THREE.Mesh(geometry, materials.of(surface));
    mesh.castShadow = shades(surface);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

interface Standing { at: THREE.Vector3; turn: number }

/** Pieces of one open 3D garden. Equal ones are instances, and what is built is kept while it stands there. */
export class Pieces3D {
  readonly materials = new PieceMaterials();
  private readonly built = new Map<string, BuiltPiece>();
  private kinds = new Map<string, { piece: Piece; size: Size; standing: Standing[] }>();
  private shown: THREE.InstancedMesh[] = [];

  add(piece: Piece, size: Size, at: THREE.Vector3, turn: number) {
    const key = JSON.stringify([piece.id, piece.build, piece.settings, size.width, size.depth, size.height]);
    const kind = this.kinds.get(key);
    if (kind) kind.standing.push({ at, turn });
    else this.kinds.set(key, { piece, size: { width: size.width, depth: size.depth, height: size.height }, standing: [{ at, turn }] });
  }

  /** Puts everything added since the last time into the scene in place of the Pieces that were there. */
  show(scene: THREE.Object3D) {
    this.clear(scene);
    const place = new THREE.Object3D();
    for (const [key, { piece, size, standing }] of this.kinds) {
      let built = this.built.get(key);
      if (!built) this.built.set(key, (built = buildPiece(piece, size)));
      for (const { surface, geometry } of built.parts) {
        const mesh = new THREE.InstancedMesh(geometry, this.materials.of(surface), standing.length);
        standing.forEach(({ at, turn }, i) => {
          place.position.copy(at);
          place.rotation.y = turn;
          place.updateMatrix();
          mesh.setMatrixAt(i, place.matrix);
        });
        mesh.castShadow = shades(surface);
        mesh.receiveShadow = true;
        this.shown.push(mesh);
        scene.add(mesh);
      }
    }
    for (const [key, { parts }] of this.built) if (!this.kinds.has(key)) { for (const p of parts) p.geometry.dispose(); this.built.delete(key); }
    this.kinds = new Map();
  }

  private clear(scene: THREE.Object3D) {
    for (const mesh of this.shown) { scene.remove(mesh); mesh.dispose(); }
    this.shown = [];
  }

  dispose(scene: THREE.Object3D) {
    this.clear(scene);
    for (const { parts } of this.built.values()) for (const p of parts) p.geometry.dispose();
    this.built.clear();
    this.materials.dispose();
  }
}
