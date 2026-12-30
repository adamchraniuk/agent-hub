import { useSay } from "language/react";
import { type Edit, editText } from "@/lib/edits";

interface Props {
  edits: Edit[];
  busy: boolean;
  ready: boolean;
  /** Words that wait in the message field go with the changes. */
  withWords: boolean;
  onRestore: (id: string) => void;
  onFit: () => void;
}

export function EditsPanel({ edits, busy, ready, withWords, onRestore, onFit }: Props) {
  const say = useSay();
  if (!edits.length) return <p>{say("Przesuń coś na rysunku albo dodaj roślinę.", "Move something on the drawing or add a plant.")}</p>;
  return (
    <div data-testid="edits" className="edits">
      <ul>{edits.map((e) => <li key={e.id}><span><strong>{e.label}</strong> <small>{editText(e)}</small></span><button type="button" className="s" disabled={busy} aria-label={say(`Cofnij: ${e.label}`, `Undo: ${e.label}`)} onClick={() => onRestore(e.id)}>{say("Cofnij", "Undo")}</button></li>)}</ul>
      <button type="button" className="main" disabled={busy || !ready} onClick={onFit}>{busy ? say("Agent pracuje…", "The agent is working…") : say("Dopasuj projekt do moich zmian", "Fit the design to my changes")}</button>
      <p><small>{say("Agent zostawi te zmiany i ułoży resztę wokół nich.", "The agent will keep these changes and arrange the rest around them.")}{withWords ? say(" Uwzględni też opis z pola pod rysunkiem.", " It will also consider the text in the field under the drawing.") : ""}</small></p>
    </div>
  );
}
