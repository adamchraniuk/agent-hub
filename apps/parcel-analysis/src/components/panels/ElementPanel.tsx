import type { Both } from "language";
import { useLanguage, useSay } from "language/react";
import { useRef } from "react";
import type { LayoutElement, Wall } from "@/lib/types";

const WALLS: [Wall, Both][] = [["front", { pl: "przód", en: "front" }], ["right", { pl: "prawa", en: "right" }], ["back", { pl: "tył", en: "back" }], ["left", { pl: "lewa", en: "left" }]];
type Size = "x" | "y" | "width" | "depth" | "rotation" | "height";

interface Props {
  element: LayoutElement;
  busy: boolean;
  onMove: (id: string, change: Partial<LayoutElement>, gesture?: string) => void;
  onCount: (id: string, plant: number, by: number) => void;
  onRemove: (id: string) => void;
}

export function ElementPanel({ element: e, busy, onMove, onCount, onRemove }: Props) {
  const say = useSay();
  const language = useLanguage();
  const visits = useRef(0);
  const field = (key: Size, label: string, unit: string) => (
    <label key={key} className="f">{label}, {unit}
      <input type="number" step={key === "rotation" ? 0.5 : 0.1} value={e[key] === undefined ? "" : Math.round(e[key] * 100) / 100} disabled={busy} aria-label={label} onFocus={() => { visits.current++; }}
        onChange={({ target }) => { const v = Number(target.value); if (target.value !== "" && Number.isFinite(v) && (key === "x" || key === "y" || key === "rotation" || v > 0)) onMove(e.id, { [key]: v }, `${key}-${e.id}-${visits.current}`); }} />
    </label>
  );
  return (
    <div className="inspector" data-testid="inspector">
      <div className="pairs">
        {field("x", say("Położenie X", "Position X"), "m")}{field("y", say("Położenie Y", "Position Y"), "m")}{field("width", say("Szerokość", "Width"), "m")}{field("depth", say("Głębokość", "Depth"), "m")}{field("rotation", say("Obrót", "Rotation"), "°")}
        {["building", "carport", "gazebo", "shed"].includes(e.kind) && field("height", say("Wysokość", "Height"), "m")}
      </div>
      {(e.kind === "bed" || e.kind === "hedge") && <ul className="counts">{(e.plants ?? []).map((p, i) => <li key={`${p.name}-${i}`}><span>{p.name}</span><button type="button" className="s" disabled={busy} aria-label={say(`Mniej: ${p.name}`, `Fewer: ${p.name}`)} onClick={() => onCount(e.id, i, -1)}>−</button><strong>{p.count}</strong><button type="button" className="s" disabled={busy || p.count >= 300} aria-label={say(`Więcej: ${p.name}`, `More: ${p.name}`)} onClick={() => onCount(e.id, i, 1)}>+</button></li>)}</ul>}
      {e.kind === "building" && <fieldset disabled={busy}><legend>{say("Ściany z oknami lub drzwiami", "Walls with windows or doors")}</legend>{WALLS.map(([w, name]) => {
        const on = (e.openings ?? []).includes(w);
        return <label key={w} className="c"><input type="checkbox" checked={on} onChange={() => onMove(e.id, { openings: on ? e.openings!.filter((x) => x !== w) : [...(e.openings ?? []), w] })} /> {name[language]}</label>;
      })}</fieldset>}
      <button type="button" className="no" disabled={busy} onClick={() => onRemove(e.id)} title={say("Klawisz Backspace lub Delete", "Backspace or Delete key")}>{say("Usuń element", "Remove the element")}</button>
    </div>
  );
}
