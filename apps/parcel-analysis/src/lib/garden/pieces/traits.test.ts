import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import * as THREE from "three";
import type { LayoutElement } from "../../types";
import { buildPiece } from "./build";
import { drawnPiece, standsAt } from "./drawn";
import { showPieces } from "./known";
import { type Piece, PIECE_SETS } from "./piece";
import { STARTER_PIECES } from "./sets/rows";
import { NAMED_IN_TRAITS } from "./sets/traits";

beforeAll(() => showPieces(STARTER_PIECES));
afterAll(() => showPieces(null));

const thing = (kind: LayoutElement["kind"], item: LayoutElement["item"], width: number, depth: number, over: Partial<LayoutElement> = {}): LayoutElement =>
  ({ id: "a", kind, item, label: "a", x: 0, y: 0, width, depth, rotation: 0, ...over });
const piece = (id: string) => STARTER_PIECES.find((p) => p.id === id)!;
const heightsInside = (p: Piece) => {
  const model = new THREE.Group();
  for (const { geometry } of buildPiece(p).parts) model.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
  const steps = Array.from({ length: 11 }, (_, i) => (i - 5) / 5);
  return steps.flatMap((i) => steps.map((j) => new THREE.Raycaster(new THREE.Vector3(i * p.width * 0.3 + 0.003, 1.45, j * p.depth * 0.3 + 0.007), new THREE.Vector3(0, -1, 0)).intersectObjects(model.children)[0]?.point.y ?? 0));
};

describe("what is noted about the Pieces", () => {
  test("names only Pieces that exist", () => {
    expect(NAMED_IN_TRAITS.filter((id) => !piece(id))).toEqual([]);
  });
  test.each(PIECE_SETS.map((s) => [s]))("%s has some plain ones", (set) => {
    const plain = STARTER_PIECES.filter((p) => p.set === set && p.traits.plain);
    expect(plain.length).toBeGreaterThanOrEqual(5);
    expect(plain.filter((p) => p.traits.full || (set !== "firepit" && p.traits.fire))).toEqual([]);
  });
  test("a gazebo has the floor that its model has, and the ones with something inside are marked", () => {
    for (const p of STARTER_PIECES.filter((x) => x.set === "gazebo")) {
      const heights = heightsInside(p);
      const low = heights.filter((h) => h < 0.3).toSorted((a, b) => a - b);
      if (low.length > heights.length / 2) expect([p.id, Math.abs(low[Math.floor(low.length / 2)]! - (p.traits.floor ?? 0)) < 0.021]).toEqual([p.id, true]);
      if (heights.filter((h) => h >= 0.3).length > heights.length * 0.08) expect([p.id, p.traits.full]).toEqual([p.id, true]);
    }
  });
  test("everything outside the grills that burns is marked as a fire", () => {
    const burns = (p: Piece) => buildPiece(p).parts.some(({ surface }) => /flame|embers/.test(surface));
    expect(STARTER_PIECES.filter((p) => p.set !== "grill" && !p.id.includes("heater") && burns(p) && !p.traits.fire).map((p) => p.id)).toEqual([]);
  });
});

describe("things of old gardens, saved without a Piece", () => {
  test.each([
    [thing("furniture", "lounge", 3, 2)], [thing("furniture", "lounge", 3, 2.5)], [thing("furniture", "lounge", 3, 3)], [thing("carport", undefined, 3, 5)], [thing("carport", undefined, 3, 6)], [thing("carport", undefined, 6, 6)],
    [thing("furniture", "firepit", 0.8, 0.8, { round: true })], [thing("furniture", "trampoline", 3, 3)], [thing("gazebo", undefined, 3.5, 3.5, { round: true })], [thing("gazebo", undefined, 4, 4)],
    [thing("shed", undefined, 2, 1.5)], [thing("furniture", "grill", 1.2, 0.6)], [thing("furniture", "dining", 2, 1)], [thing("furniture", "rain-barrel", 0.6, 0.6, { round: true })],
  ])("are drawn as something plain: %j", (e) => {
    expect(drawnPiece(e)!.piece.traits.plain).toBe(true);
  });
  test("keep a closed roof when a gazebo was round", () => {
    expect(drawnPiece(thing("gazebo", undefined, 4, 4, { round: true }))!.piece.id).toBe("gazebo-octagon-white-lantern");
  });
});

describe("the height that a thing stands at", () => {
  const gazebo = thing("gazebo", undefined, 4, 4, { id: "g", piece: "gazebo-octagon-white-lantern" });
  const table = thing("furniture", "dining", 2.8, 1.9, { id: "t", piece: "dining-oval-six-armchairs" });
  test("is that of the lawn, the terrace and the floor of the gazebo over it", () => {
    const terrace = thing("terrace", undefined, 8, 8, { id: "terrace" });
    expect(standsAt(table, [table])).toBeCloseTo(0.02, 5);
    expect(standsAt(table, [terrace, table])).toBeCloseTo(0.1, 5);
    expect(standsAt(table, [gazebo, table])).toBeCloseTo(0.18, 5);
    expect(standsAt(table, [terrace, gazebo, table])).toBeCloseTo(0.26, 5);
    expect(standsAt(gazebo, [terrace, gazebo, table])).toBeCloseTo(0.1, 5);
    expect(standsAt({ ...table, x: 9 }, [gazebo, table])).toBeCloseTo(0.02, 5);
  });
});
