import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { inLanguage } from "language/server";
import { layoutOf, squareCard, zoning } from "@/testing/cards";
import { describeEdits, editsSince, editText, lostEdits } from "../../edits";
import { toDxf } from "../../export/dxf";
import { emptyProject, layoutSchema, type Variant } from "../../project";
import type { Skill } from "../../skills";
import type { LayoutElement } from "../../types";
import { unrealSize } from "../dimensions";
import { pictureText } from "../picture";
import { solidsOf } from "../sun";
import { drawnPiece } from "./drawn";
import { showPieces } from "./known";
import { pieceTitle } from "./names";
import type { Piece } from "./piece";
import { placePiece, withPiece } from "./placing";

const made = (id: string, set: Piece["set"], width: number, depth: number, height: number, over: Partial<Piece> = {}): Piece =>
  ({ id, set, name: { pl: `Rzecz ${id}`, en: `Thing ${id}` }, style: "classic", materials: ["wood"], width, depth, height, build: "x", settings: {}, description: `Looks like ${id}`, ...over });
const PIECES = [
  made("bench-short", "bench", 1.2, 0.5, 0.45), made("bench-long", "bench", 2, 0.6, 0.9),
  made("firepit-square", "firepit", 1, 1, 0.4), made("firepit-round", "firepit", 1, 1, 0.5, { round: true }),
  made("shed-tall", "shed", 2, 2, 2.9), made("compost-bin", "compost", 0.7, 0.7, 1), made("swing-two", "swing", 3, 2, 2.2),
];
beforeAll(() => showPieces(PIECES));
afterAll(() => showPieces(null));

const card = squareCard();
const el = (over: Partial<LayoutElement>): LayoutElement => ({ id: "a", kind: "furniture", item: "bench", label: "Ławka", x: 20, y: 5, width: 1.2, depth: 0.5, rotation: 0, ...over });
const JUNE = { month: 6, hour: 12, years: 5 };

describe("an element of an old garden, without a Piece", () => {
  test("is drawn as the closest of its Set by size, always the same one, and stays as it was", () => {
    const old = el({ width: 1.9, depth: 0.6 });
    const before = structuredClone(old);
    expect(drawnPiece(old)).toMatchObject({ piece: { id: "bench-long" }, width: 1.9, depth: 0.6, turned: false });
    showPieces(PIECES.toReversed());
    expect(drawnPiece(old)!.piece.id).toBe("bench-long");
    showPieces(PIECES);
    expect(old).toEqual(before);
  });
  test("is turned when its long side runs the other way", () => {
    expect(drawnPiece(el({ width: 0.5, depth: 1.25 }))).toMatchObject({ piece: { id: "bench-short" }, width: 1.25, depth: 0.5, turned: true });
  });
  test("is round when it was round", () => {
    expect(drawnPiece(el({ item: "firepit", width: 1, depth: 1, round: true }))!.piece.id).toBe("firepit-round");
    expect(drawnPiece(el({ item: "firepit", width: 1, depth: 1 }))!.piece.id).toBe("firepit-square");
  });
  test("has the height of the Piece, because a saved table height is not that of its chairs, but a building keeps its own", () => {
    expect(drawnPiece(el({ height: 0.45, width: 2, depth: 0.6 }))!.height).toBe(0.9);
    expect(drawnPiece(el({ kind: "shed", item: undefined, width: 2, depth: 2, height: 2.4 }))!.height).toBe(2.4);
  });
  test("has no Piece when its kind has no Set or the Set is empty", () => {
    expect(drawnPiece(el({ item: "other" }))).toBeNull();
    expect(drawnPiece(el({ item: "grill" }))).toBeNull();
    expect(drawnPiece(el({ kind: "terrace", item: undefined }))).toBeNull();
  });
});

describe("a chosen Piece", () => {
  test("gives the element its size, height and kind, and a person may then stretch it", () => {
    const placed = placePiece(card, [], PIECES[1]!, [20, 5]);
    if ("problem" in placed) throw new Error(placed.problem);
    const [e] = placed.elements;
    expect(e).toMatchObject({ kind: "furniture", item: "bench", piece: "bench-long", label: "Rzecz bench-long", x: 20, y: 5, width: 2, depth: 0.6, height: 0.9 });
    expect(unrealSize(e!)).toBeNull();
    expect(drawnPiece({ ...e!, width: 2.5 })).toMatchObject({ piece: { id: "bench-long" }, width: 2.5, turned: false });
    expect(layoutSchema.parse(layoutOf([e!])).elements[0]).toEqual(e!);
  });
  test("cannot stand outside the plot", () => {
    expect(placePiece(card, [], PIECES[1]!, [-50, 5])).toHaveProperty("problem");
  });
  test("stands along the terrace that is under it", () => {
    const terrace = el({ id: "t", kind: "terrace", item: undefined, width: 5, depth: 4, rotation: 30 });
    const placed = placePiece(card, [terrace], PIECES[0]!, [20, 5]);
    expect("elements" in placed && placed.elements.at(-1)).toMatchObject({ rotation: 30 });
  });
  test("replaces another one in its place, and a name that a person or the agent gave stays", () => {
    const first = withPiece(el({ rotation: 15 }), PIECES[0]!);
    expect(first).toMatchObject({ label: "Ławka", x: 20, y: 5, rotation: 15, piece: "bench-short" });
    const named = { ...first, label: "Thing bench-short" };
    expect(withPiece(named, PIECES[1]!)).toMatchObject({ label: "Rzecz bench-long", width: 2, height: 0.9 });
    const round = withPiece(el({ item: "firepit", width: 1, depth: 1 }), PIECES[3]!);
    expect(round.round).toBe(true);
    expect(withPiece(round, PIECES[2]!).round).toBeUndefined();
  });
});

describe("the height of the Piece", () => {
  test("makes the shadow: whole for a closed thing, thin for a frame", () => {
    const solids = solidsOf(card, [
      withPiece(el({ id: "s", kind: "shed", item: undefined }), PIECES[4]!), withPiece(el({ id: "c", item: "compost" }), PIECES[5]!),
      withPiece(el({ id: "w", item: "swing" }), PIECES[6]!), withPiece(el({ id: "b" }), PIECES[0]!),
    ], JUNE);
    expect(solids.find((s) => s.id === "s")).toMatchObject({ from: 0, to: 2.9, thin: false });
    expect(solids.find((s) => s.id === "c")).toMatchObject({ from: 0, to: 1, thin: false });
    expect(solids.find((s) => s.id === "w")).toMatchObject({ to: 2.2, thin: true });
    expect(solids.find((s) => s.id === "b")).toBeUndefined();
  });
});

describe("the name of the Piece", () => {
  const bench = withPiece(el({}), PIECES[1]!);
  test("stands beside a label that says something else, in the language of the reader", () => {
    expect(pieceTitle(bench)).toBe("Ławka (Rzecz bench-long)");
    expect(inLanguage("en", () => pieceTitle(bench))).toBe("Ławka (Thing bench-long)");
    expect(pieceTitle({ ...bench, label: "Rzecz bench-long" })).toBe("Rzecz bench-long");
    expect(pieceTitle(el({}))).toBe("Ławka");
  });
  test("is in the DXF", () => {
    const variant: Variant = { layout: layoutOf([bench]), corrections: 0, edited: false };
    const skill = { id: "garden", title: "Ogród", rules: { use: "garden", rules: [], zones: [] } } as unknown as Skill;
    expect(toDxf({ card, project: { ...emptyProject(card.id, "garden"), zoning: zoning() }, skill, variant })).toContain("(Rzecz bench-long)");
  });
  test("is in the words for the realistic picture, with its description and number, also for an old garden", () => {
    const text = pictureText([bench, { ...bench, id: "b", x: 10 }, el({ id: "o", item: "compost", width: 0.7, depth: 0.7 })], JUNE);
    expect(text).toMatch(/- 2 x bench, each 2 m wide, 0\.6 m deep and 0\.9 m tall: Looks like bench-long/);
    expect(text).toMatch(/- compost bin, 0\.7 m wide.*: Looks like compost-bin/);
    expect(text).not.toMatch(/Things in the garden:.*bench/);
  });
});

describe("another Piece chosen by hand", () => {
  const before = withPiece(el({}), PIECES[0]!);
  const after = { ...before, piece: "bench-other" };
  test("is a change that the person sees and the agent keeps", () => {
    const edits = editsSince([before], [after]);
    expect(edits).toHaveLength(1);
    expect(editText(edits[0]!)).toBe("inny model");
    expect(describeEdits(edits)).toContain("Piece now: bench-other");
    expect(lostEdits(edits, [before])[0]).toContain("bench-other");
    expect(lostEdits(edits, [after])).toEqual([]);
  });
});
