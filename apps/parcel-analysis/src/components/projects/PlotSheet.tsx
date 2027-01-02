import { useSay } from "language/react";
import { bounds, type Ring } from "@/lib/geo/polygon";
import type { ListedProject } from "@/lib/projectList";
import { type Box, type Edge, toEdge, widened } from "@/lib/sheetView";

const path = (rings: Ring[]) => rings.map((ring) => `M${ring.map(([x, y]) => `${x} ${-y}`).join("L")}Z`).join("");
/** Metres around the plot. */
const AROUND = 4;
/** Pixels. A marked element that is drawn smaller is a dot of this size. */
const SPOT = 12;
/** The large sheet on a phone, in pixels. */
const SMALLEST = { width: 340, height: 270 };

const plotBox = ({ ground }: ListedProject): Box => {
  const b = bounds(ground!.outline[0]!);
  return { minX: b.minX - AROUND, minY: b.minY - AROUND, maxX: b.maxX + AROUND, maxY: b.maxY + AROUND };
};
export const sizeOf = (project: ListedProject): [number, number] => {
  if (!project.ground) return [0, 0];
  const b = plotBox(project);
  return [b.maxX - b.minX, b.maxY - b.minY];
};

/** The plot from above. `size` in pixels keeps one scale for all small sheets. */
export function PlotSheet({ project, size, label }: { project: ListedProject; size?: { width: number; height: number; scale: number }; label: string }) {
  const say = useSay();
  const { ground, shapes, state } = project;
  if (!ground) return <p className="no-map" style={size && { width: size.width, height: size.height }}>{say("Brak zapisanego rysunku", "No saved drawing")}</p>;
  const numbers = state.kind === "broken" ? state.marked : [];
  const marked = numbers.map((i) => ({ ...shapes[i]!, box: bounds(shapes[i]!.ring) }));
  const own = plotBox(project);
  let view = own;
  if (size) {
    const [x, y, w, h] = [(own.minX + own.maxX) / 2, (own.minY + own.maxY) / 2, size.width / size.scale / 2, size.height / size.scale / 2];
    view = { minX: x - w, minY: y - h, maxX: x + w, maxY: y + h };
  } else view = widened(own, marked.map(({ box }) => box), AROUND);
  const [width, height] = [view.maxX - view.minX, view.maxY - view.minY];
  const pixel = size ? 1 / size.scale : Math.max(width / SMALLEST.width, height / SMALLEST.height);
  const arrows = marked.map(({ box }) => toEdge(view, box, 18 * pixel)).filter((edge) => edge !== null);
  const arrow = ({ x, y, angle }: Edge) => `translate(${x} ${-y}) rotate(${-angle}) scale(${pixel})`;
  return (
    <svg className="map" viewBox={`${view.minX} ${-view.maxY} ${width} ${height}`} width={size?.width} height={size?.height} role="img" aria-label={label}>
      <path className="near" d={path(ground.near)} />
      <path className="houses" d={path(ground.houses)} />
      <path className="ground" d={path(ground.outline)} fillRule="evenodd" />
      {ground.parts.length > 0 && <path className="parts" d={path(ground.parts)} />}
      {shapes.map(({ kind, ring }, i) => !numbers.includes(i) && <path key={i} className={kind} d={path([ring])} />)}
      {marked.map(({ kind, ring, box }, i) => (Math.max(box.maxX - box.minX, box.maxY - box.minY) < SPOT * pixel
        ? <path key={i} className="marked spot" d={`M${(box.minX + box.maxX) / 2} ${-(box.minY + box.maxY) / 2}h.001`} />
        : <path key={i} className={`${kind} marked`} d={path([ring])} />))}
      {arrows.map((edge, i) => <path key={i} className="off" d="M10 0L-8 9L-8 -9Z" transform={arrow(edge)} />)}
    </svg>
  );
}
