import { useSay } from "language/react";
import { lengthOfSide, middleOf, sidesOfDrawn } from "@/lib/garden/paving";
import { type Box, dist, type Point, type Segment } from "@/lib/geo/polygon";
import { shapeOf } from "@/lib/rules/check";
import { num } from "./api";
import type { Paving } from "./usePaving";

const GRIP_PX = 22;
const ADD_PX = 15;
/** Corners of a soft line that lie closer than this are shown after zooming in. */
const APART_PX = 18;
const SIDE_FOR_ADD_PX = 56;
const SIDE_FOR_TEXT_PX = 42;
const LETTER_PX = 7.4;
const line = (points: Point[]) => points.map(([x, y]) => `${x},${-y}`).join(" ");

interface Props {
  paving: Paving;
  perPixel: number;
  view: Box;
  /** A picture under the magnifier, which nobody can touch. */
  still?: boolean;
}

/** Points, sides and lengths of the paving that is being drawn or corrected, over the plan. */
export function PavingLayer({ paving, perPixel: px, view, still = false }: Props) {
  const say = useSay();
  const named = (id: string) => (still ? {} : { "data-testid": id });
  const grip = (label: string) => (still ? {} : { tabIndex: 0, role: "button", "aria-label": label });
  const text = (at: Point, words: string, anchor: "middle" | "start" = "middle") => <text x={at[0]} y={-at[1]} fontSize={px * 14} strokeWidth={px * 4} textAnchor={anchor} dominantBaseline="central">{words}</text>;
  const label = (at: Point, words: string) => {
    const left = at[0] > (view.minX + view.maxX) / 2;
    const low = at[1] < view.minY + 50 * px;
    const long = words.length * LETTER_PX * px;
    const from = Math.max(view.minX + 6 * px, Math.min(view.maxX - long - 6 * px, left ? at[0] - 14 * px - long : at[0] + 14 * px));
    return text([from, at[1] + (low ? 26 : -26) * px], words, "start");
  };
  const guides = (all: Segment[]) => all.map(([a, b], i) => {
    const length = dist(a, b) || 1;
    const far = (view.maxX - view.minX + view.maxY - view.minY) / length;
    const [dx, dy] = [(b[0] - a[0]) * far, (b[1] - a[1]) * far];
    return <polyline key={i} points={line([[a[0] - dx, a[1] - dy], [b[0] + dx, b[1] + dy]])} className="guide" />;
  });

  if (paving.drawing) {
    const { aim, draft, sketch, sketched } = paving;
    const points = sketched?.points ?? [];
    const open = paving.mode === "path";
    const half = (sketched?.line?.width ?? 0) / 2;
    return (
      <g className="paving-draft" {...named("paving-draft")}>
        {sketch && <polygon points={line(shapeOf(sketch))} className={`sketch ${sketch.kind}`} />}
        {points.length > 1 && <polyline points={line(points)} className={open ? "drawn middle" : "drawn"} />}
        {guides(aim?.guides ?? [])}
        {points.slice(1).map((b, i) => {
          const a = points[i]!;
          const length = dist(a, b);
          if (length < SIDE_FOR_TEXT_PX * px) return null;
          const [x, y] = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
          const [m, away] = [middleOf([a, b]), half + (14 + 14 * Math.abs(x)) * px];
          return <g key={i}>{text([m[0] + x * away, m[1] + y * away], `${num(length, 2)} m`)}</g>;
        })}
        {draft.map(([x, y], i) => <circle key={i} cx={x} cy={-y} r={(i === 0 && !open && draft.length > 2 ? 9 : 5.5) * px} className={aim?.end && i === (open ? draft.length - 1 : 0) ? "point end" : "point"} />)}
        {aim && <path d={`M${aim.at[0] - 9 * px},${-aim.at[1]}h${18 * px}M${aim.at[0]},${-aim.at[1] - 9 * px}v${18 * px}`} className="cross" {...named("paving-aim")} />}
        {aim && (aim.end || aim.why) && label(aim.at, aim.end ? (paving.touching ? say("puść, aby zakończyć", "let go to finish") : say("kliknij, aby zakończyć", "click to finish")) : aim.why)}
      </g>
    );
  }

  const { drawn, corner, element, snapped } = paving;
  if (!drawn || !element) return null;
  let last: Point | null = null;
  return (
    <g className="paving-grips" {...named("paving-grips")}>
      {drawn.line?.round && drawn.points.length > 2 && <polyline points={line(drawn.points)} className="guide" />}
      {guides(snapped?.guides ?? [])}
      {sidesOfDrawn(drawn).map((side, i) => {
        if (lengthOfSide(side) < SIDE_FOR_ADD_PX * px) return null;
        const [x, y] = middleOf(side);
        return (
          <g key={`side-${i}`} className="add-corner" data-side={i} {...named(`side-add-${i}`)} {...grip(say(`Dodaj narożnik na boku ${i + 1}`, `Add a corner on side ${i + 1}`))}>
            <circle cx={x} cy={-y} r={ADD_PX * px} className="reach" /><circle cx={x} cy={-y} r={7 * px} className="dot" />
            <path d={`M${x - 3.5 * px},${-y}h${7 * px}M${x},${-y - 3.5 * px}v${7 * px}`} />
          </g>
        );
      })}
      {drawn.points.map((p, i) => {
        if (i !== corner && last && dist(last, p) < APART_PX * px) return null;
        last = p;
        return (
          <g key={`corner-${i}`} className={i === corner ? "grip chosen" : "grip"} data-corner={i} {...named(`paving-corner-${i}`)} {...grip(say(`Narożnik ${i + 1} z ${drawn.points.length}`, `Corner ${i + 1} of ${drawn.points.length}`))} aria-pressed={still ? undefined : i === corner}>
            <circle cx={p[0]} cy={-p[1]} r={GRIP_PX * px} className="reach" /><circle cx={p[0]} cy={-p[1]} r={7.5 * px} className="dot" />
          </g>
        );
      })}
      {snapped?.why && corner !== null && label(drawn.points[corner]!, snapped.why)}
    </g>
  );
}
