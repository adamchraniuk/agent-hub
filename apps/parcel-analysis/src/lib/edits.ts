import { say } from "language";
import { area, bounds, dist, overlapArea, type Point } from "./geo/polygon";
import { type Surface, SURFACE_NAMES } from "./garden/handmade";
import { decimal, KIND_NAMES } from "./names";
import { shapeOf } from "./rules/check";
import type { ElementKind, LayoutElement } from "./types";

export interface Edit {
  id: string;
  label: string;
  /** Null when the user added the element. */
  before: LayoutElement | null;
  /** Null when the user removed the element. */
  after: LayoutElement | null;
}

const KEYS = ["x", "y", "width", "depth", "rotation", "height"] as const;
const kindOf = ({ kind }: LayoutElement) => (kind in SURFACE_NAMES ? SURFACE_NAMES[kind as Surface] : KIND_NAMES[kind]);
const plantText = (e: LayoutElement) => (e.plants ?? []).map((p) => `${p.count} x ${p.name}`).join(", ");
/** A corner can be pulled without a change of the box around the shape. */
const sameShape = (a: LayoutElement, b: LayoutElement) => {
  if (!a.outline && !b.outline) return true;
  const [p, q] = [shapeOf(a), shapeOf(b)];
  return p.length === q.length && p.every((at, i) => dist(at, q[i]!) < 0.02) && a.line?.width === b.line?.width && !a.line?.round === !b.line?.round;
};
const same = (a: LayoutElement, b: LayoutElement) =>
  a.kind === b.kind && sameShape(a, b) && KEYS.every((key) => Math.abs((a[key] ?? 0) - (b[key] ?? 0)) < 0.02) && [...(a.openings ?? [])].sort().join() === [...(b.openings ?? [])].sort().join() && plantText(a) === plantText(b) && a.piece === b.piece;

/** What the user changed by hand since the agent returned `base`. */
export function editsSince(base: LayoutElement[] | undefined, now: LayoutElement[]): Edit[] {
  if (!base) return [];
  const known = new Set(base.map((e) => e.id));
  return [
    ...base.flatMap((before) => {
      const after = now.find((e) => e.id === before.id) ?? null;
      return after && same(before, after) ? [] : [{ id: before.id, label: before.label, before, after }];
    }),
    ...now.filter((e) => !known.has(e.id)).map((after) => ({ id: after.id, label: after.label, before: null, after })),
  ];
}

/** Takes one change back. A removed element returns to its old place in the list, so the numbers on the drawing stay. */
export function undoEdit(base: LayoutElement[], now: LayoutElement[], id: string): LayoutElement[] {
  const before = base.find((e) => e.id === id);
  if (!before) return now.filter((e) => e.id !== id);
  if (now.some((e) => e.id === id)) return now.map((e) => (e.id === id ? before : e));
  const later = new Set(base.slice(base.indexOf(before) + 1).map((e) => e.id));
  const at = now.findIndex((e) => later.has(e.id));
  return at < 0 ? [...now, before] : now.toSpliced(at, 0, before);
}

const n = (v: number) => v.toFixed(2);
const shown = (v: number) => decimal(n(v));

export function editText(e: Edit): string {
  const { before, after } = e;
  if (!after) return say("usunięcie", "removed");
  if (!before) return say("dodane", "added");
  const moved = dist([before.x, before.y], [after.x, after.y]);
  const shaped = (before.outline || after.outline) && !sameShape(before, { ...after, x: before.x, y: before.y });
  const parts = [
    moved > 0 && say(`przesunięcie o ${shown(moved)} m`, `moved by ${shown(moved)} m`),
    before.rotation !== after.rotation && say("obrót", "turned"),
    before.kind !== after.kind && say(`teraz: ${kindOf(after).pl}`, `now: ${kindOf(after).en}`),
    shaped ? say("nowy kształt", "a new shape") : (before.width !== after.width || before.depth !== after.depth) && say(`nowy rozmiar ${shown(after.width)} × ${shown(after.depth)} m`, `new size ${shown(after.width)} × ${shown(after.depth)} m`),
    before.piece !== after.piece && say("inny model", "another model"),
    plantText(before) !== plantText(after) && say("inne rośliny", "other plants"),
  ].filter(Boolean);
  return parts.join(", ") || say("zmiana", "changed");
}

export function describeEdits(edits: Edit[]): string {
  return edits.map((e) => {
    const { before, after } = e;
    const name = `${e.id} (${e.label}, ${(before ?? after)!.kind})`;
    const place = (x: LayoutElement) => `(${n(x.x)}, ${n(x.y)}), ${n(x.width)} x ${n(x.depth)} m, ${x.outline ? "a shape with corners, as in the current layout" : `rotation ${x.rotation}`}`;
    const plants = after && plantText(after) ? ` Plants now: ${plantText(after)}.` : "";
    const piece = after?.piece ? ` Piece now: ${after.piece}.` : "";
    if (!after) return `- ${name}: REMOVED. It was at (${n(before!.x)}, ${n(before!.y)}), ${n(before!.width)} x ${n(before!.depth)} m.`;
    if (!before) return `- ${name}: ADDED at ${place(after)}.${piece}${plants}`;
    return `- ${name}: CHANGED from ${place(before)} to ${place(after)}.${before.piece === after.piece ? "" : piece}${plantText(before) === plantText(after) ? "" : plants}`;
  }).join("\n");
}

/** Agreed room for the agent to straighten what was placed by hand. */
export const NUDGE = 0.5;

export const middle = (e: LayoutElement): Point => {
  const b = bounds(shapeOf(e));
  return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
};

/** What a person draws by its corners or as a line. */
export const PAVING: ElementKind[] = ["drive", "terrace", "path"];
/** A rougher copy of the same shape differs by less than this part of its area. */
const MOST_OTHER = 0.1;
/** How much two shapes differ when one is laid on the middle of the other, as a part of the second one. */
export function otherShape(a: LayoutElement, b: LayoutElement): number {
  const [p, q] = [middle(a), middle(b)];
  const [one, two] = [shapeOf(a).map(([x, y]): Point => [x + q[0] - p[0], y + q[1] - p[1]]), shapeOf(b)];
  const whole = area([two]);
  return whole ? (area([one]) + whole - 2 * overlapArea([[one]], [[two]])) / whole : Infinity;
}

/** What the user set by hand and the answer changed, with names for the user. A request in words may ask for it, so it is told and not refused. */
export function takenBack(edits: Edit[], answer: LayoutElement[], sent: LayoutElement[]): string {
  const flat = flattened(sent, answer);
  const names = [...new Set(edits.filter((e) => !flat.includes(e.label) && lostEdits([e], answer, sent).length).map((e) => e.label))].join(", ");
  const changes = names && say(`Tych ręcznych zmian agent nie zachował: ${names}. Jeśli mają zostać, napisz to w kolejnej prośbie.`, `The agent did not keep these changes made by hand: ${names}. If they should stay, say so in the next request.`);
  const lines = flat.length ? say(`Agent narysował od nowa, już bez szerokości i zakrętów do zmiany: ${flat.join(", ")}. Zostały same narożniki.`, `The agent drew this again, without a width and bends to change: ${flat.join(", ")}. Only corners are left.`) : "";
  return [changes, lines].filter(Boolean).join(" ");
}

/** Names of the paths that had a width and bends, and came back from the agent as a plain shape. */
export function flattened(sent: LayoutElement[], answer: LayoutElement[]): string[] {
  const known = new Set(sent.map((e) => e.id));
  return [...new Set(sent.filter((e) => e.line).filter((e) => {
    const found = answer.find((a) => a.id === e.id) ?? answer.find((a) => !known.has(a.id) && a.label === e.label);
    return found && PAVING.includes(found.kind) && !found.line;
  }).map((e) => e.label))];
}

/** Changes that the answer took back. `sent` is the layout that the agent got: a thing of the same name in it is not the removed one. Beds and hedges are left out, because code trims them to what stands next to them. */
export function lostEdits(edits: Edit[], answer: LayoutElement[], sent: LayoutElement[] = []): string[] {
  const known = new Set(sent.map((e) => e.id));
  return edits.flatMap(({ id, label, before, after }) => {
    const found = answer.find((e) => e.id === id) ?? (after ? undefined : answer.find((e) => !known.has(e.id) && e.kind === before!.kind && e.label === before!.label));
    if (!after) return found ? [`- ${found.id}: the user removed ${label}, so leave it out`] : [];
    if (!found) return [`- ${id}: the user placed ${label} by hand, so it must stay, with the same id`];
    const gone = (after.plants ?? []).filter((p) => !before?.plants?.some((q) => q.name === p.name && q.count === p.count) && !found.plants?.some((q) => q.name === p.name));
    if (gone.length) return [`- ${id}: the user planted ${gone.map((p) => `${p.count} x ${p.name}`).join(", ")} in ${label} by hand, so keep these plants there`];
    if (after.piece && after.piece !== before?.piece && found.piece !== after.piece) return [`- ${id}: the user chose the piece ${after.piece} for ${label} by hand, so keep it`];
    if (after.kind === "bed" || after.kind === "hedge") return [];
    const [x, y] = middle(after);
    if (after.outline && PAVING.includes(after.kind) && dist(middle(found), [x, y]) <= NUDGE && otherShape(found, after) > MOST_OTHER)
      return [`- ${id}: the user drew the shape of ${label} by hand, so return it with the same corners as in the current layout`];
    return dist(middle(found), [x, y]) > NUDGE || Math.abs(found.width - after.width) > NUDGE && !after.outline
      ? [`- ${id}: the user placed ${label} by hand with its centre at (${n(x)}, ${n(y)}), ${n(after.width)} x ${n(after.depth)} m. Put it back there, at most ${NUDGE} m away, and move other elements instead`]
      : [];
  });
}
