import type { Both } from "language";
import { useLanguage, useSay } from "language/react";
import { type KeyboardEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type Form, knownSpecies, type Species } from "@/lib/garden/catalogue";
import { type Surface, SURFACE_NAMES, SURFACES } from "@/lib/garden/handmade";
import { findPieces, plain, SET_NAMES } from "@/lib/garden/pieces/find";
import { knownPieces } from "@/lib/garden/pieces/known";
import { type Piece, PIECE_SETS, type PieceSet } from "@/lib/garden/pieces/piece";
import type { Point } from "@/lib/geo/polygon";
import type { LayoutElement } from "@/lib/types";
import { num } from "./api";
import { useStudio } from "./LookPicture";
import { Picture } from "./PieceGallery";
import type { PavingMode } from "./usePaving";

const FORMS: Record<Form, Both> = { tree: { pl: "Drzewa", en: "Trees" }, shrub: { pl: "Krzewy", en: "Shrubs" }, perennial: { pl: "Byliny", en: "Perennials" }, grass: { pl: "Trawy", en: "Grasses" } };
const PAVING_WAYS: { mode: PavingMode; name: Both }[] = [
  { mode: "area", name: { pl: "Dowolna powierzchnia", en: "A surface of any shape" } },
  { mode: "path", name: { pl: "Ścieżka z zakrętami", en: "A path with bends" } },
];
const MOST_FOUND = 40;
const EDGE_PX = 8;

export type Choice = { paving: PavingMode } | { surface: Surface } | { species: Species } | { piece: Piece };
type View = "element" | "add" | { set: PieceSet } | { form: Form };

interface Props {
  /** Where it opens, in pixels of the window. */
  screen: Point;
  /** Opens above that point, for the button at the bottom. */
  above: boolean;
  /** The element under the pointer. Null opens the list of things to add. */
  element: LayoutElement | null;
  /** A house has no list of things to add. */
  garden: boolean;
  covered: { above: boolean; below: boolean };
  canPaste: boolean;
  canChangeModel: boolean;
  /** `byKey`: chosen without a pointer, so the place is chosen with the keyboard too. */
  onChoose: (choice: Choice, byKey: boolean) => void;
  onDuplicate: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onTurn: () => void;
  onDetails: () => void;
  onModel: () => void;
  onRestack: (to: "front" | "back") => void;
  onRemove: () => void;
  onClose: (byKey: boolean) => void;
}

export function PlanMenu({ screen, above, element, garden, covered, canPaste, canChangeModel, onChoose, onDuplicate, onCopy, onPaste, onTurn, onDetails, onModel, onRestack, onRemove, onClose }: Props) {
  const say = useSay();
  const language = useLanguage();
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(element ? "element" : "add");
  const [text, setText] = useState("");
  const [drawing, setDrawing] = useState(false);
  const studio = useStudio(drawing);
  const command = navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl+";

  useLayoutEffect(() => {
    const here = box.current!;
    if (!here.matches(":popover-open")) here.showPopover();
    const { width, height } = here.getBoundingClientRect();
    const top = above ? screen[1] - height : screen[1];
    here.style.left = `${Math.max(EDGE_PX, Math.min(screen[0], innerWidth - width - EDGE_PX))}px`;
    here.style.top = `${Math.max(EDGE_PX, Math.min(top, innerHeight - height - EDGE_PX))}px`;
  }, [view, screen, above, text]);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("input, button:not(:disabled)")?.focus({ preventScroll: true });
    box.current?.querySelector(".choices")?.scrollTo(0, 0);
  }, [view]);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const outside = (e: Event) => { if (!(e.target as Element).closest?.("[data-plan-menu], [data-add]")) close.current(false); };
    const away = () => close.current(false);
    const wide = innerWidth;
    // The keyboard of a phone changes only the height.
    const resized = () => { if (innerWidth !== wide) away(); };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", resized);
    window.addEventListener("blur", away);
    return () => { document.removeEventListener("pointerdown", outside, true); window.removeEventListener("resize", resized); window.removeEventListener("blur", away); };
  }, []);

  const key = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      return onClose(true);
    }
    const way = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!way) return;
    e.preventDefault();
    const all = [...box.current!.querySelectorAll<HTMLElement>("input, button:not(:disabled)")];
    all[(all.indexOf(document.activeElement as HTMLElement) + way + all.length) % all.length]?.focus();
  };

  const item = (words: string, go: () => void, { hint, off = false, no = false }: { hint?: string; off?: boolean; no?: boolean } = {}) => (
    <button type="button" className={no ? "no" : undefined} disabled={off} onClick={go}><span>{words}</span>{hint && <small>{hint}</small>}</button>
  );
  const more = (words: string, to: View) => <button key={words} type="button" onClick={() => setView(to)}><span>{words}</span><small aria-hidden="true">›</small></button>;
  const surface = (kind: Surface) => <button key={kind} type="button" onClick={(e) => onChoose({ surface: kind }, e.detail === 0)}><i className={`swatch ${kind}`} /><span>{SURFACE_NAMES[kind][language]}</span><small>{say("narysuj", "draw")}</small></button>;
  const paving = ({ mode, name }: (typeof PAVING_WAYS)[number]) => <button key={mode} type="button" onClick={(e) => onChoose({ paving: mode }, e.detail === 0)}><i className="swatch path" /><span>{name[language]}</span><small>{say("po punktach", "by points")}</small></button>;
  const plant = (s: Species) => <button key={s.id} type="button" onClick={(e) => onChoose({ species: s }, e.detail === 0)}><i className="swatch" style={{ background: s.bloom?.[2] ?? s.leaf }} /><span>{s.name[language]}</span><small>{num(s.spread, 1)} × {num(s.height, 1)} m</small></button>;
  const thing = (p: Piece) => <button key={p.id} type="button" className="pictured" data-piece={p.id} onClick={(e) => onChoose({ piece: p }, e.detail === 0)}><Picture piece={p} studio={studio} onDraw={setDrawing} /><span>{p.name[language]}</span><small>{num(p.width, 1)} × {num(p.depth, 1)} m</small></button>;

  const species = () => knownSpecies().filter((s) => !s.hidden);
  const list = (): ReactNode => {
    if (view === "add" && text.trim()) {
      const words = plain(text).split(/\s+/).filter(Boolean);
      const has = (names: string) => words.every((w) => plain(names).includes(w));
      const surfaces = SURFACES.filter((k) => has(`${SURFACE_NAMES[k].pl} ${SURFACE_NAMES[k].en}`));
      const ways = PAVING_WAYS.filter(({ name }) => has(`${name.pl} ${name.en} kostka paving`));
      const plants = species().filter((s) => has(`${s.name.pl} ${s.name.en} ${s.latin}`));
      const things = findPieces(knownPieces(), { text });
      if (!ways.length && !surfaces.length && !plants.length && !things.length) return <p role="status">{say("Nic nie pasuje. Wpisz inne słowo.", "Nothing fits. Type another word.")}</p>;
      return <>{ways.map(paving)}{surfaces.map(surface)}{plants.slice(0, MOST_FOUND).map(plant)}{things.slice(0, MOST_FOUND).map(thing)}{things.length > MOST_FOUND && <p>{say(`I jeszcze ${things.length - MOST_FOUND}. Wpisz więcej, żeby zawęzić.`, `And ${things.length - MOST_FOUND} more. Type more to narrow it down.`)}</p>}</>;
    }
    if (typeof view === "object" && "set" in view) return knownPieces().filter((p) => p.set === view.set).map(thing);
    if (typeof view === "object") return species().filter((s) => s.form === view.form).map(plant);
    return (
      <>
        <h3>{say("Narysuj kostkę punkt po punkcie", "Draw paving point by point")}</h3>
        {PAVING_WAYS.map(paving)}
        <h3>{say("Narysuj prostokąt", "Draw a rectangle")}</h3>
        {SURFACES.map(surface)}
        <h3>{say("Rośliny", "Plants")}</h3>
        {(Object.keys(FORMS) as Form[]).filter((form) => species().some((s) => s.form === form)).map((form) => more(FORMS[form][language], { form }))}
        <h3>{say("Wyposażenie", "Furnishings")}</h3>
        {PIECE_SETS.filter((set) => knownPieces().some((p) => p.set === set)).map((set) => more(SET_NAMES[set][language], { set }))}
      </>
    );
  };
  const title = typeof view === "object" ? ("set" in view ? SET_NAMES[view.set] : FORMS[view.form])[language] : "";
  return (
    <div ref={box} popover="manual" tabIndex={-1} role="dialog" className="plan-menu" data-plan-menu data-testid="plan-menu" aria-label={view === "element" ? element!.label : say("Dodaj element", "Add an element")} onKeyDown={key} onContextMenu={(e) => e.preventDefault()}>
      {view === "element" ? (
        <div className="choices">
          <h3>{element!.label}</h3>
          {item(say("Wymiary i szczegóły", "Sizes and details"), onDetails)}
          {canChangeModel && item(say("Zmień model…", "Change the model…"), onModel)}
          {garden && item(say("Dodaj w tym miejscu…", "Add at this place…"), () => setView("add"))}
          <hr />
          {item(say("Powiel", "Duplicate"), onDuplicate, { hint: `${command}D` })}
          {item(say("Kopiuj", "Copy"), onCopy, { hint: `${command}C` })}
          {!element!.round && item(say("Obróć o 90°", "Turn by 90°"), onTurn)}
          {(covered.above || covered.below) && <>
            {item(say("Przesuń na wierzch", "Bring to the front"), () => onRestack("front"), { off: !covered.above })}
            {item(say("Przesuń pod spód", "Send to the back"), () => onRestack("back"), { off: !covered.below })}
          </>}
          <hr />
          {item(say("Usuń", "Remove"), onRemove, { hint: "Delete", no: true })}
        </div>
      ) : (
        <>
          {typeof view === "object"
            ? <button type="button" className="back" onClick={() => setView("add")}><span aria-hidden="true">‹</span><strong>{title}</strong></button>
            : <label className="find"><span className="vh">{say("Szukaj elementu", "Search for an element")}</span><input type="search" placeholder={say("Szukaj, np. ławka", "Search, e.g. bench")} value={text} onChange={(e) => setText(e.target.value)} /></label>}
          <div className="choices">{list()}</div>
          {canPaste && <div className="last">{item(say("Wklej", "Paste"), onPaste, { hint: `${command}V` })}</div>}
        </>
      )}
      <button type="button" className="vh" onClick={() => onClose(true)}>{say("Zamknij menu", "Close the menu")}</button>
    </div>
  );
}
