import { expect, test } from "bun:test";
import { madePiece } from "@/testing/madePieces";
import { findPieces } from "./find";

const ALL = [
  madePiece("swing-log", "swing", 3, 2, 2, { name: { pl: "Huśtawka z bali", en: "Log swing" }, style: "rustic", materials: ["wood", "metal"] }),
  madePiece("bench-loft", "bench", 1.5, 0.5, 0.8, { name: { pl: "Ławka loftowa", en: "Loft bench" }, style: "industrial", materials: ["metal"] }),
  madePiece("bench-oak", "bench", 1.5, 0.5, 0.8, { name: { pl: "Ławka dębowa", en: "Oak bench" }, style: "rustic" }),
];
const ids = (wanted: Parameters<typeof findPieces>[1]) => findPieces(ALL, wanted).map((p) => p.id);

test("a person finds Pieces by name in both languages, without Polish letters and in any order of words", () => {
  expect(ids({ text: "ławka" })).toEqual(["bench-loft", "bench-oak"]);
  expect(ids({ text: "debowa LAWKA" })).toEqual(["bench-oak"]);
  expect(ids({ text: "swing" })).toEqual(["swing-log"]);
  expect(ids({ text: " " })).toHaveLength(3);
  expect(ids({ text: "sofa" })).toEqual([]);
});
test("and by Set, style and any of its materials, all at once", () => {
  expect(ids({ set: "bench", style: "rustic" })).toEqual(["bench-oak"]);
  expect(ids({ material: "metal" })).toEqual(["swing-log", "bench-loft"]);
  expect(ids({ material: "metal", style: "rustic", text: "huśt" })).toEqual(["swing-log"]);
});
