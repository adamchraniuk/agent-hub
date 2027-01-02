import { useSay } from "language/react";
import { type ReactNode, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { checkedByUser, gardenZoning } from "@/lib/agent/zoning";
import { editsSince } from "@/lib/edits";
import { speciesById } from "@/lib/garden/catalogue";
import type { Moment } from "@/lib/garden/growth";
import { coveredBy, SURFACE_NAMES, type Surface } from "@/lib/garden/handmade";
import { wrongLight } from "@/lib/garden/light";
import { drawnPiece } from "@/lib/garden/pieces/drawn";
import { canReshape } from "@/lib/garden/paving";
import { knownPieces } from "@/lib/garden/pieces/known";
import type { Piece } from "@/lib/garden/pieces/piece";
import { insideOf } from "@/lib/garden/planting";
import type { Point } from "@/lib/geo/polygon";
import type { Project } from "@/lib/project";
import type { CheckResult } from "@/lib/rules/check";
import { headline } from "@/lib/rules/headline";
import { marksOf, type Note } from "@/lib/rules/marks";
import type { Skill } from "@/lib/skills";
import type { Layout, LayoutElement, ParcelCard } from "@/lib/types";
import type { AppState } from "./api";
import { ChangeField } from "./ChangeField";
import { Compare } from "./Compare";
import { DesignBar, type PanelKind } from "./DesignBar";
import { Drawing, type DrawingHandle } from "./Drawing";
import { GardenHeading } from "./GardenHeading";
import { lightNotes } from "./lightNotes";
import { Marks } from "./Marks";
import { Palette } from "./Palette";
import { PavingBar } from "./PavingBar";
import { PavingHeading, pavingNumbers } from "./PavingHeading";
import { PlanMenu } from "./PlanMenu";
import { PiecePalette } from "./PiecePalette";
import { EditsPanel } from "./panels/EditsPanel";
import { ElementPanel } from "./panels/ElementPanel";
import { Panel } from "./panels/Panel";
import { PartsPanel } from "./panels/PartsPanel";
import { PavingPanel } from "./panels/PavingPanel";
import { RulesPanel } from "./panels/RulesPanel";
import { TrialPanel } from "./panels/TrialPanel";
import type { Layers, SunLayer } from "./PlotScene";
import type { Step } from "@/lib/asked";
import { SunBar } from "./SunBar";
import { START } from "./TimeBar";
import { ToolBar } from "./ToolBar";
import { useArmed } from "./useArmed";
import { countOf } from "./useChecks";
import type { Host } from "./useHost";
import { useNotice } from "./useNotice";
import { usePlanLayer } from "./usePlanLayer";
import { type PavingMode, usePaving } from "./usePaving";
import { useTrial } from "./useTrial";
import type { useProject } from "./useProject";
import { useShortcuts } from "./useShortcuts";
import type { useVariant } from "./useVariant";
import { useWidth } from "./useWidth";
import { Walk } from "./Walk";

const PANEL_PX = 316;
/** Above this width a panel lies over the empty edge of the drawing, and the drawing keeps its size. */
const WIDE = 1240;
/** Below it the drawing and one panel, palette or bar take the whole width, one above the other. */
const NARROW = 760;

interface Props {
  plot: ReturnType<typeof useProject> & { app: AppState; card: ParcelCard; project: Project };
  variants: ReturnType<typeof useVariant>;
  checks: CheckResult[];
  checkOf: ((layout: Layout) => CheckResult) | null;
  skill: Skill | null;
  garden: boolean;
  step: Step;
  host: Host;
  /** The step beside the drawing. Null in the design, where the drawing takes all the room. */
  side: ReactNode;
  comparing: boolean;
  onComparing: (on: boolean) => void;
  picking: { byKey: boolean } | null;
  onPicked: (access: Point | null) => void;
  onStep: (step: Step) => void;
  onTask: (title: string, about: string) => void;
  onRevise: (request: string) => Promise<boolean>;
}

export function Design({ plot, variants, checks, checkOf, skill, garden, step, host, side, comparing, onComparing, picking, onPicked, onStep, onTask, onRevise }: Props) {
  const say = useSay();
  const { app, card, project } = plot;
  const box = useRef<HTMLDivElement>(null);
  const drawing = useRef<DrawingHandle>(null);
  const width = useWidth(box, true);
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<{ kind: PanelKind; byButton: boolean; fromParts?: boolean; choosing?: number } | null>(null);
  const [mark, setMark] = useState<string | null>(null);
  const [palette, setPalette] = useState<"plants" | "pieces" | null>(null);
  const [moment, setMoment] = useState<Moment | null>(null);
  const [sunLayer, setSunLayer] = useState<SunLayer>("shadow");
  const [layers, setLayers] = useState<Omit<Layers, "photo"> & { photo?: boolean }>({ plan: false, area: false, labels: true });
  const [zoom, setZoom] = useState(1);
  const [walk, setWalk] = useState<{ photo: boolean } | null>(null);
  const [words, setWords] = useState("");
  const [notice, setNotice] = useNotice();
  const [species, setSpecies] = useArmed(true, plot.setApp, setNotice);
  const [piece, setPiece] = useState<Piece | null>(null);
  const [surface, setSurface] = useState<Surface | null>(null);
  const [menu, setMenu] = useState<{ screen: Point; at: Point | null; element: string | null; above: boolean } | null>(null);
  /** What was copied stays when another variant is opened, so it can be pasted there. */
  const [copied, setCopied] = useState<LayoutElement | null>(null);
  /** What gets the focus after the next drawing. The menu that had it is gone by then. */
  const [toFocus, setToFocus] = useState<{ id: string | undefined; corner?: number } | null>(null);
  useEffect(() => {
    if (!toFocus) return;
    drawing.current?.focus(toFocus.id, toFocus.corner);
    setToFocus(null);
  }, [toFocus]);
  const inHand = species ?? piece;
  const letGo = () => { setSpecies(null); setPiece(null); setSurface(null); };
  const planLayer = usePlanLayer(card, layers.plan);

  const busy = plot.busy !== null;
  const { active, variant } = variants;
  const saved = checks[active];
  const trial = useTrial({ card, skill: skill?.rules ?? null, variants, check: saved, checkOf });
  const paving = usePaving({ card, variants, selected, onSelect: setSelected, onProblem: setNotice, onFocus: (id, corner) => setToFocus({ id, corner }) });
  const check = trial.on?.check ?? saved;
  const standing = saved && variant ? variant.layout.elements : [];
  const elements = trial.on?.elements ?? (paving.mode ? paving.elements : standing);
  /** The photo would hide the sheet that a garden is drawn on. */
  const shownLayers: Layers = { ...layers, photo: layers.photo ?? !(garden && standing.length > 0) };
  const editing = step === "design" && check !== undefined && variant !== undefined;
  const comparison = editing && comparing;
  const element = elements.find((e) => e.id === selected) ?? null;
  const placed = useDeferredValue(garden ? elements : undefined);
  const misplaced = useMemo(() => (placed?.length ? wrongLight(card, placed, moment?.years) : []), [card, placed, moment?.years]);
  const notes = useMemo<Note[]>(() => [...(check?.results ?? []), ...lightNotes(misplaced)], [check, misplaced]);
  const marks = useMemo(() => (editing ? marksOf(notes, elements) : []), [editing, notes, elements]);
  const signs = editing && !inHand && !surface && !trial.on && !paving.mode ? marks : [];
  const marked = (status: Note["status"]) => new Set(notes.filter((n) => n.status === status).flatMap((n) => n.elements));
  const edits = variant ? editsSince(variant.base, variant.layout.elements) : [];
  const wrong = useMemo(() => (editing && garden && saved ? headline(card, saved, standing) : null), [editing, garden, card, saved, standing]);

  const sketched = useMemo(() => (paving.mode ? (paving.sketch ? [...elements, paving.sketch] : elements) : null), [paving.mode, paving.sketch, elements]);
  const laid = useDeferredValue(sketched) ?? sketched;
  const numbers = useMemo(() => (laid ? pavingNumbers(card, gardenZoning(project.zoning, card), laid) : null), [laid, card, project.zoning]);
  const pave = editing && !comparison && paving.mode !== null && numbers !== null;

  const shown = pave ? { kind: "paving" as const, byButton: false, fromParts: false, choosing: undefined } : editing && !comparison ? ((panel?.kind === "element" && !element) || (panel?.kind === "trial" && !trial.on && !trial.done) ? null : panel) : null;
  const covered = shown && width > WIDE ? PANEL_PX : 0;
  /** On a narrow screen only one thing is open at a time. */
  const only = (kept: "panel" | "palette" | "sun") => {
    if (width >= NARROW) return;
    if (kept !== "palette") { setPalette(null); letGo(); }
    if (kept !== "sun") setMoment(null);
    if (kept !== "panel") setPanel(null);
  };
  const show = (id: string | null, fromParts = false) => {
    trial.end();
    paving.end();
    setSelected(id);
    setMark(null);
    if (!id) return setPanel((p) => (p?.kind === "element" ? null : p));
    only("panel");
    setPanel({ kind: "element", byButton: fromParts, fromParts });
    onComparing(false);
    if (step !== "design") onStep("design");
  };
  const tryPlace = (id: string) => {
    const e = standing.find((x) => x.id === id);
    if (!e || locked) return;
    only("panel");
    letGo();
    setMark(null);
    setNotice("");
    setSelected(id);
    trial.begin(e);
    setPanel({ kind: "trial", byButton: true });
  };
  const startPaving = (mode: PavingMode, byKey: boolean, id: string | null = null, from?: Point) => {
    if (locked) return;
    trial.end();
    only("panel");
    letGo();
    setMark(null);
    setNotice("");
    setPanel(null);
    setPalette(null);
    onComparing(false);
    paving.begin(mode, id ?? (mode === "fix" ? selected : null));
    if (byKey) queueMicrotask(() => (mode === "fix" ? drawing.current?.focus(id ?? undefined) : drawing.current?.focus()));
  };
  const endPaving = () => {
    const back = selected;
    paving.end();
    setNotice("");
    setSelected(null);
    setToFocus({ id: back ?? undefined });
  };
  const shut = () => {
    if (paving.mode) return endPaving();
    const back = trial.on?.id;
    trial.end();
    if (back) setToFocus({ id: back });
    setPanel(null);
    setSelected(null);
  };
  const togglePanel = (kind: PanelKind) => {
    onComparing(false);
    if (shown?.kind === kind) return shut();
    trial.end();
    paving.end();
    only("panel");
    setSelected(null);
    setPanel({ kind, byButton: true });
  };
  const select = (id: string | null, done: boolean, moved = false) => {
    if (trial.on) return;
    if (paving.mode) return setSelected(id);
    if (!done) {
      setMark(null);
      return setSelected(id);
    }
    show(id);
    if (moved) setMark(marks.find((m) => m.status === "fail" && m.elements.includes(id!))?.id ?? null);
  };
  const locked = busy || host.busy;
  const remove = (id: string) => {
    if (locked) return;
    variants.remove(id);
    setSelected(null);
    setMark(null);
    setPanel((p) => (p?.kind !== "element" ? p : p.fromParts ? { kind: "parts", byButton: true } : null));
    drawing.current?.focus();
  };
  const put = (id: string, at: Point): string | void => {
    if (locked || !variant) return;
    const chosen = knownPieces().find((p) => p.id === id);
    if (!chosen) return plant(id, at);
    const next = variants.place(chosen, at);
    if ("problem" in next) return setNotice(next.problem);
    letGo();
    show(next.id);
    setNotice(say(`Dodano: ${chosen.name.pl}.`, `Added: ${chosen.name.en}.`));
    return next.id;
  };
  const plant = (id: string, at: Point): string | void => {
    const species = speciesById(id);
    if (!species || locked || !variant) return;
    const next = variants.plant(species, at);
    if ("problem" in next) return setNotice(next.problem);
    letGo();
    show(next.id);
    setNotice(say(`Posadzono: ${species.name.pl}, ${next.count} szt.`, `Planted: ${species.name.en}, ${next.count} pcs.`));
    return next.id;
  };
  const draw = (from: Point, to: Point) => {
    if (locked || !variant || !surface) return;
    const next = variants.draw(surface, from, to);
    if ("problem" in next) return setNotice(next.problem);
    letGo();
    show(next.id);
    setNotice(say(`Dodano: ${SURFACE_NAMES[surface].pl}. Rozmiar zmienisz, ciągnąc za róg.`, `Added: ${SURFACE_NAMES[surface].en}. Drag a corner to change the size.`));
    if ((surface === "bed" || surface === "hedge") && width >= NARROW) setPalette("plants");
  };
  const copyOf = (e: LayoutElement | null, at?: Point) => {
    if (!e || locked || !variant) return false;
    const next = variants.copy(e, at);
    if ("problem" in next) setNotice(next.problem);
    else {
      setMark(null);
      setSelected(next.id);
      setToFocus({ id: next.id });
      setNotice(say(`Dodano kopię: ${e.label}.`, `Added a copy: ${e.label}.`));
    }
    return true;
  };
  const copy = (e: LayoutElement) => {
    setCopied(e);
    setNotice(say(`Skopiowano: ${e.label}. Wkleisz w menu pod prawym przyciskiem.`, `Copied: ${e.label}. Paste it from the menu under the right button.`));
  };
  const openMenu = (at: Point, screen: Point, id: string | null) => {
    if (inHand || surface) return letGo();
    if (picking) return onPicked(null);
    if (locked || (!garden && !id)) return;
    setSelected(id);
    setMark(null);
    setPanel((p) => (p?.kind === "element" && id !== selected ? null : p));
    setMenu({ screen, at, element: id, above: false });
  };
  const inMenu = menu && elements.find((e) => e.id === menu.element) || null;
  const chosen = (go: () => void) => () => { setMenu(null); setToFocus({ id: menu?.element ?? undefined }); go(); };
  useEffect(() => { if (menu?.element && !inMenu) setMenu(null); }, [menu, inMenu]);
  const step2 = (go: () => void) => { setMark(null); setNotice(""); go(); };
  const undo = () => { step2(variants.undo); plot.setError(""); };
  const work = (i: number) => {
    trial.end();
    paving.end();
    variants.setActive(i);
    setSelected(null);
    setMark(null);
    onComparing(false);
  };
  const revise = async () => { if (await onRevise(words.trim())) setWords(""); };
  const task = locked ? undefined : (n: Note) => onTask(`Sprawdź: ${n.title}`, `${n.source}, ${n.title}`);

  useShortcuts({
    onEscape: () => {
      if (menu) { setMenu(null); setToFocus({ id: menu.element ?? undefined }); }
      else if (inHand || surface) letGo();
      else if (picking) onPicked(null);
      else if (paving.mode) { if (!paving.escape()) endPaving(); }
      else if (mark) setMark(null);
      else if (comparison) onComparing(false);
      else if (shown || element) shut();
      else if (palette && editing) setPalette(null);
      else return false;
      return true;
    },
    onUndo: () => { if (pave && paving.draft.length) paving.undoPoint(); else if (editing && !comparison && !trial.on && variants.canUndo && !locked) undo(); },
    onRedo: () => { if (!paving.draft.length && editing && !comparison && !trial.on && variants.canRedo && !locked) step2(variants.redo); },
    onRemove: () => {
      if (!editing || comparison || locked || trial.on || !element) return false;
      if (pave && paving.corner !== null) { paving.removeCorner(); return true; }
      remove(element.id);
      return true;
    },
    onDuplicate: () => editing && !pave && !comparison && !trial.on && copyOf(element),
    onCopy: () => {
      if (!editing || comparison || pave || !element) return false;
      copy(element);
      return true;
    },
    onPaste: () => editing && !pave && !comparison && !trial.on && copyOf(copied),
  });

  useEffect(() => {
    if (!picking?.byKey) return;
    const [a, b] = (card.edges.find((e) => e.road) ?? card.edges[0]!).segment;
    drawing.current?.aim([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  }, [picking]);
  useEffect(() => { letGo(); setMark(null); setMenu(null); trial.end(); paving.end(); }, [step]);
  useEffect(() => { 
    if (!locked) return;
    setMenu(null);
    letGo();
    if (picking) onPicked(null);
    if (panel?.kind === "trial" && !trial.done) setNotice(say("Projekt się zmienia, więc próba się skończyła. Nic z niej nie zostało zapisane.", "The project is changing, so the trial has ended. Nothing of it was saved."));
    trial.end();
  }, [locked]);

  const isBed = (e: LayoutElement | null) => e !== null && (e.kind === "bed" || e.kind === "hedge");
  const [failed, toCheck] = saved ? [countOf(saved, "fail"), countOf(saved, "verify") + misplaced.length + (garden || checkedByUser(project.zoning) ? 0 : 1)] : [0, 0];
  const tip = inHand ? say(`Wskaż miejsce: ${inHand.name.pl}. Z klawiatury strzałki i Enter, Escape przerywa.`, `Choose a place: ${inHand.name.en}. With the keyboard arrows and Enter, Escape cancels.`)
    : surface ? say(`Przeciągnij od rogu do rogu: ${SURFACE_NAMES[surface].pl}. Z klawiatury strzałki i Enter w obu rogach, Escape przerywa.`, `Drag from corner to corner: ${SURFACE_NAMES[surface].en}. With the keyboard arrows and Enter at both corners, Escape cancels.`)
    : picking ? say("Kliknij granicę z drogą. Z klawiatury strzałki i Enter, Escape przerywa.", "Click the boundary with the road. With the keyboard arrows and Enter, Escape cancels.")
    : editing && garden && !elements.length && !pave ? say("Ogród jest pusty. Kliknij działkę prawym przyciskiem albo użyj „Dodaj”.", "The garden is empty. Right-click the plot or use “Add”.") : "";
  const titles: Record<PanelKind, string> = {
    element: element ? `${elements.indexOf(element) + 1}. ${element.label}` : "",
    rules: failed ? say(`Naruszone reguły: ${failed}`, `Broken rules: ${failed}`) : say("Spełnia sprawdzone reguły", "Meets the checked rules"),
    parts: say("Co gdzie stoi", "What stands where"),
    paving: say("Kostka", "Paving"),
    trial: (trial.on ?? trial.done)?.element.label ?? "",
    edits: edits.length ? say(`Twoje zmiany: ${edits.length}`, `Your changes: ${edits.length}`) : say("Nie ma jeszcze zmian", "No changes yet"),
  };
  return (
    <>
      <div ref={box} id="step" role="tabpanel" aria-labelledby={`step-${step}`} className={side ? "columns beside" : `columns ${shown ? "with-panel" : ""} ${pave ? "with-paving" : ""}`} aria-busy={locked}>
        {side && <div className="side"><fieldset className="lock" disabled={host.busy}>{side}</fieldset></div>}
        <div className="work">
          {pave && <PavingBar paving={paving} disabled={locked} onMode={startPaving} onEnd={endPaving} />}
          {editing && !pave && (
            <DesignBar skills={app.skills} variants={project.variants} active={active} comparing={comparison} panel={shown?.kind ?? null} failed={failed} toCheck={toCheck} edits={edits.length} garden={garden}
              onActive={work} onCompare={() => { trial.end(); paving.end(); onComparing(!comparison); setMark(null); letGo(); }} onPanel={togglePanel} onDownload={(kind) => void plot.download(active, kind)} onPhoto={() => { letGo(); setWalk({ photo: true }); }} />
          )}
          {pave && <PavingHeading paving={paving} numbers={numbers} />}
          {editing && !comparison && !pave && garden && standing.length > 0 && <GardenHeading wrong={wrong} disabled={locked} trying={trial.on !== null} onTry={tryPlace} />}
          <div className="canvas">
            <div className="under" inert={comparison}>
              <Drawing ref={drawing} card={card} elements={elements} garden={garden} layers={shownLayers} planLayer={planLayer.found} zones={skill?.rules.zones} moment={moment} sunLayer={sunLayer}
                failing={marked("fail")} verify={marked("verify")} selected={editing && !trial.done ? selected : null} access={project.assumptions.access} editable={editing} only={trial.on?.id ?? null} paving={pave ? paving : null} was={trial.on?.moved ? trial.on.was : trial.done?.was ?? null} measured={editing && !pave ? trial.on?.id ?? trial.done?.element.id ?? selected ?? wrong?.move ?? null : null} covered={covered} marks={signs} picking={picking !== null} armed={species ?? (piece && { id: piece.id, spread: Math.max(piece.width, piece.depth) })}
                surface={surface} onDraw={draw} onMenu={openMenu}
                onZoom={setZoom} onPlant={put} onSelect={select} onMove={(id, change, gesture) => (trial.on ? trial.to([change.x ?? trial.on.element.x, change.y ?? trial.on.element.y]) : variants.move(id, change, gesture))} onRemove={remove} onPick={([x, y]) => onPicked([Math.round(x * 100) / 100, Math.round(y * 100) / 100])}>
                {(place) => signs.length > 0 && <Marks place={place} marks={signs} open={mark} canUndo={variants.canUndoMove} onOpen={setMark} onUndo={() => undo()} onTask={task} />}
              </Drawing>
              {tip && !(surface && notice) ? <p className="tip arming" role="status">{tip}</p> : notice && <p className="tip notice" role="status">{notice}</p>}
            </div>
            {shown && check && variant && (
              <Panel key={shown.kind} title={titles[shown.kind]} takesFocus={shown.byButton} back={shown.fromParts ? { label: say("Wszystkie elementy", "All elements"), onClick: () => { setSelected(null); setPanel({ kind: "parts", byButton: true }); } } : undefined} onClose={shut}>
                {shown.kind === "element" && element && <ElementPanel key={shown.choosing ?? 0} choosing={shown.choosing !== undefined} element={element} busy={locked} onTry={garden ? () => tryPlace(element.id) : undefined} onReshape={garden && canReshape(element) ? () => startPaving("fix", true, element.id) : undefined} onMove={variants.move} onReplace={variants.replace} onRemove={remove} onCount={(id, i, by) => setNotice(variants.count(id, i, by) ? "" : say("Rabata jest pełna, więcej roślin się nie zmieści.", "The bed is full, no more plants fit in it."))} />}
                {shown.kind === "trial" && <TrialPanel card={card} trial={trial} elements={elements} check={check} onCancel={shut} />}
                {shown.kind === "paving" && numbers && <PavingPanel card={card} paving={paving} numbers={numbers} check={check} disabled={locked} onRemove={remove} />}
                {shown.kind === "rules" && <RulesPanel garden={garden} zoning={project.zoning} check={check} misplaced={misplaced} onShow={(id) => { show(id); drawing.current?.focus(id); }} onTask={task} />}
                {shown.kind === "parts" && <PartsPanel garden={garden} variant={variant} selected={selected} onSelect={(id) => show(id, true)} />}
                {shown.kind === "edits" && <EditsPanel edits={edits} busy={locked} ready={app.model.ready} withWords={words.trim() !== ""} onRestore={variants.restore} onFit={() => void revise()} />}
              </Panel>
            )}
            {comparison && <Compare card={card} garden={garden} skills={app.skills} variants={project.variants} checks={checks} active={active} photo={shownLayers.photo} onTake={work} />}
          </div>
          {!comparison && (
            <div className="below">
              {editing && garden && palette === "plants" && (
                <Palette armed={species} bed={isBed(element) ? element : null} disabled={locked} onPlant={(s, bed) => plant(s.id, insideOf(bed))} onClose={() => { setPalette(null); letGo(); }}
                  onArm={(s, byKey) => {
                    setNotice("");
                    setMark(null);
                    setSpecies(s);
                    if (s && byKey) queueMicrotask(() => drawing.current?.aim(isBed(element) ? insideOf(element!) : undefined));
                  }} />
              )}
              {editing && garden && palette === "pieces" && (
                <PiecePalette armed={piece} disabled={locked} onClose={() => { setPalette(null); letGo(); }}
                  onArm={(p, byKey) => {
                    setNotice("");
                    setMark(null);
                    setPiece(p);
                    if (p && byKey) queueMicrotask(() => drawing.current?.aim(element ? insideOf(element) : undefined));
                  }} />
              )}
              {editing && garden && moment && <SunBar card={card} moment={moment} layer={sunLayer} onMoment={setMoment} onLayer={setSunLayer} />}
              <ToolBar garden={garden} hasPlan={Boolean(card.localPlan && card.localPlan.drawing !== false)} planState={planLayer} layers={shownLayers} zoom={zoom} onLayers={(change) => setLayers((l) => ({ ...l, ...change }))}
                onZoom={(factor) => drawing.current?.zoom(factor)} onWhole={() => drawing.current?.whole()}
                locked={locked}
                design={editing ? {
                  adding: menu?.above === true, onAdd: (screen) => { trial.end(); paving.end(); letGo(); setMark(null); setMenu(menu ? null : { screen, at: null, element: null, above: true }); },
                  canUndo: (pave && paving.draft.length > 0) || (variants.canUndo && !locked && !trial.on), canRedo: variants.canRedo && !locked && !trial.on && !paving.draft.length, paving: pave, onPaving: (byKey) => (pave ? endPaving() : startPaving("area", byKey)), garden, palette, sun: moment !== null, onUndo: () => (pave && paving.draft.length ? paving.undoPoint() : undo()), onRedo: () => step2(variants.redo),
                  onPalette: (kind) => { trial.end(); paving.end(); only("palette"); setPalette(palette === kind ? null : kind); letGo(); }, onSun: () => { only("sun"); setMoment(moment ? null : START); }, onWalk: () => { letGo(); paving.end(); setWalk({ photo: false }); },
                } : null} />
            </div>
          )}
          {editing && !comparison && !host.framed && !trial.on && !pave && <ChangeField garden={garden} text={words} busy={busy} ready={app.model.ready} onText={setWords} onSend={() => void revise()} />}
        </div>
      </div>
      {menu && editing && !comparison && (menu.element === null || inMenu) && (
        <PlanMenu key={`${menu.screen}`} screen={menu.screen} above={menu.above} element={inMenu} garden={garden} covered={inMenu ? coveredBy(elements, inMenu.id) : { above: false, below: false }} canPaste={garden && copied !== null} canChangeModel={garden && inMenu !== null && drawnPiece(inMenu) !== null}
          onChoose={(choice, byKey) => {
            const { at } = menu;
            setMenu(null);
            setNotice("");
            if ("paving" in choice) return startPaving(choice.paving, byKey);
            if ("surface" in choice) {
              only("palette");
              setSurface(choice.surface);
              if (byKey) queueMicrotask(() => drawing.current?.aim(at ?? undefined));
              return;
            }
            const id = "piece" in choice ? choice.piece.id : choice.species.id;
            if (at) return setToFocus({ id: put(id, at) || undefined });
            only("palette");
            if ("piece" in choice) setPiece(choice.piece);
            else setSpecies(choice.species);
            if (byKey) queueMicrotask(() => drawing.current?.aim(element ? insideOf(element) : undefined));
          }}
          onDuplicate={chosen(() => copyOf(inMenu))} onCopy={chosen(() => copy(inMenu!))} onPaste={chosen(() => copyOf(copied, menu.at ?? undefined))} onTurn={chosen(() => variants.turn(inMenu!.id))}
          onDetails={chosen(() => show(inMenu!.id))} onModel={chosen(() => { show(inMenu!.id); setPanel((p) => ({ kind: "element", byButton: true, choosing: (p?.choosing ?? 0) + 1 })); })} onRestack={(to) => { setMenu(null); variants.restack(inMenu!.id, to); }} onRemove={chosen(() => remove(inMenu!.id))}
          onClose={(byKey) => { setMenu(null); if (byKey) drawing.current?.focus(menu.element ?? undefined); }} />
      )}
      {walk && variant && <Walk card={card} elements={variant.layout.elements} variant={active} moment={moment ?? START} pictures={app.pictures} photo={walk.photo} onMoment={setMoment} onFlush={plot.saved} onClose={() => setWalk(null)} />}
    </>
  );
}
