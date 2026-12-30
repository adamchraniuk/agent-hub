import * as THREE from "three";
import { type Form, speciesOf } from "@/lib/garden/catalogue";
import { type Asked, buildLook, seasonAt } from "@/lib/garden/looks/look";
import { plantPictures } from "./plantPictures";

export interface Standing {
  species?: string;
  name: string;
  form: Form;
  spread: number;
  height: number;
  month: number;
  years: number;
  at: THREE.Vector3;
  turn: number;
  /** How much larger this one is than the others of its kind. */
  size: number;
  /** How much lighter it is. */
  tint: number;
}

const VARIANTS = 3;

export function leafMaterial() {
  const material = new THREE.MeshStandardMaterial({ map: plantPictures(), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.35, roughness: 0.85 });
  // A leaf seen from behind keeps the light of the crown. The library turns its normal round and makes it dark.
  material.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize( vNormal );"); };
  return material;
}

/** Plants of one open 3D garden. It keeps what it has built, because most changes of the garden or of the hour leave most plants as they were. */
export class Plants3D {
  private material: THREE.MeshStandardMaterial | null = null;
  private readonly built = new Map<string, THREE.BufferGeometry>();
  private kinds = new Map<string, { asked: Asked; standing: Standing[] }>();
  private shown: THREE.InstancedMesh[] = [];

  add(plant: Standing) {
    const { form, spread, height, month, years } = plant;
    const species = speciesOf(plant);
    const season = seasonAt(plant, month, form);
    const key = JSON.stringify([species?.id, form, spread, height, season, years]);
    const kind = this.kinds.get(key);
    if (kind) kind.standing.push(plant);
    else this.kinds.set(key, { asked: { species, form, spread, height, years, ...season }, standing: [plant] });
  }

  /** Puts everything added since the last time into the scene in place of the plants that were there. */
  show(scene: THREE.Object3D) {
    this.clear(scene);
    const used = new Set<string>();
    const place = new THREE.Object3D();
    for (const [key, { asked, standing }] of this.kinds) for (let variant = 0; variant < VARIANTS; variant++) {
      const mine = standing.filter((_, i) => i % VARIANTS === variant);
      if (!mine.length) continue;
      const id = `${key} ${variant}`;
      used.add(id);
      let geometry = this.built.get(id);
      if (!geometry) this.built.set(id, (geometry = buildLook({ ...asked, variant }).geometry));
      if (!geometry.getAttribute("position").count) continue;
      const mesh = new THREE.InstancedMesh(geometry, (this.material ??= leafMaterial()), mine.length);
      mine.forEach((p, i) => {
        place.position.copy(p.at);
        place.rotation.y = p.turn;
        place.scale.setScalar(p.size);
        place.updateMatrix();
        mesh.setMatrixAt(i, place.matrix);
        mesh.setColorAt(i, new THREE.Color().setScalar(p.tint));
      });
      mesh.castShadow = mesh.receiveShadow = true;
      this.shown.push(mesh);
      scene.add(mesh);
    }
    for (const [id, geometry] of this.built) if (!used.has(id)) { geometry.dispose(); this.built.delete(id); }
    this.kinds = new Map();
  }

  private clear(scene: THREE.Object3D) {
    for (const mesh of this.shown) { scene.remove(mesh); mesh.dispose(); }
    this.shown = [];
  }

  dispose(scene: THREE.Object3D) {
    this.clear(scene);
    for (const geometry of this.built.values()) geometry.dispose();
    this.built.clear();
    this.material?.map?.dispose();
    this.material?.dispose();
    this.material = null;
  }
}
