import { describe, expect, test } from "bun:test";
import { goodElements } from "@/testing/cards";
import { describeEdits, editsSince, editText, lostEdits, takenBack, undoEdit } from "./edits";
import type { LayoutElement } from "./types";

const base = goodElements();
const move = (all: LayoutElement[], id: string, change: Partial<LayoutElement>) => all.map((e) => (e.id === id ? { ...e, ...change } : e));
const mine = move(base, "terrace", { x: 27, y: 31 }).filter((e) => e.id !== "path");

describe("changes by hand", () => {
  test("are found against the agent's version, and going back clears them", () => {
    expect(editsSince(undefined, base)).toEqual([]);
    expect(editsSince(base, move(base, "terrace", { x: base.find((e) => e.id === "terrace")!.x + 0.01 }))).toEqual([]);
    const edits = editsSince(base, mine);
    expect(edits.map((e) => [e.id, editText(e)])).toEqual([["path", "usunięcie"], ["terrace", "przesunięcie o 5,00 m"]]);
    expect(describeEdits(edits)).toContain("path (Dojście, path): REMOVED");
    expect(undoEdit(base, undoEdit(base, mine, "path"), "terrace")).toEqual(base);
  });
  test("an answer that takes them back is refused, a small shift is not", () => {
    const edits = editsSince(base, mine);
    expect(lostEdits(edits, mine)).toEqual([]);
    expect(takenBack(edits, mine, mine)).toBe("");
    expect(takenBack(edits, base, mine)).toContain(edits.map((e) => e.label).join(", "));
    expect(lostEdits(edits, move(mine, "terrace", { x: 27.4 }))).toEqual([]);
    expect(lostEdits(edits, base)).toHaveLength(2);
    expect(lostEdits(edits, [...mine, { ...base.find((e) => e.id === "path")!, id: "path-2" }])).toHaveLength(1);
    expect(lostEdits(edits, mine.filter((e) => e.id !== "terrace"))).toHaveLength(1);
  });
});
