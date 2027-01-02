import { useSay } from "language/react";
import { Icon, type IconName, Menu } from "ui/react";
import type { Layers } from "./PlotScene";

interface Design {
  canUndo: boolean;
  canRedo: boolean;
  garden: boolean;
  palette: "plants" | "pieces" | null;
  sun: boolean;
  paving: boolean;
  adding: boolean;
  onAdd: (at: [number, number]) => void;
  onUndo: () => void;
  onRedo: () => void;
  onPalette: (kind: "plants" | "pieces") => void;
  onSun: () => void;
  onPaving: (byKey: boolean) => void;
  onWalk: () => void;
}

interface Props {
  /** Null outside the design, where the drawing can only be looked at. */
  design: Design | null;
  garden: boolean;
  hasPlan: boolean;
  planState: { loading: boolean; problem?: string };
  layers: Layers;
  zoom: number;
  /** The project is changing, so it can only be looked at. */
  locked: boolean;
  onLayers: (change: Partial<Layers>) => void;
  onZoom: (factor: number) => void;
  onWhole: () => void;
}

export function ToolBar({ design, garden, hasPlan, planState, layers, zoom, locked, onLayers, onZoom, onWhole }: Props) {
  const say = useSay();
  const text = (icon: IconName, words: string) => <><Icon name={icon} /><span>{words}</span></>;
  const layer = (key: keyof Layers, words: string) => <label className="c"><input type="checkbox" checked={layers[key]} onChange={(e) => onLayers({ [key]: e.target.checked })} /> {words}</label>;
  return (
    <div className="bar tools">
      {design && (
        <>
          {design.garden && <button type="button" title={say("Dodaj", "Add")} className="main" data-add disabled={locked} aria-haspopup="dialog" aria-expanded={design.adding} onClick={(e) => { const { left, top } = e.currentTarget.getBoundingClientRect(); design.onAdd([left, top - 6]); }}>{text("plus", say("Dodaj", "Add"))}</button>}
          <button type="button" className="brief" title={say("Cofnij", "Undo")} disabled={!design.canUndo} aria-keyshortcuts="Control+Z Meta+Z" onClick={design.onUndo}>{text("undo", say("Cofnij", "Undo"))}</button>
          <button type="button" className="brief" title={say("Ponów", "Redo")} disabled={!design.canRedo} aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z" onClick={design.onRedo}>{text("redo", say("Ponów", "Redo"))}</button>
          {design.garden && <button type="button" title={say("Kostka", "Paving")} className="roomy" disabled={locked && !design.paving} aria-pressed={design.paving} onClick={(e) => design.onPaving(e.detail === 0)}>{text("trail", say("Kostka", "Paving"))}</button>}
          {design.garden && <button type="button" title={say("Rośliny", "Plants")} aria-pressed={design.palette === "plants"} onClick={() => design.onPalette("plants")}>{text("plant", say("Rośliny", "Plants"))}</button>}
          {design.garden && <button type="button" title={say("Wyposażenie", "Furnishings")} aria-pressed={design.palette === "pieces"} onClick={() => design.onPalette("pieces")}>{text("chair", say("Wyposażenie", "Furnishings"))}</button>}
          {design.garden && <button type="button" className="brief" title={say("Słońce i pory roku", "Sun and seasons")} aria-pressed={design.sun} onClick={design.onSun}>{text("sun", say("Słońce i pory roku", "Sun and seasons"))}</button>}
        </>
      )}
      <Menu stays className="lft upw" title={say("Warstwy", "Layers")} label={text("layers", say("Warstwy", "Layers"))}>
        {layer("photo", say("Zdjęcie lotnicze", "Aerial photo"))}
        {hasPlan && layer("plan", say("Rysunek planu", "Drawing of the plan"))}
        {layers.plan && planState.loading && <small role="status">{say("Pobieram rysunek…", "Loading the drawing…")}</small>}
        {layers.plan && planState.problem && <small role="alert">{planState.problem}</small>}
        {garden ? layer("labels", say("Opisy i wymiary", "Labels and sizes")) : layer("area", say("Obszar zabudowy (4 m od granic)", "Buildable area (4 m from the boundaries)"))}
      </Menu>
      {design?.garden && <button type="button" title={say("Spacer 3D", "3D walk")} onClick={design.onWalk}>{text("walk", say("Spacer 3D", "3D walk"))}</button>}
      <div className="seg push" role="group" aria-label={say("Powiększenie", "Zoom")}>
        <button type="button" aria-label={say("Oddal", "Zoom out")} onClick={() => onZoom(1 / 1.5)} disabled={zoom <= 1}><Icon name="minus" /></button>
        <button type="button" aria-label={say("Przybliż", "Zoom in")} onClick={() => onZoom(1.5)}><Icon name="plus" /></button>
        <button type="button" aria-label={say("Cała działka", "Whole plot")} onClick={onWhole}><Icon name="fit" /></button>
      </div>
    </div>
  );
}
