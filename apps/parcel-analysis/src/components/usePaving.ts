import { useSay } from "language/react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { bodyOf, canReshape, type Drawn, drawnOf, leastPoints, middleOf, PATH_WIDTH, type PavingKind, reshaped, sidesOfDrawn, split, tangled } from "@/lib/garden/paving";
import { allOnPlot, keptOnPlot, type Snapped, snapTo } from "@/lib/garden/snapping";
import { dist, type Point, pointInPolygon } from "@/lib/geo/polygon";
import { shapeOf } from "@/lib/rules/check";
import type { LayoutElement, ParcelCard } from "@/lib/types";
import { num } from "./api";
import type { useVariant } from "./useVariant";

export type PavingMode = "area" | "path" | "fix";
export interface Pointer {
  perPixel: number;
  touch: boolean;
  /** Alt is held, which turns pulling to walls and corners off. */
  free: boolean;
  target: Element | null;
}
type Aim = Snapped & { end: boolean };
/** What the pointer holds in the correcting mode, as it was when it was taken. Nothing is saved before it is let go. */
interface Pull {
  was: LayoutElement;
  drawn: Drawn;
  corner: number | null;
  from: Point;
  added: boolean;
  next: LayoutElement | null;
  snapped: Snapped | null;
}

const PULL_PX = 11;
const END_PX = { mouse: 13, touch: 22 };
const SLIP_PX = 4;
const STEP = { aim: [0.5, 0.1], corner: [0.1, 1] } as const;
const ARROWS: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const MOVE_SLIP = 0.2;

interface Props {
  card: ParcelCard;
  variants: ReturnType<typeof useVariant>;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onProblem: (text: string) => void;
  /** What had the focus is gone, so the keyboard goes on at this shape or at its corner. */
  onFocus: (id: string, corner?: number) => void;
}

/** Paving drawn point by point, and corrected later by its points. */
export function usePaving({ card, variants, selected, onSelect, onProblem, onFocus }: Props) {
  const say = useSay();
  const [mode, setMode] = useState<PavingMode | null>(null);
  const [kinds, setKinds] = useState<{ area: PavingKind; path: PavingKind }>({ area: "terrace", path: "path" });
  const [line, setLine] = useState({ width: 1.2, round: true });
  const [pulls, setPulls] = useState(true);
  const [draft, setDraft] = useState<Point[]>([]);
  const [aim, setAim] = useState<Aim | null>(null);
  const [corner, setCorner] = useState<number | null>(null);
  const [touching, setTouching] = useState(false);
  const [told, setTold] = useState("");
  const [pull, showPull] = useState<Pull | null>(null);
  const held = useRef<Pull | null>(null);
  /** Where the arrows have moved the aim, before it was pulled to anything. */
  const raw = useRef<Point | null>(null);
  const visit = useRef(0);

  const standing = variants.variant?.layout.elements ?? [];
  const drawing = mode === "area" || mode === "path";
  const newLine = mode === "path" ? line : null;
  const picked = mode === "fix" ? standing.find((e) => e.id === selected && canReshape(e)) ?? null : null;
  const shown = pull?.next && standing.includes(pull.was) ? standing.map((e) => (e === pull.was ? pull.next! : e)) : standing;
  const current = picked && (shown.find((e) => e.id === picked.id) ?? null);
  const drawn = current && drawnOf(current);
  const chosen = drawn && corner !== null && corner < drawn.points.length ? corner : null;

  const hold = (next: Pull | null) => { held.current = next; showPull(next); };
  const clear = () => { setDraft([]); setAim(null); hold(null); setTouching(false); raw.current = null; };
  useEffect(() => { if (variants.locked) { hold(null); setTouching(false); } }, [variants.locked]);

  const begin = (next: PavingMode, id: string | null = null) => {
    clear();
    setMode(next);
    setCorner(null);
    setTold("");
    onSelect(next === "fix" ? id : null);
  };
  const end = () => { if (mode) { clear(); setMode(null); setCorner(null); } };
  const wait = () => { if (variants.locked) onProblem(say("Projekt się właśnie zmienia. Spróbuj za chwilę.", "The project is changing now. Try again in a moment.")); return variants.locked; };

  const snapped = (p: Point, { perPixel, free }: Pick<Pointer, "perPixel" | "free">, options: Omit<Parameters<typeof snapTo>[3], "within">) =>
    snapTo(card, standing, p, { ...options, within: pulls && !free ? PULL_PX * perPixel : null });
  const aimAt = (p: Point, pointer: Pick<Pointer, "perPixel" | "free" | "touch">): Aim => {
    const [first, last] = [draft[0], draft.at(-1)];
    const near = (pointer.touch ? END_PX.touch : END_PX.mouse) * pointer.perPixel;
    if (mode === "area" && draft.length > 2 && dist(p, first!) < near) return { at: first!, why: "", guides: [], end: true };
    if (mode === "path" && draft.length > 1 && dist(p, last!) < near * 0.7) return { at: last!, why: "", guides: [], end: true };
    return { ...snapped(p, pointer, { width: newLine?.width, near: [...(last ? [{ at: last, from: draft.at(-2) }] : []), ...(mode === "area" && draft.length > 1 ? [{ at: first!, from: draft[1] }] : [])] }), end: false };
  };

  const finish = () => {
    if (!drawing || draft.length < leastPoints(newLine) || wait()) return;
    const kind = kinds[mode];
    const next = variants.pave(kind, { points: draft, line: newLine });
    if ("problem" in next) return onProblem(next.problem);
    clear();
    setMode("fix");
    setCorner(null);
    onSelect(next.id);
    onProblem("");
    setTold(say(`Dodane: ${next.elements.at(-1)!.label}. Tab przechodzi po narożnikach.`, `Added: ${next.elements.at(-1)!.label}. Tab goes through the corners.`));
    onFocus(next.id);
  };
  const put = (to: Aim | null) => {
    if (!to) return;
    if (to.end) { finish(); return; }
    const last = draft.at(-1);
    if (last && dist(last, to.at) < MOVE_SLIP) return;
    const points = [...draft, to.at];
    if (mode === "area" && tangled(points, true)) return onProblem(say("Boki nie mogą się przecinać. Wybierz inne miejsce.", "The sides must not cross. Choose another place."));
    onProblem("");
    setDraft(points);
    setTold(`${say(`Narożnik ${points.length}`, `Corner ${points.length}`)}${last ? say(`, bok ${num(dist(last, to.at), 2)} m`, `, side ${num(dist(last, to.at), 2)} m`) : ""}.`);
  };

  const save = (points: Point[], nextCorner: number | null = chosen) => {
    if (!picked || !drawn || wait()) return false;
    const problem = variants.reshape(picked.id, { ...drawn, points });
    if (problem) { onProblem(problem); return false; }
    onProblem("");
    setCorner(nextCorner);
    return true;
  };
  const removeCorner = (at = chosen) => {
    if (!drawn || at === null) return false;
    if (drawn.points.length <= leastPoints(drawn.line)) {
      onProblem(drawn.line ? say("Ścieżka potrzebuje co najmniej 2 punktów.", "A path needs at least 2 points.") : say("Powierzchnia potrzebuje co najmniej 3 narożników.", "A surface needs at least 3 corners."));
      return false;
    }
    if (!save(drawn.points.toSpliced(at, 1), null)) return false;
    onFocus(picked!.id);
    setTold(say(`Usunięty narożnik ${at + 1}.`, `Corner ${at + 1} removed.`));
    return true;
  };

  /** False when there is nothing to hold here, so the drawing itself can be moved. */
  const down = (p: Point, pointer: Pointer): boolean => {
    setTouching(pointer.touch);
    if (drawing) { setAim(aimAt(p, pointer)); return true; }
    if (variants.locked) return false;
    const grip = pointer.target?.closest<SVGElement>("[data-corner], [data-side]")?.dataset;
    if (grip && picked && drawn) {
      const side = grip.side === undefined ? null : Number(grip.side);
      const at = side === null ? Number(grip.corner) : side + 1;
      const start = side === null ? drawn : { ...drawn, points: split(drawn.points, side, middleOf(sidesOfDrawn(drawn)[side]!)) };
      setCorner(at);
      hold({ was: picked, drawn: start, corner: at, from: p, added: side !== null, next: null, snapped: null });
      return true;
    }
    const under = standing.toReversed().find((e) => canReshape(e) && pointInPolygon(p, [shapeOf(e)]));
    if (!under) return false;
    onSelect(under.id);
    setCorner(null);
    hold({ was: under, drawn: drawnOf(under), corner: null, from: p, added: false, next: null, snapped: null });
    return true;
  };
  const pulled = (now: Pull, p: Point, pointer: Pointer): Pull => {
    const { was, drawn: { points, line: own }, from } = now;
    if (!now.next && dist(from, p) < SLIP_PX * pointer.perPixel) return now;
    if (now.corner === null) {
      const by: Point = [p[0] - from[0], p[1] - from[1]];
      const all = points.map(([x, y]): Point => [x + by[0], y + by[1]]);
      return allOnPlot(card, points) && !allOnPlot(card, all) ? now : { ...now, next: { ...was, x: Math.round((was.x + by[0]) * 100) / 100, y: Math.round((was.y + by[1]) * 100) / 100 } };
    }
    const count = points.length;
    const of = (i: number) => (own ? points[i] : points[(i + count) % count]);
    const near = [-1, 1].flatMap((way) => { const at = of(now.corner! + way); return at ? [{ at, from: of(now.corner! + 2 * way) }] : []; });
    const to = snapped(p, pointer, { id: was.id, width: own?.width, near });
    const next = reshaped(was, { points: points.with(now.corner, to.at), line: own });
    if ("problem" in next) { onProblem(next.problem); return now; }
    return { ...now, next: next.element, snapped: to };
  };
  const move = (p: Point, pointer: Pointer) => {
    if (drawing) { raw.current = keptOnPlot(card, p); return setAim(aimAt(p, pointer)); }
    if (held.current) hold(pulled(held.current, p, pointer));
  };
  const up = (p: Point, pointer: Pointer) => {
    setTouching(false);
    if (drawing) { put(aimAt(p, pointer)); return setAim(pointer.touch ? null : aimAt(p, pointer)); }
    const now = held.current && pulled(held.current, p, pointer);
    hold(null);
    if (!now || (!now.next && !now.added) || !standing.includes(now.was) || wait()) return;
    if (now.corner === null) variants.move(now.was.id, { x: now.next!.x, y: now.next!.y });
    else {
      const problem = variants.reshape(now.was.id, now.next ? drawnOf(now.next) : now.drawn);
      if (problem) return onProblem(problem);
    }
    onProblem("");
  };
  const cancel = () => { hold(null); setAim(null); setTouching(false); };

  /** True when the key did something here. */
  const key = (e: KeyboardEvent, middle: Point, perPixel: number): boolean => {
    const way = ARROWS[e.key];
    const enter = e.key === "Enter" || e.key === " ";
    const erase = e.key === "Delete" || e.key === "Backspace";
    const stepped = ([x, y]: Point, [step, other]: readonly [number, number]): Point => { const by = e.shiftKey ? other : step; return [x + way![0] * by, y + way![1] * by]; };
    if (drawing) {
      if (way) {
        raw.current = keptOnPlot(card, stepped(raw.current ?? draft.at(-1) ?? middle, STEP.aim));
        const to = aimAt(raw.current, { perPixel, free: false, touch: false });
        setAim(to);
        setTold(to.end ? say("Koniec kształtu. Enter zamyka.", "The end of the shape. Enter closes it.") : [draft.length ? say(`${num(dist(draft.at(-1)!, to.at), 2)} m od ostatniego narożnika`, `${num(dist(draft.at(-1)!, to.at), 2)} m from the last corner`) : say("Celownik przesunięty", "The aim has moved"), to.why].filter(Boolean).join(", "));
      } else if (enter) {
        if (aim) put(aim);
        else { raw.current ??= keptOnPlot(card, draft.at(-1) ?? middle); setAim(aimAt(raw.current, { perPixel, free: false, touch: false })); }
      } else if (e.key.toLowerCase() === "k") finish();
      else if (erase && draft.length) undoPoint();
      else return false;
      return true;
    }
    const grip = (e.target as Element).closest<SVGElement>("[data-corner], [data-side]")?.dataset;
    if (grip?.corner !== undefined && drawn) {
      const at = Number(grip.corner);
      if (way) {
        const to = stepped(drawn.points[at]!, STEP.corner);
        if (!allOnPlot(card, [to])) onProblem(say("Dalej jest granica działki.", "The boundary of the plot is there."));
        else if (save(drawn.points.with(at, to), at)) setTold(say(`Narożnik ${at + 1} przesunięty.`, `Corner ${at + 1} moved.`));
      } else if (enter) setCorner(chosen === at ? null : at);
      else if (erase) removeCorner(at);
      else return false;
      return true;
    }
    if (grip?.side !== undefined && drawn && enter) {
      const at = Number(grip.side);
      if (save(split(drawn.points, at, middleOf(sidesOfDrawn(drawn)[at]!)), at + 1)) {
        onFocus(picked!.id, at + 1);
        setTold(say(`Dodany narożnik ${at + 2}.`, `Corner ${at + 2} added.`));
      }
      return true;
    }
    const id = (e.target as Element).closest<SVGElement>("[data-element]")?.dataset.element;
    const element = standing.find((x) => x.id === id && canReshape(x));
    if (!element || !enter) return false;
    setCorner(null);
    onSelect(selected === element.id ? null : element.id);
    return true;
  };
  const undoPoint = () => { setDraft(draft.slice(0, -1)); setAim(null); raw.current = draft.at(-2) ?? null; setTold(say("Cofnięty narożnik.", "The corner was taken back.")); };

  const sketched: Drawn | null = drawing ? { points: aim && !aim.end && (!draft.length || dist(aim.at, draft.at(-1)!) > MOVE_SLIP) ? [...draft, aim.at] : draft, line: newLine } : null;
  const made = sketched && sketched.points.length >= leastPoints(sketched.line) ? bodyOf(sketched) : null;
  const sketch: LayoutElement | null = drawing && made && "body" in made ? { id: "", kind: kinds[mode], label: "", ...made.body } : null;

  return {
    mode, begin, end, drawing, draft, aim, touching, told, pulls, setPulls, finish, removeCorner, undoPoint,
    down, move, up, cancel, key,
    leave: () => { if (!held.current) setAim(null); },
    canFinish: drawing && draft.length >= leastPoints(newLine),
    /** As they are shown: with the shape that the pointer holds, not saved yet. */
    elements: shown,
    sketch, sketched,
    element: current, drawn, corner: chosen, snapped: pull?.snapped ?? null,
    kind: current ? (current.kind as PavingKind) : drawing ? kinds[mode] : null,
    setKind: (kind: PavingKind) => { if (drawing) setKinds((k) => ({ ...k, [mode]: kind })); else if (picked && !wait()) variants.move(picked.id, { kind }); },
    line: drawn ? drawn.line : newLine,
    /** One pull of the slider is one step to take back. */
    startWidth: () => { visit.current++; },
    setLine: (change: Partial<typeof line>) => {
      const width = Math.min(PATH_WIDTH.most, Math.max(PATH_WIDTH.least, change.width ?? line.width));
      if (!picked || !drawn?.line) return setLine((l) => ({ ...l, ...change, width }));
      if (wait()) return;
      const problem = variants.reshape(picked.id, { points: drawn.points, line: { ...drawn.line, ...change } }, change.width === undefined ? undefined : `width-${picked.id}-${visit.current}`);
      onProblem(problem ?? "");
    },
    /** Clears the nearest thing first. False when nothing is left to clear. */
    escape: () => {
      if (held.current) cancel();
      else if (draft.length) { clear(); setTold(say("Rysowanie przerwane.", "The drawing was stopped.")); }
      else if (chosen !== null) setCorner(null);
      else if (selected) onSelect(null);
      else return false;
      return true;
    },
  };
}
export type Paving = ReturnType<typeof usePaving>;
