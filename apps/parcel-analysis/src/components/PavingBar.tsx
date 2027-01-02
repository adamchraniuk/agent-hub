import { useSay } from "language/react";
import type { Paving, PavingMode } from "./usePaving";

interface Props {
  paving: Paving;
  disabled: boolean;
  /** `byKey`: chosen without a pointer, so the aim is moved with the keyboard too. */
  onMode: (mode: PavingMode, byKey: boolean) => void;
  onEnd: () => void;
}

export function PavingBar({ paving, disabled, onMode, onEnd }: Props) {
  const say = useSay();
  const modes: [PavingMode, string][] = [["area", say("Powierzchnia", "Surface")], ["path", say("Ścieżka", "Path")], ["fix", say("Poprawianie", "Correcting")]];
  return (
    <div className="bar paving-bar" data-testid="paving-bar">
      <div className="seg" role="group" aria-label={say("Rysowanie kostki", "Drawing of paving")}>
        {modes.map(([mode, name]) => <button key={mode} type="button" aria-pressed={paving.mode === mode} onClick={(e) => onMode(mode, e.detail === 0)}>{name}</button>)}
      </div>
      <label className="c"><input type="checkbox" checked={paving.pulls} onChange={(e) => paving.setPulls(e.target.checked)} /> {say("Przyciąganie", "Snapping")}</label>
      <div className="push">
        {paving.canFinish && <button type="button" className="main" disabled={disabled} onClick={paving.finish}>{paving.mode === "path" ? say("Zakończ ścieżkę", "Finish the path") : say("Zamknij kształt", "Close the shape")}</button>}
        <button type="button" onClick={onEnd}>{say("Gotowe", "Done")}</button>
      </div>
    </div>
  );
}
