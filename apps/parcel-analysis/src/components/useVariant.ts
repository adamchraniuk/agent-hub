import { useRef, useState } from "react";
import { undoEdit } from "@/lib/edits";
import type { Piece } from "@/lib/garden/pieces/piece";
import { placePiece, withPiece } from "@/lib/garden/pieces/placing";
import { changeCount, plantAt } from "@/lib/garden/planting";
import type { Species } from "@/lib/garden/catalogue";
import type { Point } from "@/lib/geo/polygon";
import { emptyHistory, type History, recorded, stepped } from "@/lib/history";
import type { Project, ProjectPatch, Variant } from "@/lib/project";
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
    canRedo: !locked && history.next.length > 0,
    undo: () => step("past"),
    redo: () => step("next"),
    forget: () => keep(emptyHistory()),
    move: (id: string, change: Partial<LayoutElement>, gesture?: string) => edit((all) => all.map((e) => (e.id === id ? { ...e, ...change } : e)), gesture),
    remove: (id: string) => edit((all) => all.filter((e) => e.id !== id)),
    restore: (id: string) => edit((all, v) => undoEdit(v.base ?? all, all, id)),
    plant: (species: Species, at: Point) => {
      const next = plantAt(card!, variant!.layout.elements, species, at);
      if (!("problem" in next)) edit(() => next.elements);
      return next;
    },
    place: (piece: Piece, at: Point) => {
      const next = placePiece(card!, variant!.layout.elements, piece, at);
      if (!("problem" in next)) edit(() => next.elements);
      return next;
    },
    replace: (id: string, piece: Piece) => edit((all) => all.map((e) => (e.id === id ? withPiece(e, piece) : e))),
    count: (id: string, plant: number, by: number) => {
      const next = changeCount(variant!.layout.elements, id, plant, by);
      if (next) edit(() => next);
      return next !== null;
    },
  };
}
