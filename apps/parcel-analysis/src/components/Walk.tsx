import { useSay } from "language/react";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import type { Moment } from "@/lib/garden/growth";
import { approximatePlants } from "@/lib/garden/looks/approximatePlants";
import { pictureText } from "@/lib/garden/picture";
import type { LayoutElement, ParcelCard } from "@/lib/types";
import { api, type AppState } from "./api";
import type { Garden3D, View } from "./scene3d";
import { TimeBar } from "./TimeBar";

const KEYS: Record<string, string> = { ArrowUp: "forward", KeyW: "forward", ArrowDown: "back", KeyS: "back", KeyA: "left", KeyD: "right", ArrowLeft: "turn-left", KeyQ: "turn-left", ArrowRight: "turn-right", KeyE: "turn-right" };
const RATIOS: [string, number][] = [["1:1", 1], ["4:3", 4 / 3], ["3:4", 3 / 4], ["16:9", 16 / 9], ["9:16", 9 / 16], ["3:2", 1.5], ["2:3", 2 / 3]];
const ratioOf = (v: number) => RATIOS.toSorted((a, b) => Math.abs(Math.log(a[1] / v)) - Math.abs(Math.log(b[1] / v)))[0]![0];

interface Props {
  card: ParcelCard;
  elements: LayoutElement[];
  variant: number;
  moment: Moment;
  pictures: AppState["pictures"];
  /** Opened to make a picture, so the panel for it is open at once. */
  photo: boolean;
  onMoment: (m: Moment) => void;
  /** Stores changes that still wait, because the server reads the saved garden. */
  onFlush: () => Promise<unknown>;
  onClose: () => void;
}

export function Walk({ card, elements, variant, moment, pictures, photo, onMoment, onFlush, onClose }: Props) {
  const say = useSay();
  const box = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const garden = useRef<Garden3D | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>("walk");
  const [panel, setPanel] = useState(photo);
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const [working, setWorking] = useState<AbortController | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const first = useRef(elements);

  useEffect(() => { if (!box.current?.open) box.current?.showModal(); }, []);
  useEffect(() => {
    let open = true;
    import("./scene3d").then(({ garden3D }) => {
      if (!open || !canvas.current) return;
      garden.current = garden3D(canvas.current, card, first.current);
      setReady(true);
    }).catch((e: unknown) => { console.error(e); if (open) setProblem(say("Ta przeglądarka nie pokaże widoku 3D.", "This browser cannot show the 3D view.")); });
    return () => { open = false; garden.current?.dispose(); garden.current = null; setReady(false); };
  }, [card, say]);
  useEffect(() => { if (ready) garden.current?.show(elements, moment); }, [ready, elements, moment]);
  useEffect(() => { garden.current?.view(view); }, [ready, view]);
  useEffect(() => {
    const press = (down: boolean) => (e: KeyboardEvent) => {
      const key = KEYS[e.code];
      if (!key || e.metaKey || e.ctrlKey || e.altKey || (down && e.target instanceof HTMLInputElement)) return;
      e.preventDefault();
      garden.current?.press(key, down);
    };
    const [on, off] = [press(true), press(false)];
    const leave = () => new Set(Object.values(KEYS)).forEach((k) => garden.current?.press(k, false));
    window.addEventListener("keydown", on);
    window.addEventListener("keyup", off);
    window.addEventListener("blur", leave);
    return () => { window.removeEventListener("keydown", on); window.removeEventListener("keyup", off); window.removeEventListener("blur", leave); };
  }, []);
  useEffect(() => () => working?.abort(), [working]);
  useEffect(() => () => { if (made) URL.revokeObjectURL(made); }, [made]);

  const move = (e: PointerEvent) => {
    const before = fingers.current.get(e.pointerId);
    if (!before) return;
    const others = [...fingers.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (others[0]) return garden.current?.zoom((Math.hypot(before.x - others[0].x, before.y - others[0].y) || 1) / (Math.hypot(e.clientX - others[0].x, e.clientY - others[0].y) || 1));
    garden.current?.turn(e.clientX - before.x, e.clientY - before.y);
  };
  const hold = (key: string, label: string, sign: string) => (
    <button type="button" aria-label={label} onPointerDown={() => garden.current?.press(key, true)} onPointerUp={() => garden.current?.press(key, false)} onPointerLeave={() => garden.current?.press(key, false)} onPointerCancel={() => garden.current?.press(key, false)}>{sign}</button>
  );
  const save = (url: string, name: string) => Object.assign(document.createElement("a"), { href: url, download: name }).click();
  const make = async () => {
    const shot = garden.current?.picture();
    if (!shot) return;
    const stop = new AbortController();
    setWorking(stop);
    setProblem("");
    try {
      await onFlush();
      setMade(URL.createObjectURL(await api.picture({ id: card.id, variant, moment, view: shot.url, ratio: ratioOf(shot.width / shot.height) }, stop.signal)));
    } catch (e) {
      if (!stop.signal.aborted) setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setWorking(null);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pictureText(elements, moment));
      setNote(say("Opis skopiowany.", "Text copied."));
    } catch {
      setNote(say("Przeglądarka nie pozwala kopiować. Zaznacz opis poniżej.", "The browser does not allow copying. Select the text below."));
    }
  };
  const approximate = approximatePlants(elements);
  return (
    <dialog ref={box} className="walk" aria-label={say("Ogród w 3D", "Garden in 3D")} onClose={onClose}>
      <header>
        <div className="row" role="group" aria-label={say("Widok", "View")}>
          <button type="button" aria-pressed={view === "walk"} onClick={() => setView("walk")}>{say("Spacer", "Walk")}</button>
          <button type="button" aria-pressed={view === "above"} onClick={() => setView("above")}>{say("Z góry", "From above")}</button>
          <button type="button" aria-expanded={panel} onClick={() => setPanel(!panel)}>{say("Pokaż jak na zdjęciu", "Show as a photo")}</button>
        </div>
        <TimeBar card={card} moment={moment} onChange={onMoment} />
        <button type="button" onClick={() => box.current?.close()}>{say("Zamknij", "Close")}</button>
      </header>
      <div className="stage">
        <canvas ref={canvas} data-testid="walk" data-ready={ready} tabIndex={0} aria-label={say("Widok ogrodu. Strzałki i WASD poruszają, przeciąganie obraca.", "View of the garden. Arrows and WASD move, dragging turns.")}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }} onPointerMove={move}
          onPointerUp={(e) => fingers.current.delete(e.pointerId)} onPointerCancel={(e) => fingers.current.delete(e.pointerId)} onWheel={(e) => garden.current?.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.003))} />
        {approximate.length > 0 && (
          <details className="approximate" data-testid="approximate">
            <summary>{say(`Wygląd przybliżony: ${approximate.length}`, `Approximate look: ${approximate.length}`)}</summary>
            <p>{say("Te rośliny mają ogólny kształt swojego rodzaju, a nie własny wygląd:", "These plants have the general shape of their kind, not a look of their own:")} {approximate.join(", ")}.</p>
          </details>
        )}
        <div className="steps" role="group" aria-label={say("Ruch", "Movement")}>{hold("turn-left", say("Obróć w lewo", "Turn left"), "↺")}{hold("forward", say("Do przodu", "Forward"), "↑")}{hold("turn-right", say("Obróć w prawo", "Turn right"), "↻")}{hold("left", say("W lewo", "Left"), "←")}{hold("back", say("Do tyłu", "Back"), "↓")}{hold("right", say("W prawo", "Right"), "→")}</div>
        <p className="hint"><small>{say("Teren jest płaski, a wysokość budynków przyjęta z liczby kondygnacji. Wielkość roślin w kolejnych latach to szacunek.", "The ground is flat and building heights are assumed from the number of storeys. Plant sizes over the years are an estimate.")}</small></p>
        {panel && (
          <aside data-testid="photo-panel">
            <h2>{say("Pokaż jak na zdjęciu", "Show as a photo")}</h2>
            <p>{say("Ustaw widok, porę roku i godzinę. Obraz jest wizualizacją: wymiary i miejsca sprawdzaj na rysunku.", "Set the view, the season and the hour. The picture is an impression: check sizes and places on the drawing.")}</p>
            {made && <figure><img src={made} alt={say("Ogród jak na zdjęciu", "The garden as a photo")} /><button type="button" onClick={() => save(made, "ogrod.png")}>{say("Pobierz obraz", "Download the picture")}</button></figure>}
            {pictures.ready && pictures.allowed && (
              <>
                {working ? <button type="button" onClick={() => working.abort()}>{say("Zatrzymaj", "Stop")}</button> : <button type="button" className="primary" disabled={!ready} onClick={() => void make()}>{say("Zrób obraz z tego widoku", "Make a picture of this view")}</button>}
                {working && <p role="status">{say("Tworzę obraz, zwykle do minuty…", "Making the picture, usually within a minute…")}</p>}
                <p><small>{say("Do modelu trafia ten widok i lista roślin, bez adresu i zdjęcia działki. Każdy obraz kosztuje.", "This view and the list of plants go to the model, without the address or the photo of the plot. Every picture costs money.")}</small></p>
              </>
            )}
            {pictures.ready && !pictures.allowed && <p className="warn">{say("Obrazy mogą robić zalogowane osoby.", "People who are logged in can make pictures.")}</p>}
            {problem && <p className="bad" role="alert">{problem}</p>}
            <h3>{say("We własnym czacie", "In your own chat")}</h3>
            <p>{say("Pobierz widok, skopiuj opis i wklej oba do ChatGPT albo Gemini.", "Download the view, copy the text and paste both into ChatGPT or Gemini.")}</p>
            <div className="row"><button type="button" disabled={!ready} onClick={() => { const shot = garden.current?.picture(); if (shot) save(shot.url, "widok-ogrodu.jpg"); }}>{say("Pobierz widok", "Download the view")}</button><button type="button" onClick={() => void copy()}>{say("Kopiuj opis", "Copy the text")}</button></div>
            {note && <p role="status"><small>{note}</small></p>}
            <details><summary>{say("Opis (po angielsku)", "Text")}</summary><pre lang="en">{pictureText(elements, moment)}</pre></details>
          </aside>
        )}
        {problem && !panel && <p className="error" role="alert">{problem}</p>}
      </div>
    </dialog>
  );
}
