import { plantsOf } from "@/lib/garden/plants";
import { formOf, grownPart, lookOf, type Moment } from "@/lib/garden/growth";
import type { Furniture, LayoutElement } from "@/lib/types";

export const PLANT_COLORS = ["#5f8f4e", "#a56fb0", "#d98aa0", "#e2b84a", "#6fa8a0", "#c9704f", "#8d9f3f", "#7d86c4", "#b9b58a", "#4e7a66"];

const chairs = (w: number, d: number) => {
  const n = Math.max(1, Math.round((w - 0.6) / 0.75));
  return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * 0.7).flatMap((x) => [[x, -d / 2 + 0.3], [x, d / 2 - 0.3]] as const);
};

/** Seen from above, in metres, inside a box `w` by `d` around the centre. */
function Item({ item, w, d }: { item: Furniture | undefined; w: number; d: number }) {
  const [long, short] = [Math.max(w, d), Math.min(w, d)];
  const turned = d > w ? "rotate(90)" : undefined;
  const box = <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={Math.min(w, d) * 0.1} className="wood" />;
  switch (item) {
    case "dining":
      return (
        <g transform={turned}>
          {chairs(long, short).map(([x, y], i) => <rect key={i} x={x - 0.23} y={y - 0.23} width={0.46} height={0.46} rx={0.1} className="cushion" />)}
          <rect x={-long / 2 + 0.3} y={-Math.max(0.35, short / 2 - 0.85)} width={long - 0.6} height={2 * Math.max(0.35, short / 2 - 0.85)} rx={0.06} className="wood" />
        </g>
      );
    case "lounge":
      return (
        <g transform={turned}>
          <path d={`M${-long / 2},${-short / 2}h${long}v0.8h${-(long - 0.8)}v${short - 0.8}h-0.8Z`} className="cushion" />
          <rect x={-long / 2 + 1.1} y={-short / 2 + 1.1} width={Math.max(0.4, long - 1.5)} height={Math.max(0.4, short - 1.5)} rx={0.08} className="wood" />
        </g>
      );
    case "lounger":
      return <g transform={turned}><rect x={-long / 2} y={-short / 2} width={long} height={short} rx={0.12} className="cushion" /><line x1={long / 2 - 0.55} x2={long / 2 - 0.55} y1={-short / 2} y2={short / 2} className="seam" /></g>;
    case "hammock":
      return <g transform={turned}><path d={`M${-long / 2},0Q0,${-short} ${long / 2},0Q0,${short} ${-long / 2},0Z`} className="cushion" /><line x1={-long / 2} x2={long / 2} y1={0} y2={0} className="seam" /></g>;
    case "firepit":
      return <><ellipse rx={w / 2} ry={d / 2} className="stone" /><ellipse rx={w / 3.2} ry={d / 3.2} className="ember" /></>;
    case "trampoline":
      return <><ellipse rx={w / 2} ry={d / 2} className="rim" /><ellipse rx={w / 2 - 0.25} ry={d / 2 - 0.25} className="mat" /></>;
    case "sandbox":
      return <>{box}<rect x={-w / 2 + 0.12} y={-d / 2 + 0.12} width={Math.max(0.1, w - 0.24)} height={Math.max(0.1, d - 0.24)} className="sand" /></>;
    case "swing":
      return <g transform={turned}><path d={`M${-long / 2},${-short / 2}V${short / 2}M${long / 2},${-short / 2}V${short / 2}M${-long / 2},0H${long / 2}`} className="frame" />{[-0.25, 0.25].map((t) => <rect key={t} x={long * t - 0.22} y={-0.1} width={0.44} height={0.2} className="wood" />)}</g>;
    case "grill":
      return <><rect x={-w / 2} y={-d / 2} width={w} height={d} rx={0.05} className="metal" /><rect x={-w / 4} y={-d / 3} width={w / 2} height={(d * 2) / 3} className="ember" /></>;
    case "planter":
      return <>{box}<rect x={-w / 2 + 0.08} y={-d / 2 + 0.08} width={Math.max(0.1, w - 0.16)} height={Math.max(0.1, d - 0.16)} className="soil" /></>;
    case "rain-barrel":
      return <ellipse rx={w / 2} ry={d / 2} className="metal" />;
    default:
      return <g transform={turned}><rect x={-long / 2} y={-short / 2} width={long} height={short} rx={0.04} className="wood" />{short > 0.3 && <line x1={-long / 2} x2={long / 2} y1={0} y2={0} className="seam" />}</g>;
  }
}

function Car({ w, d }: { w: number; d: number }) {
  const [long, short] = [Math.max(w, d), Math.min(w, d)];
  if (long < 4.4 || short < 2) return null;
  return (
    <g transform={d > w ? "rotate(90)" : undefined} className="car">
      <rect x={-2.2} y={-0.9} width={4.4} height={1.8} rx={0.45} />
      <rect x={-1.1} y={-0.74} width={2.1} height={1.48} rx={0.25} className="glass" />
    </g>
  );
}

/** The drawing of one garden element on top of its ground shape. */
export function GardenDetails({ element: e, colors, moment = null }: { element: LayoutElement; colors: Map<string, string>; moment?: Moment | null }) {
  const place = `translate(${e.x} ${-e.y}) rotate(${-e.rotation})`;
  if (moment && (e.kind === "bed" || e.kind === "hedge"))
    return <>{plantsOf(e).map((p, i) => {
      const plant = e.plants![p.plant]!;
      const form = formOf(plant);
      const look = lookOf(plant.name, moment.month, form);
      return <circle key={i} cx={p.at[0]} cy={-p.at[1]} r={p.radius * 0.94 * (look.gone ? 0.15 : e.existing ? 1 : grownPart(form, moment.years))} fill={look.fill} className={look.bare ? "plant bare" : "plant"} />;
    })}</>;
  if (e.kind === "bed" || e.kind === "hedge")
    return <>{plantsOf(e).map((p, i) => <circle key={i} cx={p.at[0]} cy={-p.at[1]} r={p.radius * 0.94} fill={colors.get(e.plants![p.plant]!.name.toLowerCase()) ?? "#5f8f4e"} className="plant" />)}</>;
  if (e.kind === "furniture") return <g transform={place} className="item"><Item item={e.item} w={e.width} d={e.depth} /></g>;
  if (e.kind === "tree") return <circle cx={e.x} cy={-e.y} r={Math.max(0.12, e.width * 0.05)} className="trunk" />;
  if (e.kind === "carport" || e.kind === "gazebo" || e.kind === "shed") {
    const [w, d] = [e.width / 2, e.depth / 2];
    const ridge = Math.max(0, Math.abs(w - d));
    const [a, b] = w > d ? [[-ridge, 0], [ridge, 0]] as const : [[0, -ridge], [0, ridge]] as const;
    return (
      <g transform={place} className="item">
        {e.kind === "carport" ? (
          <><Car w={e.width} d={e.depth} />{[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y], i) => <rect key={i} x={x! * (w - 0.12) - 0.07} y={y! * (d - 0.12) - 0.07} width={0.14} height={0.14} className="post" />)}</>
        ) : <path d={`M${-w},${-d}L${a[0]},${a[1]}L${w > d ? -w : w},${w > d ? d : -d}M${w},${d}L${b[0]},${b[1]}L${w > d ? w : -w},${w > d ? -d : d}M${a[0]},${a[1]}L${b[0]},${b[1]}`} className="roof" />}
      </g>
    );
  }
  if (e.kind === "parking") return <g transform={place} className="item"><Car w={e.width} d={e.depth} /></g>;
  return null;
}
