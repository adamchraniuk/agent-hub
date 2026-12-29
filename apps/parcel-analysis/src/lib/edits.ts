import { say } from "language";
import { bounds, dist, type Point } from "./geo/polygon";
import { decimal } from "./names";
import { shapeOf } from "./rules/check";
import type { LayoutElement } from "./types";

export interface Edit {
  id: string;
  label: string;
  before: LayoutElement;
  /** Null when the user removed the element. */
  after: LayoutElement | null;
}

const KEYS = ["x", "y", "width", "depth", "rotation", "height"] as const;
const same = (a: LayoutElement, b: LayoutElement) =>
  KEYS.every((key) => Math.abs((a[key] ?? 0) - (b[key] ?? 0)) < 0.02) && [...(a.openings ?? [])].sort().join() === [...(b.openings ?? [])].sort().join();

/** What the user changed by hand since the agent returned `base`. */
export function editsSince(base: LayoutElement[] | undefined, now: LayoutElement[]): Edit[] {
  return (base ?? []).flatMap((before) => {
    const after = now.find((e) => e.id === before.id) ?? null;
    return after && same(before, after) ? [] : [{ id: before.id, label: before.label, before, after }];
  });
}

/** Takes one change back. A removed element returns to its old place in the list, so the numbers on the drawing stay. */
export function undoEdit(base: LayoutElement[], now: LayoutElement[], id: string): LayoutElement[] {
  const before = base.find((e) => e.id === id);
  if (!before) return now;
  if (now.some((e) => e.id === id)) return now.map((e) => (e.id === id ? before : e));
  const later = new Set(base.slice(base.indexOf(before) + 1).map((e) => e.id));
  const at = now.findIndex((e) => later.has(e.id));
  return at < 0 ? [...now, before] : now.toSpliced(at, 0, before);
}

const n = (v: number) => v.toFixed(2);
const shown = (v: number) => decimal(n(v));
const moved = (e: Edit) => dist([e.before.x, e.before.y], [e.after!.x, e.after!.y]);
const resized = (e: Edit) => e.before.width !== e.after!.width || e.before.depth !== e.after!.depth;

export function editText(e: Edit): string {
  if (!e.after) return say("usunięcie", "removed");
  const parts = [
    moved(e) > 0 && say(`przesunięcie o ${shown(moved(e))} m`, `moved by ${shown(moved(e))} m`),
    e.before.rotation !== e.after.rotation && say("obrót", "turned"),
    resized(e) && say(`nowy rozmiar ${shown(e.after.width)} × ${shown(e.after.depth)} m`, `new size ${shown(e.after.width)} × ${shown(e.after.depth)} m`),
  ].filter(Boolean);
  return parts.join(", ") || say("zmiana", "changed");
}

export function describeEdits(edits: Edit[]): string {
  return edits.map((e) => {
    const name = `${e.id} (${e.label}, ${e.before.kind})`;
    if (!e.after) return `- ${name}: REMOVED. It was at (${n(e.before.x)}, ${n(e.before.y)}), ${n(e.before.width)} x ${n(e.before.depth)} m.`;
    const place = (x: LayoutElement) => `(${n(x.x)}, ${n(x.y)}), ${n(x.width)} x ${n(x.depth)} m, rotation ${x.rotation}`;
    return `- ${name}: CHANGED from ${place(e.before)} to ${place(e.after)}.`;
  }).join("\n");
}

/** Agreed room for the agent to straighten what was placed by hand. */
export const NUDGE = 0.5;

const middle = (e: LayoutElement): Point => {
  const b = bounds(shapeOf(e));
  return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
};

/** Changes that the answer took back. Beds and hedges are left out, because code trims them to what stands next to them. */
export function lostEdits(edits: Edit[], answer: LayoutElement[]): string[] {
  return edits.flatMap(({ id, label, before, after }) => {
    const found = answer.find((e) => e.id === id) ?? (after ? undefined : answer.find((e) => e.kind === before.kind && e.label === before.label));
    if (!after) return found ? [`- ${found.id}: the user removed ${label}, so leave it out`] : [];
    if (!found) return [`- ${id}: the user placed ${label} by hand, so it must stay, with the same id`];
    if (after.kind === "bed" || after.kind === "hedge") return [];
    const [x, y] = middle(after);
    return dist(middle(found), [x, y]) > NUDGE || Math.abs(found.width - after.width) > NUDGE && !after.outline
      ? [`- ${id}: the user placed ${label} by hand with its centre at (${n(x)}, ${n(y)}), ${n(after.width)} x ${n(after.depth)} m. Put it back there, at most ${NUDGE} m away, and move other elements instead`]
      : [];
  });
}
