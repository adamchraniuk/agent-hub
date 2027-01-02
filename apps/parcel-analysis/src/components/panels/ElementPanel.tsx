import type { Both } from "language";
import { useLanguage, useSay } from "language/react";
import { useRef, useState } from "react";
import { drawnPiece } from "@/lib/garden/pieces/drawn";
import type { Piece } from "@/lib/garden/pieces/piece";
import { FARTHEST, LONGEST, TALLEST } from "@/lib/rules/size";
import type { LayoutElement, Wall } from "@/lib/types";
import { PieceGallery } from "../PieceGallery";

const WALLS: [Wall, Both][] = [["front", { pl: "przód", en: "front" }], ["right", { pl: "prawa", en: "right" }], ["back", { pl: "tył", en: "back" }], ["left", { pl: "lewa", en: "left" }]];
type Size = "x" | "y" | "width" | "depth" | "rotation" | "height";
const RANGE: Record<Size, [number, number]> = { x: [-FARTHEST, FARTHEST], y: [-FARTHEST, FARTHEST], width: [0, LONGEST], depth: [0, LONGEST], height: [0, TALLEST], rotation: [-Infinity, Infinity] };
const fits = (key: Size, v: number) => Number.isFinite(v) && v >= RANGE[key][0] && v <= RANGE[key][1] && (v > 0 || RANGE[key][0] < 0);
/** Counted over all panels, because each new panel shares the history of changes with the last one. */
let visits = 0;

interface Props {
  element: LayoutElement;
  busy: boolean;
  /** Opens with the models to choose from. */
  choosing?: boolean;
  onMove: (id: string, change: Partial<LayoutElement>, gesture?: string) => void;
  onCount: (id: string, plant: number, by: number) => void;
  onReplace: (id: string, piece: Piece) => void;
  onRemove: (id: string) => void;
  /** Absent where a trial of another place is not offered. */
  onTry?: () => void;
  /** Absent for everything that has no corners to pull. */
  onReshape?: () => void;
}

export function ElementPanel({ element: e, busy, choosing = false, onMove, onReplace, onCount, onRemove, onTry, onReshape }: Props) {
  const say = useSay();
  const language = useLanguage();
  const visit = useRef(0);
  const [gallery, setGallery] = useState(choosing);
  const drawn = drawnPiece(e);
  const field = (key: Size, label: string, unit: string) => (
    <label key={key} className="f">{label}, {unit}
      <input type="number" step={key === "rotation" ? 0.5 : 0.1} value={e[key] === undefined ? "" : Math.round(e[key] * 100) / 100} disabled={busy} aria-label={label} onFocus={() => { visit.current = ++visits; }}
        onChange={({ target }) => { const v = Number(target.value); if (target.value !== "" && fits(key, v)) onMove(e.id, { [key]: v }, `${key}-${e.id}-${visit.current}`); }} />
    </label>
  );
  return (
    <div className="inspector" data-testid="inspector">
      {onTry && <button type="button" disabled={busy} onClick={onTry}>{say("Przymierz inne miejsce", "Try another place")}</button>}
      {onReshape && <button type="button" disabled={busy} onClick={onReshape}>{say("Popraw kształt", "Correct the shape")}</button>}
      <div className="pairs">
        {field("x", say("Położenie X", "Position X"), "m")}{field("y", say("Położenie Y", "Position Y"), "m")}{!e.line && <>{field("width", say("Szerokość", "Width"), "m")}{field("depth", say("Głębokość", "Depth"), "m")}</>}{field("rotation", say("Obrót", "Rotation"), "°")}
        {(e.piece || ["building", "carport", "gazebo", "shed"].includes(e.kind)) && field("height", say("Wysokość", "Height"), "m")}
      </div>
      {(e.kind === "bed" || e.kind === "hedge") && <ul className="counts">{(e.plants ?? []).map((p, i) => <li key={`${p.name}-${i}`}><span>{p.name}</span><button type="button" className="s" disabled={busy} aria-label={say(`Mniej: ${p.name}`, `Fewer: ${p.name}`)} onClick={() => onCount(e.id, i, -1)}>−</button><strong>{p.count}</strong><button type="button" className="s" disabled={busy || p.count >= 300} aria-label={say(`Więcej: ${p.name}`, `More: ${p.name}`)} onClick={() => onCount(e.id, i, 1)}>+</button></li>)}</ul>}
      {e.kind === "building" && <fieldset disabled={busy}><legend>{say("Ściany z oknami lub drzwiami", "Walls with windows or doors")}</legend>{WALLS.map(([w, name]) => {
        const on = (e.openings ?? []).includes(w);
        return <label key={w} className="c"><input type="checkbox" checked={on} onChange={() => onMove(e.id, { openings: on ? e.openings!.filter((x) => x !== w) : [...(e.openings ?? []), w] })} /> {name[language]}</label>;
      })}</fieldset>}
      {drawn && (
        <section data-testid="piece">
          <p><small>{e.piece === drawn.piece.id ? say("Model", "Model") : say("Bez wybranego modelu. W 3D stoi najbliższy", "No model chosen. In 3D the closest one stands here")}:</small> {drawn.piece.name[language]}</p>
          <button type="button" aria-expanded={gallery} disabled={busy} onClick={() => setGallery(!gallery)}>{say("Zmień model", "Change the model")}</button>
          {gallery && <PieceGallery set={drawn.piece.set} chosen={e.piece ?? null} disabled={busy} onChoose={(p) => onReplace(e.id, p)} />}
        </section>
      )}
      <button type="button" className="no" disabled={busy} onClick={() => onRemove(e.id)} title={say("Klawisz Backspace lub Delete", "Backspace or Delete key")}>{say("Usuń element", "Remove the element")}</button>
    </div>
  );
}
