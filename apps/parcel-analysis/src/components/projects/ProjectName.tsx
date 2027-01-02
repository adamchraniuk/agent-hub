import { useSay } from "language/react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { useUnsaved } from "ui/react";

/** The name of a project, changed in its place. `back` is the project whose button gets the focus again: after a save it may stand in another place of the list, as another button. */
export function ProjectName({ project, back, name, title, onSave }: { project: string; back: RefObject<string>; name: string; title: string; onSave: (name: string) => Promise<boolean> }) {
  const say = useSay();
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useUnsaved(text !== null && text.trim() !== name);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (text !== null || back.current !== project) return;
    back.current = "";
    button.current?.focus();
  });
  const close = () => { back.current = project; setText(null); };
  const save = async () => {
    if (text === null || busy) return;
    if (text.trim() === name) return close();
    setBusy(true);
    back.current = project;
    const saved = await onSave(text.trim());
    setBusy(false);
    if (saved) setText(null);
  };
  if (text === null) return <button ref={button} type="button" className="txt rename" aria-label={`${say("Zmień nazwę", "Rename")}: ${title}`} onClick={() => setText(name)}>{say("Zmień nazwę", "Rename")}</button>;
  return (
    <form className="name-form" onSubmit={(e) => { e.preventDefault(); void save(); }} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); close(); } }}>
      <input autoFocus aria-label={say("Nazwa projektu", "Name of the project")} maxLength={80} placeholder={say("np. Dom dla rodziców", "e.g. House for my parents")} value={text} onChange={(e) => setText(e.target.value)} />
      <button type="submit" disabled={busy}>{say("Zapisz", "Save")}</button>
      <button type="button" className="txt" onClick={close}>{say("Anuluj", "Cancel")}</button>
    </form>
  );
}
