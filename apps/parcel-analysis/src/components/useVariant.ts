import { useSay } from "language/react";
import { useRef, useState } from "react";
import { undoEdit } from "@/lib/edits";
import type { Piece } from "@/lib/garden/pieces/piece";
import { copyTo, drawSurface, restacked, type Surface } from "@/lib/garden/handmade";
import { type Drawn, pave, type PavingKind, reshaped, resized } from "@/lib/garden/paving";
import { type Placed, placePiece, withPiece } from "@/lib/garden/pieces/placing";
import { changeCount, plantAt } from "@/lib/garden/planting";
import type { Species } from "@/lib/garden/catalogue";
import type { Point } from "@/lib/geo/polygon";
import { emptyHistory, type History, recorded, stepped } from "@/lib/history";
import { layoutSchema, type Project, type ProjectPatch, type Variant } from "@/lib/project";
import type { LayoutElement, ParcelCard } from "@/lib/types";

interface Props {
  card: ParcelCard | null;
  project: Project | null;
  active: number;
  setActive: (i: number) => void;
  /** The agent changes the variants now, so a change by hand would clash with its answer. */
  locked: boolean;
  save: (patch: ProjectPatch) => void;
}

export function useVariant({ card, project, active, setActive, locked, save }: Props) {
  const say = useSay();
  const [history, setHistory] = useState<History<Variant>>(emptyHistory);
  const kept = useRef(history);
  const keep = (next: History<Variant>) => { kept.current = next; setHistory(next); };
  const variant = project?.variants[active];
  const put = (at: number, next: Variant) => project && save({ variants: project.variants.with(at, next) });

  const edit = (change: (elements: LayoutElement[], v: Variant) => LayoutElement[], gesture?: string) => {
    if (locked || !variant) return;
    keep(recorded(kept.current, { at: active, state: variant }, gesture));
    put(active, { ...variant, edited: true, base: variant.base ?? variant.layout.elements, layout: { ...variant.layout, elements: change(variant.layout.elements, variant) } });
  };
  const fits = (elements: LayoutElement[]) => layoutSchema.safeParse({ ...variant!.layout, elements }).success;
  const added = (next: Placed): Placed => {
    if ("problem" in next) return next;
    if (!fits(next.elements)) return { problem: say("Ogród jest już zbyt złożony, żeby to dodać. Usuń któryś element.", "The garden is already too complex to add this. Remove an element.") };
    edit(() => next.elements);
    return next;
  };
  const step = (to: "past" | "next") => {
    if (locked || !project) return;
    const found = stepped(kept.current, to, (at) => project.variants[at]!);
    if (!found) return;
    keep(found.history);
    setActive(found.step.at);
    put(found.step.at, found.step.state);
  };
  return {
    active,
    setActive,
    locked,
    variant,
    canUndo: !locked && history.past.length > 0,
    canUndoMove: !locked && history.past.length > 0 && !history.past.at(-1)!.agent,
    canRedo: !locked && history.next.length > 0,
    undo: () => step("past"),
    redo: () => step("next"),
    /** Tells whether a change is still the last one: another step means that something was changed or taken back since. */
    lastStep: () => kept.current.past.at(-1),
    /** The agent's correction is one step, so it can be taken back like a change by hand. */
    corrected: (at: number, before: Variant) => keep(recorded(kept.current, { at, state: before, agent: true })),
    forget: () => keep(emptyHistory()),
    move: (id: string, change: Partial<LayoutElement>, gesture?: string) => edit((all) => all.map((e) => (e.id === id ? resized(e, change) : e)), gesture),
    remove: (id: string) => edit((all) => all.filter((e) => e.id !== id)),
    restore: (id: string) => edit((all, v) => undoEdit(v.base ?? all, all, id)),
    plant: (species: Species, at: Point) => {
      const next = plantAt(card!, variant!.layout.elements, species, at, variant!.base);
      if (!("problem" in next)) edit(() => next.elements);
      return next;
    },
    place: (piece: Piece, at: Point) => added(placePiece(card!, variant!.layout.elements, piece, at, variant!.base)),
    draw: (kind: Surface, from: Point, to: Point) => added(drawSurface(card!, variant!.layout.elements, kind, from, to, variant!.base)),
    pave: (kind: PavingKind, drawn: Drawn) => added(pave(variant!.layout.elements, kind, drawn, variant!.base)),
    /** Returns what is wrong with the new shape, and then nothing is changed. */
    reshape: (id: string, drawn: Drawn, gesture?: string): string | null => {
      const all = variant!.layout.elements;
      const element = all.find((e) => e.id === id);
      const next = element && reshaped(element, drawn);
      if (!next) return null;
      if ("problem" in next) return next.problem;
      const elements = all.map((e) => (e === element ? next.element : e));
      if (!fits(elements)) return say("Ogród jest już zbyt złożony na ten kształt.", "The garden is already too complex for this shape.");
      edit(() => elements, gesture);
      return null;
    },
    copy: (element: LayoutElement, at?: Point) => added(copyTo(card!, variant!.layout.elements, element, at, variant!.base)),
    turn: (id: string) => edit((all) => all.map((e) => (e.id === id ? { ...e, rotation: (e.rotation + 90) % 360 } : e))),
    restack: (id: string, to: "front" | "back") => edit((all) => restacked(all, id, to)),
    replace: (id: string, piece: Piece) => edit((all) => all.map((e) => (e.id === id ? withPiece(e, piece) : e))),
    count: (id: string, plant: number, by: number) => {
      const next = changeCount(variant!.layout.elements, id, plant, by);
      if (next) edit(() => next);
      return next !== null;
    },
  };
}
