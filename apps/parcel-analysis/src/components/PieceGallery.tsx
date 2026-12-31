import type { Both } from "language";
import { useLanguage, useSay } from "language/react";
import { memo, type ReactNode, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { findPieces, MATERIAL_NAMES, SET_NAMES, STYLE_NAMES } from "@/lib/garden/pieces/find";
import { knownPieces } from "@/lib/garden/pieces/known";
import { type Material, type Piece, PIECE_SETS, type PieceSet, type Style } from "@/lib/garden/pieces/piece";
import { num } from "./api";
import { PieceOnTile, useStudio } from "./LookPicture";
import type { LookStudio } from "./lookStudio";
import { PLANT_DRAG } from "./Palette";

/** Tiles this close to the visible part of the list are drawn before they are scrolled to. */
const AHEAD = "150px";

export const Picture = memo(function Picture({ piece, studio, onDraw }: { piece: Piece; studio: LookStudio | null | false; onDraw: (needed: true) => void }) {
  const [near, setNear] = useState(false);
  const place = useRef<HTMLElement>(null);
  useEffect(() => {
    const here = place.current;
    if (near || !here) return;
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      setNear(true);
      onDraw(true);
    }, { root: here.closest(".palette, .details, .choices"), rootMargin: AHEAD });
    seen.observe(here);
    return () => seen.disconnect();
  }, [near, onDraw]);
  return near && studio !== false ? <PieceOnTile studio={studio} piece={piece} /> : <i ref={place} />;
});

interface TilesProps {
  shown: Piece[];
  chosen: string | null;
  disabled: boolean;
  studio: LookStudio | null | false;
  draggable: boolean;
  onDraw: (needed: true) => void;
  onChoose: (piece: Piece, byKey: boolean) => void;
  onDrag: () => void;
}

/** Kept apart, because up to 800 tiles must not be made again at each step of a drag on the drawing. */
const Tiles = memo(function Tiles({ shown, chosen, disabled, studio, draggable, onDraw, onChoose, onDrag }: TilesProps) {
  const language = useLanguage();
  return (
    <ul className={draggable ? "palette things" : "palette grid"}>
      {shown.map((p) => (
        <li key={p.id}>
          <button type="button" draggable={draggable && !disabled} disabled={disabled} aria-pressed={chosen === p.id} data-piece={p.id} onClick={(e) => onChoose(p, e.detail === 0)}
            onDragStart={draggable ? (e) => { e.dataTransfer.setData(PLANT_DRAG, p.id); e.dataTransfer.effectAllowed = "copy"; onDrag(); } : undefined}>
            <Picture piece={p} studio={studio} onDraw={onDraw} />
            <span>{p.name[language]}</span>
            <small>{num(p.width, 1)} × {num(p.depth, 1)} × {num(p.height, 1)} m, {p.materials.map((m) => MATERIAL_NAMES[m][language].toLowerCase()).join(", ")}</small>
          </button>
        </li>
      ))}
    </ul>
  );
});

interface Props {
  /** Only this Set. Without it a person chooses the Set too. */
  set?: PieceSet;
  chosen: string | null;
  disabled: boolean;
  /** `byKey`: chosen without a pointer, so the place is chosen with the keyboard too. */
  onChoose: (piece: Piece, byKey: boolean) => void;
  /** Tiles can be dragged onto the drawing. */
  onDrag?: () => void;
  children?: ReactNode;
}

export function PieceGallery({ set: only, chosen, disabled, onChoose, onDrag, children }: Props) {
  const say = useSay();
  const language = useLanguage();
  const [set, setSet] = useState<PieceSet | "">("");
  const [style, setStyle] = useState<Style | "">("");
  const [material, setMaterial] = useState<Material | "">("");
  const [text, setText] = useState("");
  const [drawing, setDrawing] = useState(false);
  const studio = useStudio(drawing);
  const known = knownPieces();
  const words = useDeferredValue(text);
  const here = useMemo(() => known.filter((p) => !only || p.set === only), [known, only]);
  const shown = useMemo(() => findPieces(here, { set: set || undefined, style: style || undefined, material: material || undefined, text: words }), [here, set, style, material, words]);
  const latest = useRef({ onChoose, onDrag });
  useEffect(() => { latest.current = { onChoose, onDrag }; });
  const choose = useCallback((piece: Piece, byKey: boolean) => latest.current.onChoose(piece, byKey), []);
  const drag = useCallback(() => latest.current.onDrag?.(), []);
  const choice = <T extends string>(label: string, all: string, value: T | "", names: Record<T, Both>, has: (key: T) => boolean, onValue: (v: T | "") => void) => (
    <select aria-label={label} value={value} onChange={(e) => onValue(e.target.value as T | "")}>
      <option value="">{all}</option>
      {(Object.keys(names) as T[]).filter(has).map((key) => <option key={key} value={key}>{names[key][language]}</option>)}
    </select>
  );
  return (
    <>
      <div className="row">
        {!only && choice(say("Rodzaj", "Kind"), say("Wszystkie rodzaje", "All kinds"), set, SET_NAMES, (s) => PIECE_SETS.includes(s) && here.some((p) => p.set === s), setSet)}
        {choice(say("Styl", "Style"), say("Każdy styl", "Any style"), style, STYLE_NAMES, (s) => here.some((p) => p.style === s), setStyle)}
        {choice(say("Materiał", "Material"), say("Każdy materiał", "Any material"), material, MATERIAL_NAMES, (m) => here.some((p) => p.materials.includes(m)), setMaterial)}
        <input type="search" aria-label={say("Szukaj po nazwie", "Search by name")} placeholder={say("Szukaj po nazwie", "Search by name")} value={text} onChange={(e) => setText(e.target.value)} />
        {children}
      </div>
      {!shown.length && <p role="status"><small>{say("Nic nie pasuje. Zmień filtry albo szukane słowo.", "Nothing fits. Change the filters or the word.")}</small></p>}
      <Tiles shown={shown} chosen={chosen} disabled={disabled} studio={studio} draggable={!!onDrag} onDraw={setDrawing} onChoose={choose} onDrag={drag} />
    </>
  );
}
