import { expect, test } from "bun:test";
import type { LayoutElement } from "../types";
import { marksOf, type Note } from "./marks";

const el = (id: string, x: number, y = 0): LayoutElement => ({ id, kind: "terrace", label: id, x, y, width: 4, depth: 4, rotation: 0 });
const note = (id: string, status: Note["status"], ...elements: string[]): Note => ({ id, title: id, source: "", detail: "", status, elements });

test("an overlap is marked on the shared part, each pair apart", () => {
  const elements = [el("a", 0), el("b", 3), el("c", 20), el("d", 22, 3)];
  const marks = marksOf([note("overlap", "fail", "a", "b", "c", "d")], elements);
  expect(marks.map((m) => [m.id, m.at])).toEqual([["a+b", [1.5, 0]], ["c+d", [21, 1.5]]]);
});

test("rules about one element share its mark, and a broken one goes first", () => {
  const marks = marksOf([note("to-check", "verify", "a"), note("broken", "fail", "a"), note("fine", "pass", "a")], [el("a", 5, 6)]);
  expect(marks).toHaveLength(1);
  expect([marks[0]!.status, marks[0]!.notes.map((n) => n.id)]).toEqual(["fail", ["broken", "to-check"]]);
});

test("a rule about the whole plot or about an element that is gone has no mark", () => {
  expect(marksOf([note("plan-green", "fail", "a"), note("coverage", "fail"), note("broken", "fail", "gone")], [el("a", 0)])).toEqual([]);
});
