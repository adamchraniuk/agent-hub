import * as THREE from "three";
import type { Species } from "@/lib/garden/catalogue";
import { buildLook, type Season, type SeasonState } from "@/lib/garden/looks/look";
import { buildPiece } from "@/lib/garden/pieces/build";
import type { Piece } from "@/lib/garden/pieces/piece";
import { PieceMaterials, pieceObject } from "./pieces3d";
import { leafMaterial } from "./plants3d";

export interface PieceShot {
  piece: Piece;
  /** In radians. Without it the front looks a little to the side. */
  turn?: number;
}
export type Shot = PlantShot | PieceShot;
export interface PlantShot {
  species: Species;
  state: SeasonState;
  years: number;
  /** In radians. */
  turn?: number;
}

/** The Season State as the garden shows it in the middle of its time. */
function seasonOf({ bloom }: Species, state: SeasonState): Season {
  if (state !== "bloom") return { state, time: state === "autumn" ? "late" : undefined };
  if (!bloom) return { state: "leaves" };
  const month = Math.round((bloom[0] + bloom[1]) / 2);
  return { state, time: month === 4 || month === 5 ? "early" : month >= 10 ? "late" : undefined };
}

const SKY = "#dbe7ee";
const FRAME_MS = 12;
const VIEW = 28;
const PIECE_TURN = -0.6;
const PIECE_TILT = 0.34;

/** Draws any number of plants with one WebGL context and copies each to a canvas of its own, because a browser keeps only about sixteen contexts. */
export class LookStudio {
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true });
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(VIEW, 1, 0.01, 1000);
  private readonly light = new THREE.DirectionalLight("#fff3df", 3.2);
  private readonly ground = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#93ab74", roughness: 1 }));
  private readonly plant = new THREE.Mesh(new THREE.BufferGeometry(), leafMaterial());
  private readonly materials = new PieceMaterials();
  private piece: THREE.Group | null = null;
  private readonly waiting = new Map<HTMLCanvasElement, Shot>();
  /** What was drawn where, to draw it again after the browser took the context away. */
  private readonly drawn = new Map<HTMLCanvasElement, Shot>();
  private standing = "";
  private planted = "";
  private frame = 0;

  constructor() {
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.scene.background = new THREE.Color(SKY);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(1024, 1024);
    this.light.shadow.normalBias = 0.02;
    this.ground.receiveShadow = this.plant.castShadow = this.plant.receiveShadow = true;
    this.scene.add(this.ground, this.plant, this.light, this.light.target, new THREE.HemisphereLight("#dcebf7", "#7c7a62", 1.6));
    this.renderer.domElement.addEventListener("webglcontextrestored", () => { for (const [canvas, shot] of this.drawn) this.paint(canvas, shot); });
  }

  paint(canvas: HTMLCanvasElement, shot: Shot) {
    this.waiting.set(canvas, shot);
    this.frame ||= requestAnimationFrame(this.work);
  }

  forget(canvas: HTMLCanvasElement) {
    this.waiting.delete(canvas);
    this.drawn.delete(canvas);
  }

  private readonly work = () => {
    this.frame = 0;
    const until = performance.now() + FRAME_MS;
    for (const [canvas, shot] of this.waiting) {
      this.waiting.delete(canvas);
      this.draw(canvas, shot);
      if (performance.now() > until) break;
    }
    if (this.waiting.size) this.frame = requestAnimationFrame(this.work);
  };

  private draw(canvas: HTMLCanvasElement, shot: Shot) {
    const ratio = Math.min(2, window.devicePixelRatio);
    const [width, height] = [Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio)];
    if (!width || !height) return;
    this.drawn.set(canvas, shot);
    this.render(shot, width, height);
    Object.assign(canvas, { width, height });
    canvas.getContext("2d")!.drawImage(this.renderer.domElement, 0, 0);
    canvas.dataset.painted = "piece" in shot ? shot.piece.id : `${shot.state} ${shot.years}`;
  }

  /** A picture of its own size, for a place that is not on the page. */
  picture(shot: Shot, width: number, height: number): HTMLCanvasElement {
    this.render(shot, width, height);
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    canvas.getContext("2d")!.drawImage(this.renderer.domElement, 0, 0);
    return canvas;
  }

  private render(shot: Shot, width: number, height: number) {
    this.scene.remove(...(this.piece ? [this.piece] : []));
    if ("piece" in shot) this.setPiece(shot, width / height);
    else this.setPlant(shot, width / height);
    const { domElement } = this.renderer;
    if (domElement.width !== width || domElement.height !== height) this.renderer.setSize(width, height, false);
    this.renderer.render(this.scene, this.camera);
  }

  private setPiece({ piece, turn = PIECE_TURN }: PieceShot, aspect: number) {
    const standing = JSON.stringify(piece);
    if (standing !== this.standing) {
      this.piece?.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      this.piece = pieceObject(buildPiece(piece), this.materials);
      this.standing = standing;
    }
    this.plant.visible = false;
    this.piece!.rotation.y = turn;
    this.scene.add(this.piece!);
    const { width: w, depth: d, height: h } = piece;
    const across = Math.abs(Math.cos(turn)) * w + Math.abs(Math.sin(turn)) * d;
    const deep = Math.abs(Math.sin(turn)) * w + Math.abs(Math.cos(turn)) * d;
    const half = Math.tan((VIEW / 2) * (Math.PI / 180));
    const seen = h * Math.cos(PIECE_TILT) + deep * Math.sin(PIECE_TILT);
    const away = (Math.max(seen, across / aspect) * 0.51) / half + deep / 2;
    this.aim(away, aspect, [0, h / 2 + Math.sin(PIECE_TILT) * away, Math.cos(PIECE_TILT) * away], h * 0.48, Math.hypot(w, d, h) * 0.75);
  }

  private setPlant({ species: s, state, years, turn = 0.4 }: PlantShot, aspect: number) {
    const standing = JSON.stringify([s.form, s.spread, s.height, s.evergreen, s.bloom, s.leaf, s.autumn, s.look, state, years]);
    if (standing !== this.planted) {
      this.plant.geometry.dispose();
      this.plant.geometry = buildLook({ species: s, form: s.form, spread: s.spread, height: s.height, years, ...seasonOf(s, state) }).geometry;
      this.planted = standing;
    }
    this.plant.visible = this.plant.geometry.getAttribute("position").count > 0;
    this.plant.rotation.y = turn;
    this.stage(s, aspect);
  }

  /** The frame fits the grown plant at every age, so a young one looks small. */
  private stage({ spread, height }: Species, aspect: number) {
    const half = Math.tan((VIEW / 2) * (Math.PI / 180));
    const away = Math.max(height * 0.55, (spread * 0.58) / aspect) / half + spread / 2;
    this.aim(away, aspect, [0, height * 0.5 + away * 0.22, away], height * 0.47, Math.max(spread, height));
  }

  private aim(away: number, aspect: number, from: [number, number, number], at: number, size: number) {
    this.camera.aspect = aspect;
    this.camera.near = away / 50;
    this.camera.far = away * 40;
    this.camera.position.set(...from);
    this.camera.lookAt(0, at, 0);
    this.camera.updateProjectionMatrix();
    this.ground.scale.setScalar(away * 12);
    this.scene.fog = new THREE.Fog(SKY, away * 1.5, away * 9);
    this.light.position.set(size * 1.4, size * 2.4, size * 1.6);
    Object.assign(this.light.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: size * 0.1, far: size * 6 });
    this.light.shadow.camera.updateProjectionMatrix();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.waiting.clear();
    this.drawn.clear();
    this.plant.geometry.dispose();
    this.plant.material.map?.dispose();
    this.plant.material.dispose();
    this.piece?.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.materials.dispose();
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    this.light.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
