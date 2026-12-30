"use client";

import { useSay } from "language/react";
import { type PointerEvent, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { allSides, dimensionText, placeSides } from "@/lib/garden/dimensions";
import { labelPoints, sizeText } from "@/lib/garden/labels";
import { lookOf, type Moment } from "@/lib/garden/growth";
import type { Light, Species } from "@/lib/garden/catalogue";
import { lowFirst } from "@/lib/garden/order";
import { plantList } from "@/lib/garden/plants";
import { lightFor, shadowOf, solidsOf, sunMap, sunOn, treeAt } from "@/lib/garden/sun";
import { bounds, closestOnSegment, dist, type Point, type Polygon, type Ring } from "@/lib/geo/polygon";
import { buildableArea, shapeOf } from "@/lib/rules/check";
import { ORTHOPHOTO_MARGIN } from "@/lib/geo/photo";
import type { LayoutElement, ParcelCard } from "@/lib/types";
import { api, num, type PlanLayer } from "./api";
import { GardenDetails, PLANT_COLORS } from "./GardenElement";
import { PLANT_DRAG } from "./Palette";
import { START, TimeBar } from "./TimeBar";

const MARGIN = 9;
const MAX_ZOOM = 25;
const SCALE_BARS = [50, 20, 10, 5, 2, 1, 0.5];

interface Props {
  card: ParcelCard;
  elements: LayoutElement[];
  failing: Set<string>;
  verify: Set<string>;
  selected: string | null;
  access: Point | null;
  picking: boolean;
  /** Zone symbols of the chosen skill. */
  zones: string[] | undefined;
  garden: boolean;
  /** Null shows the garden grown, as it is designed. */
  moment: Moment | null;
  /** A plant chosen in the palette, waiting for its place. */
  armed: Species | null;
  /** What came of the last planting. */
  notice: string;
  onMoment: (m: Moment | null) => void;
  onPlant: (species: string, at: Point) => void;
  onOpen3D: (photo: boolean) => void;
  onSelect: (id: string | null) => void;
  onMove: (id: string, change: Partial<LayoutElement>) => void;
  onPick: (p: Point) => void;
}

const path = (rings: Polygon) => rings.map((r) => `M${r.map(([x, y]) => `${x.toFixed(3)},${(-y).toFixed(3)}`).join("L")}Z`).join("");
const line = (ring: Ring) => ring.map(([x, y]) => `${x},${-y}`).join(" ");
const upright = (angle: number) => (angle > 90 ? angle - 180 : angle <= -90 ? angle + 180 : angle);

type SunLayer = "none" | "shadow" | "hours";
const SUNNY: Record<Light, string> = { sun: "#ffc21f", half: "#e98a3c", shade: "#3d5a9c" };

export function Drawing({ card, elements, failing, verify, selected, access, picking, zones: allowed, garden, moment, armed, notice, onMoment, onPlant, onOpen3D, onSelect, onMove, onPick }: Props) {
  const say = useSay();
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; mode: "move" | "turn"; dx: number; dy: number; from: Point; moved: boolean } | null>(null);
  const fingers = useRef(new Map<number, { clientX: number; clientY: number }>());
  const pan = useRef<{ from: Point; moved: boolean } | null>(null);
  const [photo, setPhoto] = useState(true);
  const [labels, setLabels] = useState(true);
  const [zones, setZones] = useState(false);
  const [plan, setPlan] = useState(false);
  const [sunLayer, setSunLayer] = useState<SunLayer>("shadow");
  const [over, setOver] = useState(false);
  const [layer, setLayer] = useState<{ id: string; found?: PlanLayer; problem?: string } | null>(null);
  const loaded = layer?.id === card.id ? layer : null;
  useEffect(() => {
    if (!plan || !card.localPlan) return;
    let live = true;
    api.drawing(card.id).then((found) => { if (live) setLayer({ id: card.id, found }); }, (error: unknown) => { if (live) setLayer({ id: card.id, problem: error instanceof Error ? error.message : String(error) }); });
    return () => { live = false; };
  }, [plan, card.id, card.localPlan]);
  const b = useMemo(() => bounds(card.polygon[0]!), [card]);
  const buildable = useMemo(() => buildableArea(card, 4, allowed), [card, allowed]);
  const center: Point = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  const margin = Math.min(MARGIN, span * 0.15);
  const [camera, setCamera] = useState<{ at: Point; zoom: number }>({ at: center, zoom: 1 });
  const unit = span / 60 / camera.zoom;
  const width = (b.maxX - b.minX + 2 * margin) / camera.zoom;
  const height = (b.maxY - b.minY + 2 * margin) / camera.zoom;
  const left = camera.at[0] - width / 2;
  const top = -camera.at[1] - height / 2;
  const view = `${left} ${top} ${width} ${height}`;
  const bar = SCALE_BARS.find((s) => s <= width / 4) ?? 0.5;
  const colors = useMemo(() => new Map([...new Set(plantList(elements).map((p) => p.name.toLowerCase()))].map((name, i) => [name, PLANT_COLORS[i % PLANT_COLORS.length]!])), [elements]);

  const timed = garden && elements.length > 0 ? moment : null;
  const [month, years] = [timed?.month ?? 0, timed?.years ?? 0];
  const solids = useMemo(() => (month ? solidsOf(card, elements, { month, years }) : []), [card, elements, month, years]);
  const shadows = useMemo(() => {
    if (!timed || sunLayer !== "shadow") return [];
    const sun = sunOn(card, timed);
    return solids.map((s) => ({ thin: s.thin, d: shadowOf(s, sun).map((r) => path([r])).join("") }));
  }, [card, solids, timed, sunLayer]);
  const later = useDeferredValue(solids);
  const light = useMemo(() => (month && sunLayer === "hours" ? sunMap(card, later, month) : null), [card, later, month, sunLayer]);

  /** Zooms so that the point `p` stays under the pointer. */
  const zoomAt = (p: Point, factor: number) =>
    setCamera((c) => {
      const zoom = Math.min(MAX_ZOOM, Math.max(1, c.zoom * factor));
      const k = c.zoom / zoom;
      return zoom === 1 ? { at: center, zoom } : { at: [p[0] + (c.at[0] - p[0]) * k, p[1] + (c.at[1] - p[1]) * k], zoom };
    });
  const shift = (from: Point, to: Point) =>
    setCamera((c) => ({ ...c, at: [Math.min(b.maxX, Math.max(b.minX, c.at[0] + from[0] - to[0])), Math.min(b.maxY, Math.max(b.minY, c.at[1] + from[1] - to[1]))] }));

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

  const start = (e: PointerEvent, element: LayoutElement, mode: "move" | "turn") => {
    if (picking || armed || fingers.current.size > 0) return;
    e.stopPropagation();
    fingers.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    onSelect(element.id);
    const p = toParcel(e);
    drag.current = { id: element.id, mode, dx: element.x - p[0], dy: element.y - p[1], from: [e.clientX, e.clientY], moved: false };
    svg.current?.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const before = fingers.current.get(e.pointerId);
    if (before) fingers.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    if (before && fingers.current.size === 2) {
      const other = [...fingers.current].find(([id]) => id !== e.pointerId)![1];
      const apart = (p: { clientX: number; clientY: number }) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY) || 1;
      return zoomAt(toParcel({ clientX: (e.clientX + other.clientX) / 2, clientY: (e.clientY + other.clientY) / 2 }), apart(e) / apart(before));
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
    d.moved = true;
    const p = toParcel(e);
    const cm = (v: number) => Math.round(v * 100) / 100;
    if (d.mode === "move") onMove(d.id, { x: cm(p[0] + d.dx), y: cm(p[1] + d.dy) });
    else onMove(d.id, { rotation: Math.round(((Math.atan2(p[1] - element.y, p[0] - element.x) * 180) / Math.PI - 90) * 2) / 2 });
  };
  const pick = (e: PointerEvent) => {
    if (!picking) {
      fingers.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
      svg.current?.setPointerCapture(e.pointerId);
      drag.current = null;
      pan.current = fingers.current.size === 1 ? { from: [e.clientX, e.clientY], moved: false } : null;
      return;
    }
    const p = toParcel(e);
    const roads = card.edges.filter((x) => x.road);
    const candidates = (roads.length ? roads : card.edges).map((x) => closestOnSegment(p, x.segment));
    onPick(candidates.toSorted((q, r) => dist(p, q) - dist(p, r))[0]!);
  };

  const stop = (e: PointerEvent) => {
    if (pan.current && !pan.current.moved && fingers.current.size === 1) {
      if (armed && e.type === "pointerup") onPlant(armed.id, toParcel(e));
      else onSelect(null);
    }
    fingers.current.delete(e.pointerId);
    drag.current = null;
    pan.current = null;
  };

  const ordered = lowFirst(elements);
  const points = useMemo(() => (garden ? labelPoints(elements) : new Map<string, Point>()), [garden, elements]);
  const sides = useMemo(() => (garden && elements.length ? allSides(card, elements) : []), [garden, card, elements]);
  const lengths = useMemo(() => placeSides(sides, unit * 0.85, [...points.values()].map((at) => ({ at, radius: unit * 0.85 })), selected), [sides, unit, points, selected]);
  const current = elements.find((e) => e.id === selected);
  const handle = current && (() => {
    const t = ((current.rotation + 90) * Math.PI) / 180;
    const r = current.depth / 2 + unit * 2.4;
    return [current.x + Math.cos(t) * r, current.y + Math.sin(t) * r] as Point;
  })();

  return (
    <div className="drawing">
      <div className="layers">
        <label><input type="checkbox" checked={photo} onChange={(e) => setPhoto(e.target.checked)} /> {say("Zdjęcie lotnicze", "Aerial photo")}</label>
        {card.localPlan && card.localPlan.drawing !== false && <label><input type="checkbox" checked={plan} onChange={(e) => setPlan(e.target.checked)} /> {say("Rysunek planu", "Drawing of the plan")}</label>}
        {plan && !loaded && <small role="status">{say("Pobieram rysunek…", "Loading the drawing…")}</small>}
        {plan && loaded?.problem && <small role="alert">{loaded.problem}</small>}
        {!garden && <label><input type="checkbox" checked={zones} onChange={(e) => setZones(e.target.checked)} /> {say("Obszar zabudowy (4 m od granic)", "Buildable area (4 m from the boundaries)")}</label>}
        {garden && elements.length > 0 && <label><input type="checkbox" checked={!!moment} onChange={(e) => onMoment(e.target.checked ? START : null)} /> {say("Pora roku, wiek i słońce", "Season, age and sun")}</label>}
        {timed && (
          <select aria-label={say("Warstwa słońca", "Sun layer")} value={sunLayer} onChange={(e) => setSunLayer(e.target.value as SunLayer)}>
            <option value="shadow">{say("Cień o tej godzinie", "Shadow at this hour")}</option><option value="hours">{say("Godziny słońca w dniu", "Hours of sun in a day")}</option><option value="none">{say("Bez słońca", "No sun")}</option>
          </select>
        )}
        {light && <small className="sun-key">{([["sun", say("6 h i więcej", "6 h or more")], ["half", "3–6 h"], ["shade", say("poniżej 3 h", "under 3 h")]] as const).map(([k, t]) => <span key={k}><i style={{ background: SUNNY[k] }} />{t}</span>)}</small>}
        {garden && <label><input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> {say("Opisy i wymiary", "Labels and sizes")}</label>}
      </div>
      {garden && elements.length > 0 && <div className="open-3d"><button type="button" onClick={() => onOpen3D(false)}>{say("Spacer 3D", "3D walk")}</button><button type="button" onClick={() => onOpen3D(true)}>{say("Pokaż jak na zdjęciu", "Show as a photo")}</button></div>}
      {armed && <p className="arming" role="status">{say(`Wskaż miejsce: ${armed.name.pl}. Escape przerywa.`, `Choose a place: ${armed.name.en}. Escape cancels.`)}</p>}
      {!armed && notice && <p className="arming notice" role="status">{notice}</p>}
      {timed && <TimeBar card={card} moment={timed} onChange={onMoment} />}
      <div className="zoom" role="group" aria-label={say("Powiększenie", "Zoom")}>
        <button type="button" aria-label={say("Przybliż", "Zoom in")} onClick={() => zoomAt(camera.at, 1.5)} disabled={camera.zoom >= MAX_ZOOM}>+</button>
        <button type="button" aria-label={say("Oddal", "Zoom out")} onClick={() => zoomAt(camera.at, 1 / 1.5)} disabled={camera.zoom <= 1}>−</button>
        <button type="button" onClick={() => setCamera({ at: center, zoom: 1 })}>{say("Cała działka", "Whole plot")}</button>
      </div>
      {/* The drawing is also described by the inspector and the rule list, which work with a keyboard. */}
      <svg ref={svg} viewBox={view} data-testid="drawing" role="img" aria-label={say(`Rzut działki ${card.id}`, `Drawing of plot ${card.id}`)} className={picking || armed || over ? "picking" : camera.zoom > 1 ? "pannable" : ""}
        onDragOver={(e) => { if (garden && e.dataTransfer.types.includes(PLANT_DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setOver(true); } }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { const id = e.dataTransfer.getData(PLANT_DRAG); setOver(false); if (id) { e.preventDefault(); onPlant(id, toParcel(e)); } }}
        onPointerDown={pick} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop}>
        <defs>
          <pattern id="slabs" width={0.6} height={0.6} patternUnits="userSpaceOnUse"><rect width={0.6} height={0.6} fill="#dcc9ad" /><path d="M0,0H.6M0,0V.6" stroke="#b79f7d" strokeWidth={0.02} /></pattern>
          <pattern id="cobble" width={0.4} height={0.2} patternUnits="userSpaceOnUse"><rect width={0.4} height={0.2} fill="#cfd1d4" /><path d="M0,0H.4M0,.1H.4M0,0V.1M.2,.1V.2" stroke="#a9adb3" strokeWidth={0.015} /></pattern>
          <clipPath id="plot"><path d={path(card.polygon)} /></clipPath>
        </defs>
        {photo && (
          <image href={`/api/orthophoto?id=${encodeURIComponent(card.id)}`} x={b.minX - ORTHOPHOTO_MARGIN} y={-(b.maxY + ORTHOPHOTO_MARGIN)}
            width={b.maxX - b.minX + 2 * ORTHOPHOTO_MARGIN} height={b.maxY - b.minY + 2 * ORTHOPHOTO_MARGIN} preserveAspectRatio="none" opacity={elements.length && !garden ? 0.55 : 0.9} />
        )}
        {plan && loaded?.found && (({ image, box }) => <image href={image} data-testid="plan-layer" x={box.minX} y={-box.maxY} width={box.maxX - box.minX} height={box.maxY - box.minY} preserveAspectRatio="none" />)(loaded.found)}
        {card.neighbours.map((n, i) => <path key={`${n.id}-${i}`} d={path(n.polygon)} className="neighbour" />)}
        {card.buildings.map((x, i) => <path key={`${x.id}-${i}`} d={path(x.polygon)} className="existing"><title>{say("Budynek w ewidencji", "Building in the register")}</title></path>)}
        <path d={path(card.polygon)} className={garden && elements.length ? "lawn" : photo ? "parcel-fill photo" : "parcel-fill"} />
        {garden && elements.length > 0 && card.buildings.filter((x) => x.onParcel).map((x, i) => <path key={i} d={path(x.polygon)} className="house" />)}
        {zones && buildable.map((p, i) => <path key={i} d={path(p)} className="buildable" />)}
        {garden && ordered.map((e) => (
          <g key={e.id} className={`garden ${e.kind} ${e.existing ? "existing-part" : ""} ${failing.has(e.id) ? "fail" : ""} ${e.id === selected ? "selected" : ""}`} data-testid={`element-${e.id}`} onPointerDown={(event) => start(event, e, "move")}>
            <polygon points={line(shapeOf(e.kind === "tree" && timed ? treeAt(e, timed.years) : e))} className="ground" style={e.kind === "tree" && timed ? { fill: lookOf(e.plants?.[0]?.name ?? "", timed.month, "tree").fill } : undefined} />
            <GardenDetails element={e} colors={colors} moment={timed} />
            <title>{`${e.label}, ${dimensionText(e)}`}</title>
          </g>
        ))}
        {shadows.length > 0 && <g className="shadows" data-testid="shadows"><g>{shadows.filter((s) => !s.thin).map((s, i) => <path key={i} d={s.d} />)}</g><g className="thin">{shadows.filter((s) => s.thin).map((s, i) => <path key={i} d={s.d} />)}</g></g>}
        {light && <g className="sun-map" data-testid="sun-map" clipPath="url(#plot)">{light.cells.map(({ at: [x, y], hours }) => <rect key={`${x},${y}`} x={x - light.size / 2} y={-y - light.size / 2} width={light.size} height={light.size} fill={SUNNY[lightFor(hours)]} />)}</g>}
        {garden && labels && elements.map((e, i) => {
          const size = unit * 1.05;
          const [x, y] = points.get(e.id)!;
          const text = sizeText(e);
          const fits = !e.outline && e.kind !== "tree" && Math.min(e.width, e.depth) > size * 3 && (Math.abs(Math.sin((e.rotation * Math.PI) / 180)) < 0.5 ? e.width : e.depth) > Math.max(e.label.length, text.length) * size * 0.6;
          return fits ? (
            <g key={e.id} className="caption" strokeWidth={size * 0.28} textAnchor="middle"><text x={x} y={-y} fontSize={size}>{e.label}</text><text x={x} y={-y + size * 1.15} fontSize={size * 0.9}>{text}</text></g>
          ) : (
            <g key={e.id} className="badge" transform={`translate(${x} ${-y})`}><circle r={unit * 0.8} /><text fontSize={unit * 0.9} textAnchor="middle" dominantBaseline="central">{i + 1}</text></g>
          );
        })}
        {garden && labels && lengths.map(({ id, text, at: [x, y], angle }, i) => (
          <text key={i} x={x} y={-y} fontSize={unit * 0.85} strokeWidth={unit * 0.2} className="side" data-testid={id ? `side-${id}` : "side-house"} transform={`rotate(${-angle} ${x} ${-y})`} textAnchor="middle" dominantBaseline="central">{text}</text>
        ))}
        {!garden && ordered.map((e) => {
          const state = failing.has(e.id) ? "fail" : verify.has(e.id) ? "verify" : "";
          const angle = upright(((((e.rotation + 180) % 360) + 360) % 360) - 180);
          const size = Math.min(unit * 1.15, Math.max(e.width, e.depth) / Math.max(5, e.label.length * 0.66));
          const vertical = e.depth > e.width * 1.4;
          return (
            <g key={e.id} className={`element ${e.kind} ${state} ${e.id === selected ? "selected" : ""}`} data-testid={`element-${e.id}`} onPointerDown={(event) => start(event, e, "move")}>
              <polygon points={line(shapeOf(e))} />
              <text x={e.x} y={-e.y} fontSize={size} transform={`rotate(${upright(-angle + (vertical ? 90 : 0))} ${e.x} ${-e.y})`} textAnchor="middle" dominantBaseline="middle">{e.label}</text>
            </g>
          );
        })}
        {card.buildingLines.map((l, i) => <polyline key={i} points={line(l.points)} className="building-line"><title>{say("Nieprzekraczalna linia zabudowy", "Building line that must not be crossed")}</title></polyline>)}
        <path d={path(card.polygon)} className="boundary" />
        {card.edges.filter((e) => e.road).map((e, i) => <line key={i} x1={e.segment[0][0]} y1={-e.segment[0][1]} x2={e.segment[1][0]} y2={-e.segment[1][1]} className="road-edge"><title>{say("Granica z drogą", "Boundary with a road")}</title></line>)}
        {card.measurements.sides.map((s) => {
          const [p, q] = [card.polygon[0]![s.from]!, card.polygon[0]![s.to]!];
          const mid: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
          const normal: Point = [(q[1] - p[1]) / s.length, -(q[0] - p[0]) / s.length];
          const outward = (mid[0] - center[0]) * normal[0] + (mid[1] - center[1]) * normal[1] > 0 ? 1 : -1;
          const at: Point = [mid[0] + normal[0] * outward * unit * 1.7, mid[1] + normal[1] * outward * unit * 1.7];
          const angle = upright((-Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI);
          return <text key={s.from} x={at[0]} y={-at[1]} fontSize={unit * 1.7} className="dimension" transform={`rotate(${angle} ${at[0]} ${-at[1]})`} textAnchor="middle" dominantBaseline="middle">{num(s.length)}</text>;
        })}
        {current && handle && (
          <g className="turn" onPointerDown={(e) => start(e, current, "turn")}>
            <line x1={current.x} y1={-current.y} x2={handle[0]} y2={-handle[1]} />
            <circle cx={handle[0]} cy={-handle[1]} r={unit * 0.9} data-testid="turn-handle"><title>{say("Obróć", "Turn")}</title></circle>
          </g>
        )}
        {access && <g className="access"><circle cx={access[0]} cy={-access[1]} r={unit * 0.9} /><title>{say("Założone miejsce zjazdu", "Assumed access point")}</title></g>}
        <g transform={`translate(${left + width - unit * 2.5} ${top + unit * 3})`} className="north">
          <path d={`M0,${-unit * 1.6}L${unit * 0.8},${unit}L0,${unit * 0.4}L${-unit * 0.8},${unit}Z`} />
          <text y={unit * 2.6} fontSize={unit * 1.5} textAnchor="middle">N</text>
        </g>
        <g transform={`translate(${left + unit} ${top + height - unit * 1.2})`} className="scale">
          <line x1={0} x2={bar} y1={0} y2={0} /><text x={bar / 2} y={-unit * 0.7} fontSize={unit * 1.3} textAnchor="middle">{num(bar, bar < 1 ? 1 : 0)} m</text>
        </g>
      </svg>
    </div>
  );
}
