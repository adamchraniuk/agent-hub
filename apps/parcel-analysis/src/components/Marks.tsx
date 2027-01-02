import { useSay } from "language/react";
import { useEffect, useRef } from "react";
import type { Box, Point } from "@/lib/geo/polygon";
import { named } from "@/lib/names";
import type { Mark, Note } from "@/lib/rules/marks";
import type { Place } from "./Drawing";

const EDGE = 18;
const BUBBLE = { width: 292, height: 210 };
const LIFT = 24;
const SIGN_PX = 17;
/** Where the signs lie on the plot, so that nothing is written under them. */
export const signSpots = (marks: Mark[], perPixel: number, view: Box) => {
  const inside = (v: number, from: number, to: number) => Math.min(Math.max(v, from + EDGE * perPixel), to - EDGE * perPixel);
  return marks.map((m) => ({ at: [inside(m.at[0], view.minX, view.maxX), inside(m.at[1] + (m.elements.length > 1 ? 0 : LIFT) * perPixel, view.minY, view.maxY)] as Point, radius: SIGN_PX * perPixel }));
};

interface Props {
  place: Place;
  marks: Mark[];
  open: string | null;
  canUndo: boolean;
  onOpen: (id: string | null) => void;
  onUndo: () => void;
  /** Absent while the project is changing. */
  onTask?: (note: Note) => void;
}

export function Marks({ place: { toScreen, size: [width, height], covered }, marks, open, canUndo, onOpen, onUndo, onTask }: Props) {
  const say = useSay();
  const signs = useRef(new Map<string, HTMLButtonElement>());
  const bubble = useRef<HTMLDivElement>(null);
  const byHand = useRef(false);
  useEffect(() => {
    if (open && byHand.current) bubble.current?.focus({ preventScroll: true });
    byHand.current = false;
  }, [open]);
  const spots = marks.map((mark) => {
    const [x, y] = toScreen(mark.at);
    return { mark, x: Math.min(Math.max(x, EDGE), Math.max(EDGE, width - covered - EDGE)), y: Math.min(Math.max(y - (mark.elements.length > 1 ? 0 : LIFT), EDGE), height - EDGE) };
  });
  const shown = spots.find((s) => s.mark.id === open);
  const close = () => {
    if (shown) signs.current.get(shown.mark.id)?.focus({ preventScroll: true });
    onOpen(null);
  };
  return (
    <div className="marks">
      {spots.map(({ mark, x, y }) => (
        <button key={mark.id} type="button" className={`mark ${mark.status}`} style={{ left: x, top: y }} data-testid={`mark-${mark.id}`} aria-expanded={mark.id === open}
          ref={(node) => { if (node) signs.current.set(mark.id, node); else signs.current.delete(mark.id); }}
          aria-label={`${mark.status === "fail" ? say("Naruszona reguła", "Broken rule") : say("Do sprawdzenia", "To check")}: ${mark.notes.map((n) => named(n.title)).join(", ")}`}
          onClick={() => { byHand.current = true; onOpen(mark.id === open ? null : mark.id); }}>{mark.status === "fail" ? "!" : "?"}</button>
      ))}
      {shown && (
        <div ref={bubble} tabIndex={-1} className="bubble" role="group" aria-label={say("Reguła w tym miejscu", "The rule at this place")} data-testid="bubble"
          style={{ ...(shown.x > width - covered - BUBBLE.width ? { right: width - shown.x + 20 } : { left: shown.x + 20 }), ...(shown.y > height - BUBBLE.height ? { bottom: Math.max(8, height - shown.y - 16) } : { top: Math.max(8, shown.y - 16) }), maxHeight: height - 16 }}>
          {shown.mark.notes.map((n) => (
            <div key={n.id}>
              <strong>{named(n.title)}</strong>
              <p>{n.detail}</p>
              <small>{named(n.source)}</small>
              {n.status === "verify" && <button type="button" className="s" disabled={!onTask} onClick={() => onTask?.(n)}>{say("Dodaj zadanie", "Add a task")}</button>}
            </div>
          ))}
          <div className="row">
            {shown.mark.status === "fail" && canUndo && <button type="button" className="s" onClick={onUndo}>{say("Cofnij ruch", "Undo the move")}</button>}
            <button type="button" className="s" onClick={close}>{say("Zamknij", "Close")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
