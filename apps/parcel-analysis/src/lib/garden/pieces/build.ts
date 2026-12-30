import * as THREE from "three";
import { Kit } from "./kit";
import type { Piece, Settings } from "./piece";
import type { Surface } from "./surfaces";
import { BUILDS } from "./sets/builds";

export interface Size { width: number; depth: number; height: number }
export interface BuiltPiece {
  /** One geometry for each surface, in metres, with the middle of the ground at 0. */
  parts: { surface: Surface; geometry: THREE.BufferGeometry }[];
  triangles: number;
  box: () => Size;
}

/** Only settings that the Build knows, of the kind it expects. The database may hold others. */
function settled(usual: Settings, own: Settings): Settings {
  return Object.fromEntries(Object.entries(usual).map(([key, value]) => {
    const mine = own[key];
    const fits = typeof mine === typeof value && (typeof mine !== "number" || Number.isFinite(mine)) && (typeof value !== "string" || !value.startsWith("#") || /^#[0-9a-f]{6}$/i.test(String(mine)));
    return [key, fits ? mine! : value];
  }));
}

export function drawPiece(piece: Piece, size: Size = piece): Kit {
  const kit = new Kit(piece.id);
  const build = BUILDS[piece.set][piece.build];
  if (build) build.draw(kit, { w: size.width, d: size.depth, h: size.height }, settled(build.usual, piece.settings));
  if (!kit.triangles) kit.box([0, 0, 0], [size.width, size.height, size.depth], { surface: "wood", colour: "#a87b4f" });
  return kit;
}

const boxOf = (parts: BuiltPiece["parts"]): THREE.Box3 => {
  const box = new THREE.Box3();
  for (const { geometry } of parts) box.union(new THREE.Box3().setFromBufferAttribute(geometry.getAttribute("position") as THREE.BufferAttribute));
  return box;
};

/** The Piece at the size of its element. The Build draws at that size, so posts and boards keep their thickness; the small rest is stretched. */
export function buildPiece(piece: Piece, size: Size = piece): BuiltPiece {
  const kit = drawPiece(piece, size);
  const parts = kit.parts();
  const { min, max } = kit.extent();
  const wanted = [size.width, size.height, size.depth];
  const [x, y, z] = wanted.map((w, i) => w / Math.max(0.001, max[i]! - (i === 1 ? 0 : min[i]!))) as [number, number, number];
  const fit = new THREE.Matrix4().makeScale(x, y, z).multiply(new THREE.Matrix4().makeTranslation(-(min[0] + max[0]) / 2, 0, -(min[2] + max[2]) / 2));
  for (const { geometry } of parts) geometry.applyMatrix4(fit);
  return {
    parts, triangles: kit.triangles,
    box: () => { const s = boxOf(parts).getSize(new THREE.Vector3()); return { width: s.x, depth: s.z, height: s.y }; },
  };
}
