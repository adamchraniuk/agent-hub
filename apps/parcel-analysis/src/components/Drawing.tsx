"use client";

import { useSay } from "language/react";
import { type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type RefObject, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { bounds, closestOnSegment, dist, type Point } from "@/lib/geo/polygon";
import { between, type Corner, cornerOf, directionAt, largeEnough, type Surface } from "@/lib/garden/handmade";
import { canReshape } from "@/lib/garden/paving";
import { shapeOf } from "@/lib/rules/check";
import { plotNumbers } from "@/lib/parcelId";
import type { Mark } from "@/lib/rules/marks";
import type { LayoutElement } from "@/lib/types";
import { num } from "./api";
import { signSpots } from "./Marks";
import { PLANT_DRAG } from "./Palette";
import { PavingLayer } from "./PavingLayer";
import { PlotScene, type SceneProps, wholePlot } from "./PlotScene";
import type { Paving, Pointer } from "./usePaving";

const MAX_ZOOM = 25;
const SCALE_BARS = [50, 20, 10, 5, 2, 1, 0.5];
const EDGE_PX = 28;
/** Half of what the magnifier shows, at twice the size. */
const LENS_PX = 33;
const STEP_M = 0.5;
const FINE_STEP_M = 0.1;
const TURN_DEG = 5;
const ARROWS: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
/** On a Mac a click with Ctrl is the right button. */
const mainButton = (e: PointerEvent) => e.button === 0 && !(e.ctrlKey && navigator.platform.startsWith("Mac"));
const cm = (v: number) => Math.round(v * 100) / 100;

export interface DrawingHandle {
  zoom: (factor: number) => void;
  whole: () => void;
  /** Lets the keyboard choose a place, starting at `from` or in the middle of the view. */
  aim: (from?: Point) => void;
  focus: (element?: string, corner?: number) => void;
}

export interface Place {
  toScreen: (p: Point) => Point;
  size: Point;
  /** Pixels on the right that a panel hides. */
  covered: number;
}

interface Props extends SceneProps {
  ref: RefObject<DrawingHandle | null>;
  /** Off outside the design, where a click on an element only leads to it. */
  editable: boolean;
  /** Only this element can be moved now, and nothing else about it changed. */
  only?: string | null;
  covered: number;
  /** Takes the pointer and the keys while paving is drawn or corrected. */
  paving?: Paving | null;
  /** Signs that lie over the drawing. */
  marks?: Mark[];
  picking: boolean;
  armed: { id: string; spread: number } | null;
  /** Drawn from corner to corner. */
  surface: Surface | null;
  onZoom: (zoom: number) => void;
  onPlant: (id: string, at: Point) => void;
  onDraw: (from: Point, to: Point) => void;
  /** `screen` is where the menu opens, `at` the same place on the plot. */
  onMenu: (at: Point, screen: Point, element: string | null) => void;
  /** `done` is false while the pointer still holds the element. */
  onSelect: (id: string | null, done: boolean, moved?: boolean) => void;
  onMove: (id: string, change: Partial<LayoutElement>, gesture?: string) => void;
  onRemove: (id: string) => void;
  onPick: (p: Point) => void;
  children?: (place: Place) => ReactNode;
}

export function Drawing({ ref, editable, only = null, covered, paving = null, marks = [], picking, armed, surface, onZoom, onPlant, onDraw, onMenu, onSelect, onMove, onRemove, onPick, children, ...scene }: Props) {
  const { card, elements, garden, selected } = scene;
  const say = useSay();
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; mode: "move" | "turn" | "size"; dx: number; dy: number; from: Point; moved: boolean; fixed: Point } | null>(null);
  const gestures = useRef(0);
  const fingers = useRef(new Map<number, { clientX: number; clientY: number }>());
  const pan = useRef<{ from: Point; moved: boolean; element: string | null } | null>(null);
  const [over, setOver] = useState(false);
  const [aim, setAim] = useState<Point | null>(null);
  const [span, setSpan] = useState<{ from: Point; to: Point } | null>(null);
  const [size, setSize] = useState<Point>([960, 640]);
  useEffect(() => {
    const seen = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      if (width && height) setSize([width, height]);
    });
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, []);
  const b = useMemo(() => bounds(card.polygon[0]!), [card]);
  const whole = wholePlot(card, size);
  const [camera, setCamera] = useState<{ at: Point; zoom: number }>({ at: whole.at, zoom: 1 });
  const perPixel = whole.perPixel / camera.zoom;
  const [width, height] = [size[0] * perPixel, size[1] * perPixel];
  const left = camera.at[0] - width / 2;
  const top = -camera.at[1] - height / 2;
  const unit = perPixel * 12;
  const view = { minX: left, maxX: left + width - covered * perPixel, minY: -top - height, maxY: -top };
  const bar = SCALE_BARS.find((s) => s <= perPixel * 160) ?? 0.5;
  const toScreen = ([x, y]: Point): Point => [(x - left) / perPixel, (-y - top) / perPixel];

  /** Zooms so that the point `p` stays under the pointer. */
  const zoomAt = (p: Point, factor: number) =>
    setCamera((c) => {
      const zoom = Math.min(MAX_ZOOM, Math.max(1, c.zoom * factor));
      const k = c.zoom / zoom;
      return zoom === 1 ? { at: whole.at, zoom } : { at: [p[0] + (c.at[0] - p[0]) * k, p[1] + (c.at[1] - p[1]) * k], zoom };
    });
  const shift = (from: Point, to: Point) =>
    setCamera((c) => ({ ...c, at: [Math.min(b.maxX, Math.max(b.minX, c.at[0] + from[0] - to[0])), Math.min(b.maxY, Math.max(b.minY, c.at[1] + from[1] - to[1]))] }));
  useEffect(() => onZoom(camera.zoom), [camera.zoom, onZoom]);

  useEffect(() => {
    const element = elements.find((e) => e.id === selected);
    if (!element || drag.current) return;
    const around = bounds(shapeOf(element));
    const [x1, y1] = toScreen([around.minX, around.maxY]);
    const [x2, y2] = toScreen([around.maxX, around.minY]);
    const outside = (from: number, to: number, end: number) => (to > end - EDGE_PX ? Math.min(to - end + EDGE_PX, from - EDGE_PX) : from < EDGE_PX ? Math.max(from - EDGE_PX, to - end + EDGE_PX) : 0);
    const [dx, dy] = [outside(x1, x2, size[0] - covered), outside(y1, y2, size[1])];
    if (dx || dy) setCamera((c) => ({ ...c, at: [c.at[0] + dx * perPixel, c.at[1] - dy * perPixel] }));
  }, [selected, covered, size]);

  const nearestEdge = (p: Point) => {
    const roads = card.edges.filter((x) => x.road);
    return (roads.length ? roads : card.edges).map((x) => closestOnSegment(p, x.segment)).toSorted((q, r) => dist(p, q) - dist(p, r))[0]!;
  };
  const focus = (element?: string, corner?: number) => {
    const found = corner !== undefined ? svg.current!.querySelector<SVGGElement>(`[data-corner="${corner}"]`) : element && [...svg.current!.querySelectorAll<SVGGElement>("[data-element]")].find((e) => e.dataset.element === element);
    (found || svg.current)?.focus({ preventScroll: true });
  };
  /** The pointer that the paving holds. */
  const paver = useRef<number | null>(null);
  const waiting = picking || armed !== null || surface !== null;
  useEffect(() => { if (!waiting) setAim(null); }, [waiting]);
  useEffect(() => setSpan(null), [surface]);
  useImperativeHandle(ref, () => ({
    zoom: (factor) => zoomAt(camera.at, factor),
    whole: () => setCamera({ at: whole.at, zoom: 1 }),
    aim: (from) => { setAim(from ?? camera.at); focus(); },
    focus,
  }));

  const toParcel = (e: { clientX: number; clientY: number }): Point => {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    return [p.x, -p.y];
  };

  const wheel = useRef<(e: WheelEvent) => void>(() => {});
  useEffect(() => {
    wheel.current = (e) => {
      e.preventDefault();
      zoomAt(toParcel(e), Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.012 : 0.004)));
    };
  });
  useEffect(() => {
    const node = svg.current;
    const listen = (e: WheelEvent) => wheel.current(e);
    // React's own wheel listener is passive, so it cannot stop the page from scrolling.
    node?.addEventListener("wheel", listen, { passive: false });
    return () => node?.removeEventListener("wheel", listen);
  }, []);

  const pointer = (e: PointerEvent): Pointer => ({ perPixel, touch: e.pointerType === "touch", free: e.altKey, target: e.target as Element });

  const start = (e: PointerEvent, element: LayoutElement, mode: "move" | "turn" | "size", [u, v]: Corner = [1, 1]) => {
    if (!editable || paving || !mainButton(e) || waiting || fingers.current.size > 0 || (only !== null && (element.id !== only || mode !== "move"))) return;
    e.stopPropagation();
    fingers.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    const p = toParcel(e);
    gestures.current++;
    const [x, y] = mode === "size" ? cornerOf(element, [u, v]) : [element.x, element.y];
    drag.current = { id: element.id, mode, dx: x - p[0], dy: y - p[1], from: [e.clientX, e.clientY], moved: false, fixed: cornerOf(element, [u === 1 ? -1 : 1, v === 1 ? -1 : 1]) };
    svg.current?.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (paving && (paver.current === e.pointerId || (paving.drawing && !fingers.current.size && e.pointerType !== "touch"))) return paving.move(toParcel(e), pointer(e));
    const before = fingers.current.get(e.pointerId);
    if (before) fingers.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    if (before && fingers.current.size === 2) {
      const other = [...fingers.current].find(([id]) => id !== e.pointerId)![1];
      const apart = (p: { clientX: number; clientY: number }) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY) || 1;
      return zoomAt(toParcel({ clientX: (e.clientX + other.clientX) / 2, clientY: (e.clientY + other.clientY) / 2 }), apart(e) / apart(before));
    }
    if (before && span) {
      const to = toParcel(e);
      return setSpan((s) => s && { ...s, to });
    }
    if (before && pan.current) {
      const [from, to] = [toParcel(before), toParcel(e)];
      if (dist(pan.current.from, [e.clientX, e.clientY]) > 4) pan.current.moved = true;
      return shift(from, to);
    }
    const d = drag.current;
    const element = d && elements.find((x) => x.id === d.id);
    if (!d || !element) return;
    if (!d.moved && dist(d.from, [e.clientX, e.clientY]) <= 4) return;
    if (!d.moved) onSelect(d.id, false);
    d.moved = true;
    const p = toParcel(e);
    const gesture = `drag-${gestures.current}`;
    if (d.mode === "move") onMove(d.id, { x: cm(p[0] + d.dx), y: cm(p[1] + d.dy) }, gesture);
    else if (d.mode === "size") {
      const box = between(d.fixed, [p[0] + d.dx, p[1] + d.dy], element.rotation);
      if (largeEnough(box)) onMove(d.id, box, gesture);
    } else onMove(d.id, { rotation: Math.round(((Math.atan2(p[1] - element.y, p[0] - element.x) * 180) / Math.PI - 90) * 2) / 2 }, gesture);
  };
  const press = (e: PointerEvent) => {
    if (!mainButton(e)) return;
    if (picking) return onPick(nearestEdge(toParcel(e)));
    fingers.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    svg.current?.setPointerCapture(e.pointerId);
    drag.current = null;
    if (paving) {
      if (fingers.current.size === 1 && paving.down(toParcel(e), pointer(e))) {
        paver.current = e.pointerId;
        pan.current = null;
        return;
      }
      // A second finger means zooming, so the first one puts nothing.
      if (paver.current !== null) paving.cancel();
      paver.current = null;
    }
    if (surface) {
      const at = toParcel(e);
      pan.current = null;
      return setSpan(fingers.current.size === 1 ? { from: at, to: at } : null);
    }
    pan.current = fingers.current.size === 1 ? { from: [e.clientX, e.clientY], moved: false, element: (e.target as Element).closest<SVGGElement>("[data-element]")?.dataset.element ?? null } : null;
  };
  const stop = (e: PointerEvent) => {
    if (!fingers.current.has(e.pointerId)) return;
    const held = drag.current;
    if (paver.current === e.pointerId) {
      paver.current = null;
      if (e.type === "pointerup") paving?.up(toParcel(e), pointer(e));
      else paving?.cancel();
    } else if (span) {
      setSpan(null);
      if (e.type === "pointerup") onDraw(span.from, toParcel(e));
    } else if (held) {
      drag.current = null;
      onSelect(held.id, true, held.moved);
      focus(held.id);
    } else if (pan.current && !pan.current.moved && fingers.current.size === 1) {
      if (armed && e.type === "pointerup") onPlant(armed.id, toParcel(e));
      else onSelect(editable ? null : pan.current.element, true);
    }
    fingers.current.delete(e.pointerId);
    pan.current = null;
  };

  const menu = (e: MouseEvent) => {
    if (!editable) return;
    e.preventDefault();
    if (only !== null || paving) return;
    // A finger that rests before it drags is a long press, not a wish to stop.
    if (waiting && (e.nativeEvent as globalThis.PointerEvent).pointerType === "touch") return;
    fingers.current.clear();
    drag.current = null;
    pan.current = null;
    setSpan(null);
    // While the drawing holds the pointer, the event names the drawing and not what lies under it.
    const target = (e.target === svg.current && document.elementFromPoint(e.clientX, e.clientY)) || (e.target as Element);
    onMenu(toParcel(e), [e.clientX, e.clientY], target.closest(".turn, .corners") ? selected : target.closest<SVGGElement>("[data-element]")?.dataset.element ?? null);
  };

  const key = (e: KeyboardEvent) => {
    const way = ARROWS[e.key];
    const by = e.shiftKey ? FINE_STEP_M : STEP_M;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (paving) {
      if (paving.key(e, camera.at, perPixel)) e.preventDefault();
      return;
    }
    if (waiting) {
      if (way) {
        e.preventDefault();
        const [x, y] = aim ?? camera.at;
        const to: Point = [x + way[0] * by, y + way[1] * by];
        setAim(to);
        setSpan((s) => s && { ...s, to });
      } else if ((e.key === "Enter" || e.key === " ") && aim) {
        e.preventDefault();
        if (surface && !span) setSpan({ from: aim, to: aim });
        else if (span) { setSpan(null); onDraw(span.from, aim); }
        else if (armed) onPlant(armed.id, aim);
        else onPick(nearestEdge(aim));
      }
      return;
    }
    const element = editable && elements.find((x) => x.id === (e.target as Element).closest<SVGGElement>("[data-element]")?.dataset.element);
    if (!element || (only !== null && (element.id !== only || !way))) return;
    if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      const box = (e.target as Element).getBoundingClientRect();
      onMenu([element.x, element.y], [box.x + box.width / 2, box.y + box.height / 2], element.id);
    } else if (e.key === "Enter" || e.key === " ") onSelect(element.id, true);
    else if (way || e.key.toLowerCase() === "r") {
      if (!e.repeat) gestures.current++;
      if (selected !== element.id) onSelect(element.id, true);
      onMove(element.id, way ? { x: cm(element.x + way[0] * by), y: cm(element.y + way[1] * by) } : { rotation: (element.rotation + (e.shiftKey ? -TURN_DEG : TURN_DEG)) % 360 }, `key-${gestures.current}`);
    } else if (e.key === "Delete" || e.key === "Backspace") onRemove(element.id);
    else return;
    e.preventDefault();
  };

  /** A finger covers the place that it points at. */
  const lens = paving?.touching ? (paving.aim?.at ?? (paving.corner !== null ? paving.drawn?.points[paving.corner] : undefined)) : undefined;
  const ghost = span && between(span.from, span.to, directionAt(card, span.from));
  const target = aim && (picking ? nearestEdge(aim) : aim);
  return (
    <div className="drawing" ref={box}>
      <svg ref={svg} viewBox={`${left} ${top} ${width} ${height}`} data-testid="drawing" role="group" tabIndex={-1} className={waiting || over || paving?.drawing ? "plot picking" : "plot"}
        aria-label={`${card.plots.length > 1 ? say(`Rzut terenu, działki ${plotNumbers(card.plots.map((p) => p.id)).join(", ")}`, `Drawing of the site, plots ${plotNumbers(card.plots.map((p) => p.id)).join(", ")}`) : say(`Rzut działki ${card.id}`, `Drawing of plot ${card.id}`)}${paving?.drawing ? say(". Strzałki przesuwają celownik, Enter stawia narożnik, K kończy kształt, Escape przerywa.", ". Arrows move the aim, Enter puts a corner, K finishes the shape, Escape stops.") : paving ? say(". Tab przechodzi po kostce i jej narożnikach, strzałki przesuwają narożnik.", ". Tab goes through the paving and its corners, arrows move a corner.") : editable && elements.length ? say(". Tab przechodzi po elementach, strzałki przesuwają o pół metra, z Shift o 10 cm, R obraca, Shift z F10 otwiera menu, Delete usuwa.", ". Tab goes through the elements, arrows move by half a metre, with Shift by 10 cm, R turns, Shift with F10 opens the menu, Delete removes.") : ""}`}
        onDragOver={(e) => { if (garden && e.dataTransfer.types.includes(PLANT_DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setOver(true); } }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { const id = e.dataTransfer.getData(PLANT_DRAG); setOver(false); if (id) { e.preventDefault(); onPlant(id, toParcel(e)); } }}
        onKeyDown={key} onContextMenu={menu} onPointerDown={press} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onPointerLeave={() => paving?.leave()}>
        <PlotScene {...scene} signs={signSpots(marks, perPixel, view)} view={view} perPixel={perPixel} onGrab={start} editable={editable} fixedShape={only !== null || paving !== null} reach={paving ? (e) => paving.mode === "fix" && canReshape(e) : undefined} />
        {paving && <PavingLayer paving={paving} perPixel={perPixel} view={view} />}
        {ghost && (
          <g className="ghost" data-testid="ghost">
            <polygon points={shapeOf({ id: "", kind: surface!, label: "", ...ghost }).map(([x, y]) => `${x},${-y}`).join(" ")} />
            <text x={ghost.x} y={-ghost.y} fontSize={unit * 1.15} strokeWidth={unit * 0.28} textAnchor="middle" dominantBaseline="central">{num(ghost.width, 1)} × {num(ghost.depth, 1)} m</text>
          </g>
        )}
        {target && (
          <g className="aim" data-testid="aim" transform={`translate(${target[0]} ${-target[1]})`}>
            <circle r={Math.max((armed?.spread ?? 0) / 2, unit * 0.8)} />
            <path d={`M${-unit * 1.6},0H${unit * 1.6}M0,${-unit * 1.6}V${unit * 1.6}`} />
          </g>
        )}
        <g transform={`translate(${left + unit * 2} ${top + unit * 2.4})`} className="north">
          <path d={`M0,${-unit * 1.4}L${unit * 0.7},${unit * 0.9}L0,${unit * 0.4}L${-unit * 0.7},${unit * 0.9}Z`} />
          <text y={unit * 2} fontSize={unit * 1.15} textAnchor="middle">N</text>
        </g>
        <g transform={`translate(${left + unit} ${top + height - unit})`} className="scale">
          <line x1={0} x2={bar} y1={0} y2={0} /><text x={bar / 2} y={-unit * 0.6} fontSize={unit * 1.05} textAnchor="middle">{num(bar, bar < 1 ? 1 : 0)} m</text>
        </g>
      </svg>
      {lens && (
        <svg className="plot lens" data-testid="lens" aria-hidden="true" viewBox={`${lens[0] - LENS_PX * perPixel} ${-lens[1] - LENS_PX * perPixel} ${2 * LENS_PX * perPixel} ${2 * LENS_PX * perPixel}`} style={toScreen(lens)[0] > (size[0] - covered) / 2 ? { left: 8 } : { right: 8 + covered }}>
          <PlotScene {...scene} view={view} perPixel={perPixel} fixedShape /><PavingLayer paving={paving!} perPixel={perPixel} view={view} still />
        </svg>
      )}
      {children?.({ toScreen, size, covered })}
    </div>
  );
}
