import { useSay } from "language/react";
import { type CSSProperties, type PointerEvent, useDeferredValue, useId, useMemo } from "react";
import type { Light } from "@/lib/garden/catalogue";
import { allSides, dimensionText, placeSides } from "@/lib/garden/dimensions";
import { covers, placeDistance, type Spot, textSpots } from "@/lib/garden/distanceLabel";
import { lookOf, type Moment } from "@/lib/garden/growth";
import { CORNERS, type Corner, cornerOf, hasCorners } from "@/lib/garden/handmade";
import { labelPoints, sizeText } from "@/lib/garden/labels";
import { lowFirst } from "@/lib/garden/order";
import { plantList } from "@/lib/garden/plants";
import { lightFor, shadowOf, solidsOf, sunMap, sunOn, treeAt } from "@/lib/garden/sun";
import { ORTHOPHOTO_MARGIN } from "@/lib/geo/photo";
import { type Box, bounds, capsule, type Point, type Polygon, type Ring, union } from "@/lib/geo/polygon";
import { buildableArea, shapeOf } from "@/lib/rules/check";
import { boundaryLimit, tooClose } from "@/lib/rules/garden";
import { wayToBoundary } from "@/lib/rules/place";
import { plotNumbers } from "@/lib/parcelId";
import { insideOf, morePlots } from "@/lib/site";
import type { LayoutElement, ParcelCard } from "@/lib/types";
import { num, type PlanLayer } from "./api";
import { GardenDetails, PLANT_COLORS } from "./GardenElement";

export type SunLayer = "none" | "shadow" | "hours";
export const SUNNY: Record<Light, string> = { sun: "#ffc21f", half: "#e98a3c", shade: "#3d5a9c" };
export interface Layers {
  photo: boolean;
  plan: boolean;
  area: boolean;
  labels: boolean;
}

const UNIT_PX = 12;
const GRID_M = 5;
const GRID_REACH_M = 60;
/** Below this size on the screen the corners would cover the element, which could not be dragged any more. */
const CORNERS_FROM_PX = 40;
/** Shorter sides, in text units, get their length only after zooming in. The table of sides has them all. */
const SHORT_SIDE = 2.6;
const path = (rings: Polygon) => rings.map((r) => `M${r.map(([x, y]) => `${x.toFixed(3)},${(-y).toFixed(3)}`).join("L")}Z`).join("");
const line = (ring: Ring) => ring.map(([x, y]) => `${x},${-y}`).join(" ");
const upright = (angle: number) => (angle > 90 ? angle - 180 : angle <= -90 ? angle + 180 : angle);

export function wholePlot(card: ParcelCard, [width, height]: readonly [number, number]): { at: Point; perPixel: number } {
  const b = bounds(card.polygon[0]!);
  const pad = width < 600 ? 34 : 46;
  return { at: [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2], perPixel: Math.max((b.maxX - b.minX) / Math.max(80, width - 2 * pad), (b.maxY - b.minY) / Math.max(80, height - 2 * pad)) };
}

export interface SceneProps {
  card: ParcelCard;
  elements: LayoutElement[];
  garden: boolean;
  layers: Layers;
  planLayer?: PlanLayer;
  zones?: string[];
  /** Null shows the garden grown, as it is designed. */
  moment: Moment | null;
  sunLayer: SunLayer;
  failing: Set<string>;
  verify: Set<string>;
  selected: string | null;
  access: Point | null;
  /** The element whose distance to the boundary is written on the plan, with the strip that its rule keeps free. */
  measured?: string | null;
  /** Where the element that is being moved stands now. */
  was?: LayoutElement | null;
}

interface Props extends SceneProps {
  perPixel: number;
  /** Absent in a picture that nobody edits. */
  onGrab?: (e: PointerEvent, element: LayoutElement, mode: "move" | "turn" | "size", corner?: Corner) => void;
  editable?: boolean;
  /** The element can be moved, but not turned or made larger. */
  fixedShape?: boolean;
  /** The keyboard and the pointer reach only these elements. */
  reach?: (e: LayoutElement) => boolean;
  signs?: Spot[];
  /** The part of the plot that is seen. */
  view?: Box;
}

export function PlotScene({ card, elements, garden, layers, planLayer, zones: allowed, moment, sunLayer, failing, verify, selected, access, measured = null, was = null, perPixel, onGrab, editable = false, fixedShape = false, reach, signs = [], view }: Props) {
  const say = useSay();
  const id = useId();
  const unit = perPixel * UNIT_PX;
  const b = useMemo(() => bounds(card.polygon[0]!), [card]);
  const center: Point = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
  const numbered = useMemo(() => (card.plots.length === 1 ? [] : plotNumbers(card.plots.map((p) => p.id)).map((number, i) => ({ number, at: insideOf(card.plots[i]!.polygon) }))), [card.plots]);
  const buildable = useMemo(() => buildableArea(card, 4, allowed), [card, allowed]);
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

  const ordered = lowFirst(elements);
  const points = useMemo(() => (garden ? labelPoints(elements) : new Map<string, Point>()), [garden, elements]);
  const sides = useMemo(() => (garden && layers.labels && elements.length ? allSides(card, elements) : []), [garden, layers.labels, card, elements]);
  const lengths = useMemo(() => placeSides(sides, unit * 0.9, [...points.values()].map((at) => ({ at, radius: unit * 0.85 })), selected), [sides, unit, points, selected]);
  const current = elements.find((e) => e.id === selected);
  const measuredElement = garden ? elements.find((e) => e.id === measured) : undefined;
  const way = measuredElement && wayToBoundary(card, measuredElement);
  const limit = (measuredElement && boundaryLimit(measuredElement)?.metres) ?? 0;
  const strip = useMemo(() => (limit ? union(card.edges.filter((e) => !e.road).map((e) => capsule(e.segment, limit))) : []), [card, limit]);
  const handle = current && !fixedShape && (() => {
    const t = ((current.rotation + 90) * Math.PI) / 180;
    const r = current.depth / 2 + unit * 2.4;
    return [current.x + Math.cos(t) * r, current.y + Math.sin(t) * r] as Point;
  })();
  const plotSides = card.measurements.sides.filter((side) => side.length > unit * SHORT_SIDE).map((side) => {
    const [p, q] = [card.polygon[0]![side.from]!, card.polygon[0]![side.to]!];
    const mid: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const normal: Point = [(q[1] - p[1]) / side.length, -(q[0] - p[0]) / side.length];
    const outward = (mid[0] - center[0]) * normal[0] + (mid[1] - center[1]) * normal[1] > 0 ? 1 : -1;
    const at: Point = [mid[0] + normal[0] * outward * unit * 1.3, mid[1] + normal[1] * outward * unit * 1.3];
    const angle = upright((-Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI);
    const text = `${num(side.length)} m`;
    return { key: side.from, text, at, angle, spots: textSpots(text, at, unit * 1.2, -angle) };
  });
  const distance = way && way.distance > 0.005 ? `${num(way.distance, 2)} m` : "";
  const badges = layers.labels ? elements.filter((e) => !(fixedShape && e.id === selected)).map((e) => ({ at: points.get(e.id)!, radius: unit * 0.85 })) : [];
  const distanceAt = way && distance ? placeDistance(distance, [way.from, way.to], unit * 1.5, { signs, texts: [...plotSides.flatMap((d) => d.spots), ...badges], shape: shapeOf(measuredElement!), view }) : null;
  const written = distanceAt ? textSpots(distance, distanceAt, unit * 1.5) : [];
  const state = (e: LayoutElement) => `${failing.has(e.id) ? "fail" : verify.has(e.id) ? "verify" : ""} ${e.id === selected ? "selected" : ""}`;
  const grip = (e: LayoutElement) => ({
    "data-element": e.id,
    ...(onGrab && { "data-testid": `element-${e.id}`, onPointerDown: (event: PointerEvent) => onGrab(event, e, "move") }),
    ...(editable && (!reach || reach(e)) && {
      tabIndex: 0, role: "button", "aria-pressed": e.id === selected,
      "aria-label": `${elements.indexOf(e) + 1}. ${e.label}, ${dimensionText(e)}${failing.has(e.id) ? say(", narusza regułę", ", breaks a rule") : verify.has(e.id) ? say(", do sprawdzenia", ", to check") : ""}`,
    }),
  });

  return (
    <g style={{ "--slabs": `url(#${id}slabs)`, "--cobble": `url(#${id}cobble)` } as CSSProperties}>
      <defs>
        <pattern id={`${id}slabs`} width={0.6} height={0.6} patternUnits="userSpaceOnUse"><rect width={0.6} height={0.6} className="slab" /><path d="M0,0H.6M0,0V.6" className="slab-line" strokeWidth={0.02} /></pattern>
        <pattern id={`${id}cobble`} width={0.4} height={0.2} patternUnits="userSpaceOnUse"><rect width={0.4} height={0.2} className="cobble" /><path d="M0,0H.4M0,.1H.4M0,0V.1M.2,.1V.2" className="cobble-line" strokeWidth={0.015} /></pattern>
        <pattern id={`${id}grid`} width={GRID_M} height={GRID_M} patternUnits="userSpaceOnUse"><path d={`M${GRID_M / 2 - 0.35},${GRID_M / 2}h.7M${GRID_M / 2},${GRID_M / 2 - 0.35}v.7`} className="grid-cross" strokeWidth={0.05} /></pattern>
        <clipPath id={`${id}plot`}><path d={path(card.polygon)} /></clipPath>
      </defs>
      {card.neighbours.map((n, i) => <path key={`${n.id}-${i}`} d={path(n.polygon)} className="near" />)}
      {!layers.photo && <rect x={b.minX - GRID_REACH_M} y={-b.maxY - GRID_REACH_M} width={b.maxX - b.minX + 2 * GRID_REACH_M} height={b.maxY - b.minY + 2 * GRID_REACH_M} fill={`url(#${id}grid)`} className="map-grid" />}
      {layers.photo && (([x, y, width, height]) => (
        <>
          <image href={`/api/orthophoto?id=${encodeURIComponent(card.id)}${morePlots(card) && `&plots=${encodeURIComponent(card.plots.map((p) => p.id).join(" "))}`}`} x={x} y={y} width={width} height={height} preserveAspectRatio="none" />
          <rect x={x} y={y} width={width} height={height} className={elements.length && !garden ? "photo-veil strong" : "photo-veil"} />
        </>
      ))([b.minX - ORTHOPHOTO_MARGIN, -(b.maxY + ORTHOPHOTO_MARGIN), b.maxX - b.minX + 2 * ORTHOPHOTO_MARGIN, b.maxY - b.minY + 2 * ORTHOPHOTO_MARGIN] as const)}
      {layers.plan && planLayer && (({ image, box }) => <image href={image} data-testid="plan-layer" x={box.minX} y={-box.maxY} width={box.maxX - box.minX} height={box.maxY - box.minY} preserveAspectRatio="none" />)(planLayer)}
      {layers.photo && card.neighbours.map((n, i) => <path key={`${n.id}-${i}`} d={path(n.polygon)} className="neighbour" />)}
      {card.buildings.map((x, i) => <path key={`${x.id}-${i}`} d={path(x.polygon)} className="existing"><title>{say("Budynek w ewidencji", "Building in the register")}</title></path>)}
      <path d={path(card.polygon)} className={garden && elements.length ? "lawn" : layers.photo || layers.plan ? "parcel-fill photo" : "parcel-fill"} />
      {garden && elements.length > 0 && card.buildings.filter((x) => x.onParcel).map((x, i) => <path key={i} d={path(x.polygon)} className="house" />)}
      {strip.length > 0 && <g className={measuredElement && way && tooClose(way.distance, measuredElement) ? (failing.has(measuredElement.id) ? "strip near-boundary" : "strip check-boundary") : "strip"} data-testid="strip" clipPath={`url(#${id}plot)`}>{strip.map((p, i) => <path key={i} d={path(p)} fillRule="evenodd" />)}</g>}
      {!garden && layers.area && buildable.map((p, i) => <path key={i} d={path(p)} className="buildable" />)}
      {garden && ordered.map((e) => (
        <g key={e.id} className={`garden ${e.kind} ${e.existing ? "existing-part" : ""} ${state(e)}`} {...grip(e)}>
          <polygon points={line(shapeOf(e.kind === "tree" && timed ? treeAt(e, timed.years) : e))} className="ground" style={e.kind === "tree" && timed ? { fill: lookOf(e.plants?.[0] ?? "", timed.month, "tree").fill } : undefined} />
          <GardenDetails element={e} colors={colors} moment={timed} />
          <title>{`${e.label}, ${dimensionText(e)}`}</title>
        </g>
      ))}
      {was && <polygon points={line(shapeOf(was))} className="was" data-testid="was" />}
      {shadows.length > 0 && <g className="shadows" data-testid="shadows"><g>{shadows.filter((s) => !s.thin).map((s, i) => <path key={i} d={s.d} />)}</g><g className="thin">{shadows.filter((s) => s.thin).map((s, i) => <path key={i} d={s.d} />)}</g></g>}
      {light && <g className="sun-map" data-testid="sun-map" clipPath={`url(#${id}plot)`}>{light.cells.map(({ at: [x, y], hours }) => <rect key={`${x},${y}`} x={x - light.size / 2} y={-y - light.size / 2} width={light.size} height={light.size} fill={SUNNY[lightFor(hours)]} />)}</g>}
      {garden && layers.labels && elements.map((e, i) => {
        if (fixedShape && e.id === selected) return null;
        const size = unit * 1.05;
        const [x, y] = points.get(e.id)!;
        const text = sizeText(e);
        const fits = !e.outline && e.kind !== "tree" && Math.min(e.width, e.depth) > size * 3 && (Math.abs(Math.sin((e.rotation * Math.PI) / 180)) < 0.5 ? e.width : e.depth) > Math.max(e.label.length, text.length) * size * 0.6;
        return fits ? (
          <g key={e.id} className="caption" strokeWidth={size * 0.28} textAnchor="middle"><text x={x} y={-y} fontSize={size}>{e.label}</text><text x={x} y={-y + size * 1.15} fontSize={size * 0.9}>{text}</text></g>
        ) : (
          <g key={e.id} className="badge" transform={`translate(${x} ${-y})`}><circle r={unit * 0.75} /><text fontSize={unit * 0.9} textAnchor="middle" dominantBaseline="central">{i + 1}</text></g>
        );
      })}
      {garden && layers.labels && lengths.filter((l) => !covers(written, textSpots(l.text, l.at, unit * 0.9, l.angle))).map(({ id: about, text, at: [x, y], angle }, i) => (
        <text key={i} x={x} y={-y} fontSize={unit * 0.9} strokeWidth={unit * 0.22} className="side" data-testid={about ? `side-${about}` : "side-house"} transform={`rotate(${-angle} ${x} ${-y})`} textAnchor="middle" dominantBaseline="central">{text}</text>
      ))}
      {!garden && ordered.map((e) => {
        const angle = upright(((((e.rotation + 180) % 360) + 360) % 360) - 180);
        const size = Math.min(unit * 1.15, Math.max(e.width, e.depth) / Math.max(5, e.label.length * 0.66));
        const vertical = e.depth > e.width * 1.4;
        return (
          <g key={e.id} className={`element ${e.kind} ${state(e)}`} {...grip(e)}>
            <polygon points={line(shapeOf(e))} />
            <text x={e.x} y={-e.y} fontSize={size} strokeWidth={size * 0.28} transform={`rotate(${upright(-angle + (vertical ? 90 : 0))} ${e.x} ${-e.y})`} textAnchor="middle" dominantBaseline="middle">{e.label}</text>
          </g>
        );
      })}
      {card.buildingLines.map((l, i) => <polyline key={i} points={line(l.points)} className="building-line"><title>{say("Nieprzekraczalna linia zabudowy", "Building line that must not be crossed")}</title></polyline>)}
      {card.joins.map(([p, q], i) => <line key={i} x1={p[0]} y1={-p[1]} x2={q[0]} y2={-q[1]} className="inner-line" data-testid="inner-line"><title>{say("Granica między działkami terenu", "Boundary between the plots of the site")}</title></line>)}
      {numbered.map(({ number, at: [x, y] }) => <text key={number} x={x} y={-y} fontSize={unit * 1.1} strokeWidth={unit * 0.25} className="plot-number" textAnchor="middle" dominantBaseline="central">{number}</text>)}
      <path d={path(card.polygon)} className="boundary" />
      {card.edges.filter((e) => e.road).map((e, i) => <line key={i} x1={e.segment[0][0]} y1={-e.segment[0][1]} x2={e.segment[1][0]} y2={-e.segment[1][1]} className="road-edge"><title>{say("Granica z drogą", "Boundary with a road")}</title></line>)}
      {plotSides.filter((d) => !covers(written, d.spots)).map((d) => <text key={d.key} x={d.at[0]} y={-d.at[1]} fontSize={unit * 1.2} className="dimension" transform={`rotate(${d.angle} ${d.at[0]} ${-d.at[1]})`} textAnchor="middle" dominantBaseline="middle">{d.text}</text>)}
      {way && distanceAt && (() => {
        const [p, q] = [way.from, way.to];
        const [u, v] = [(q[0] - p[0]) / way.distance, (q[1] - p[1]) / way.distance];
        const tick = ([x, y]: Point) => `M${x - v * unit * 0.5},${-(y + u * unit * 0.5)}L${x + v * unit * 0.5},${-(y - u * unit * 0.5)}`;
        return (
          <g className="measure" data-testid="measure">
            <path d={`M${p[0]},${-p[1]}L${q[0]},${-q[1]}${tick(p)}${tick(q)}`} />
            <text x={distanceAt[0]} y={-distanceAt[1]} fontSize={unit * 1.5} strokeWidth={unit * 0.35} textAnchor="middle" dominantBaseline="central">{distance}</text>
          </g>
        );
      })()}
      {onGrab && editable && current && handle && (
        <g className="turn" onPointerDown={(e) => onGrab(e, current, "turn")}>
          <line x1={current.x} y1={-current.y} x2={handle[0]} y2={-handle[1]} />
          <circle cx={handle[0]} cy={-handle[1]} r={unit * 0.85} data-testid="turn-handle"><title>{say("Obróć", "Turn")}</title></circle>
        </g>
      )}
      {onGrab && editable && !fixedShape && current && hasCorners(current) && Math.min(current.width, current.depth) / perPixel >= CORNERS_FROM_PX && (
        <g className="corners">{CORNERS.map((corner, i) => {
          const [x, y] = cornerOf(current, corner);
          return <rect key={i} x={x - unit * 0.45} y={-y - unit * 0.45} width={unit * 0.9} height={unit * 0.9} data-testid={`corner-${i}`} onPointerDown={(e) => onGrab(e, current, "size", corner)}><title>{say("Zmień rozmiar", "Change the size")}</title></rect>;
        })}</g>
      )}
      {access && <g className="access"><circle cx={access[0]} cy={-access[1]} r={unit * 0.8} /><title>{say("Założone miejsce zjazdu", "Assumed access point")}</title></g>}
    </g>
  );
}
