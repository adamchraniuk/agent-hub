import { useSay } from "language/react";
import { bounds, type Ring } from "@/lib/geo/polygon";
import type { ListedProject } from "@/lib/projectList";

const path = (rings: Ring[]) => rings.map((ring) => `M${ring.map(([x, y]) => `${x} ${-y}`).join("L")}Z`).join("");
/** Metres around the plot. */
export const AROUND = 4;
export const sizeOf = ({ ground }: ListedProject): [number, number] => {
  if (!ground) return [0, 0];
  const b = bounds(ground.outline[0]!);
  return [b.maxX - b.minX + 2 * AROUND, b.maxY - b.minY + 2 * AROUND];
};

/** The plot from above. `size` in pixels keeps one scale for all small sheets. */
export function PlotSheet({ project, size, label }: { project: ListedProject; size?: { width: number; height: number; scale: number }; label: string }) {
  const say = useSay();
  const { ground, shapes, state } = project;
  if (!ground) return <p className="no-map" style={size && { width: size.width, height: size.height }}>{say("Brak zapisanego rysunku", "No saved drawing")}</p>;
  const b = bounds(ground.outline[0]!);
  const [width, height] = size ? [size.width / size.scale, size.height / size.scale] : sizeOf(project);
  const box = [(b.minX + b.maxX - width) / 2, (-b.minY - b.maxY - height) / 2, width, height];
  const marked = state.kind === "broken" ? state.marked : [];
  return (
    <svg className="map" viewBox={box.join(" ")} width={size?.width} height={size?.height} role="img" aria-label={label}>
      <path className="near" d={path(ground.near)} />
      <path className="houses" d={path(ground.houses)} />
      <path className="ground" d={path(ground.outline)} fillRule="evenodd" />
      {ground.parts.length > 0 && <path className="parts" d={path(ground.parts)} />}
      {shapes.map(({ kind, ring }, i) => <path key={i} className={marked.includes(i) ? `${kind} marked` : kind} d={path([ring])} />)}
    </svg>
  );
}
