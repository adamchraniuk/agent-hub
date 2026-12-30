import type { Both, Say } from "language";
import { useLanguage, useSay } from "language/react";
import { type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import type { Species } from "@/lib/garden/catalogue";
import { GROWN } from "@/lib/garden/growth";
import { SEASON_STATES, type SeasonState } from "@/lib/garden/looks/look";
import type { Piece } from "@/lib/garden/pieces/piece";
import type { LookStudio, PlantShot, Shot } from "./lookStudio";
import { borrowStudio } from "./sharedStudio";

export const STATE_NAMES: Record<SeasonState, Both> = { leaves: { pl: "Liście", en: "Leaves" }, bloom: { pl: "Kwitnienie", en: "Bloom" }, autumn: { pl: "Jesień", en: "Autumn" }, winter: { pl: "Zima", en: "Winter" } };
export interface Time { state: SeasonState; years: number }

const ageOf = (years: number, say: Say) => (years === 0 ? say("po posadzeniu", "just planted") : years >= GROWN ? say("dorosły", "grown") : say(`${years} ${years === 1 ? "rok" : years < 5 ? "lata" : "lat"}`, `${years} ${years === 1 ? "year" : "years"}`));

/** One studio for the whole page, made when it is needed. Null until it is ready, false when the browser has no WebGL. */
export function useStudio(needed = true): LookStudio | null | false {
  const [studio, setStudio] = useState<LookStudio | null | false>(null);
  useEffect(() => {
    if (!needed) return;
    let open = true;
    const { studio: shared, giveBack } = borrowStudio();
    shared.then((s) => { if (open) setStudio(s); }).catch((e: unknown) => { console.error(e); if (open) setStudio(false); });
    return () => { open = false; giveBack(); setStudio(null); };
  }, [needed]);
  return studio;
}

function usePainted(studio: LookStudio | null | false, shot: Shot) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const here = canvas.current;
    if (!studio || !here) return;
    const paint = () => studio.paint(here, shot);
    paint();
    const resized = new ResizeObserver(paint);
    resized.observe(here);
    return () => { resized.disconnect(); studio.forget(here); };
  }, [studio, shot]);
  return canvas;
}
const useShot = (studio: LookStudio | null | false, { species, state, years, turn }: PlantShot) =>
  usePainted(studio, useMemo(() => ({ species, state, years, turn }), [species, state, years, turn]));

/** Only for the eye: what stands around it names the Piece. */
export function PieceOnTile({ studio, piece }: { studio: LookStudio | null | false; piece: Piece }) {
  return <canvas ref={usePainted(studio, useMemo(() => ({ piece }), [piece]))} aria-hidden="true" />;
}

/** Only for the eye: what stands around it names the plant. */
export function LookOnTile({ studio, species }: { studio: LookStudio | null | false; species: Species }) {
  return <canvas ref={useShot(studio, { species, state: species.bloom ? "bloom" : "leaves", years: GROWN })} aria-hidden="true" />;
}

export function LookPicture({ studio, species, time: { state, years }, turn, onTurn }: { studio: LookStudio | null | false; species: Species; time: Time; turn?: number; onTurn?: (by: number) => void }) {
  const language = useLanguage();
  const say = useSay();
  const canvas = useShot(studio, { species, state, years, turn });
  const held = useRef<number | null>(null);
  const move = (e: PointerEvent) => {
    if (held.current === null) return;
    onTurn?.((e.clientX - held.current) * 0.012);
    held.current = e.clientX;
  };
  const gone = state === "winter" && species.form === "perennial" && !species.evergreen;
  const note = studio === false ? say("Ta przeglądarka nie pokaże widoku 3D.", "This browser cannot show the 3D view.") : gone ? say("Zimą nie ma nic nad ziemią", "Nothing above the ground in winter") : state === "bloom" && !species.bloom ? say("Bez ozdobnych kwiatów", "No showy flowers") : "";
  return (
    <span className="look">
      <canvas ref={canvas} role="img" aria-label={`${species.name[language] || say("Nowy gatunek", "New species")}, ${STATE_NAMES[state][language].toLowerCase()}, ${ageOf(years, say)}`} className={onTurn && "turning"}
        onPointerDown={onTurn && ((e) => { e.currentTarget.setPointerCapture(e.pointerId); held.current = e.clientX; })} onPointerMove={onTurn && move} onPointerUp={() => { held.current = null; }} onPointerCancel={() => { held.current = null; }} />
      {note && <small>{note}</small>}
    </span>
  );
}

export function TimeOfLook({ time, onChange }: { time: Time; onChange: (t: Time) => void }) {
  const say = useSay();
  const language = useLanguage();
  const shown = ageOf(time.years, say);
  return (
    <div className="look-time" role="group" aria-label={say("Pora roku i wiek", "Season and age")}>
      <span className="states">{SEASON_STATES.map((state) => <button key={state} type="button" aria-pressed={time.state === state} onClick={() => onChange({ ...time, state })}>{STATE_NAMES[state][language]}</button>)}</span>
      <label><span>{say("Wiek", "Age")} <strong>{shown}</strong></span><input type="range" min={0} max={GROWN} step={1} value={time.years} aria-label={say("Wiek", "Age")} aria-valuetext={shown} onChange={(e) => onChange({ ...time, years: Number(e.target.value) })} /></label>
    </div>
  );
}
