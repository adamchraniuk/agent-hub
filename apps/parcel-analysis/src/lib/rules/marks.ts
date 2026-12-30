import { labelPoints } from "../garden/labels";
import { area, bounds, intersect, type Point } from "../geo/polygon";
import type { LayoutElement } from "../types";
import { type RuleResult, shapeOf } from "./check";

export type Note = Pick<RuleResult, "id" | "title" | "source" | "detail" | "status" | "elements">;

export interface Mark {
  id: string;
  at: Point;
  status: "fail" | "verify";
  notes: Note[];
  elements: string[];
}

/** This rule names everything paved, and none of it is the wrong place. */
const WHOLE_PLOT = "plan-green";

/** Where on the drawing each broken rule and each rule to check belongs: on the shared part of two elements that overlap, else on the element. */
export function marksOf(notes: Note[], elements: LayoutElement[]): Mark[] {
  const known = new Map(elements.map((e) => [e.id, e]));
  const marks = new Map<string, Mark>();
  const put = (id: string, at: Point, note: Note, about: string[]) => {
    const mark = marks.get(id) ?? { id, at, status: "verify" as const, notes: [], elements: about };
    if (mark.notes.includes(note)) return;
    marks.set(id, { ...mark, status: note.status === "fail" ? "fail" : mark.status, notes: note.status === "fail" ? [note, ...mark.notes] : [...mark.notes, note] });
  };
  const open = notes.filter((n) => n.status !== "pass" && n.id !== WHOLE_PLOT);
  const alone = open.filter((n) => n.id !== "overlap");
  const points = labelPoints([...new Set(alone.flatMap((n) => n.elements))].flatMap((id) => known.get(id) ?? []));
  for (const note of open) {
    if (note.id === "overlap") {
      for (let i = 0; i + 1 < note.elements.length; i += 2) {
        const [a, b] = [known.get(note.elements[i]!), known.get(note.elements[i + 1]!)];
        if (!a || !b) continue;
        const shared = intersect([[shapeOf(a)]], [[shapeOf(b)]]).toSorted((p, q) => area(q) - area(p))[0];
        if (!shared) continue;
        const box = bounds(shared[0]!);
        put(`${a.id}+${b.id}`, [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2], note, [a.id, b.id]);
      }
    } else for (const id of note.elements) if (points.has(id)) put(id, points.get(id)!, note, [id]);
  }
  return [...marks.values()];
}
