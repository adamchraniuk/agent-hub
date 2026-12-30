import { useSay } from "language/react";
import { useRef, useState } from "react";
import { ask } from "./api";

export function RestoreButton({ onRestored }: { onRestored: () => void }) {
  const say = useSay();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function restore() {
    setBusy(true);
    setError("");
    try {
      await ask("office/restore", { method: "POST" });
      dialog.current?.close();
      onRestored();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className="restore" onClick={() => { setError(""); dialog.current?.showModal(); }}>{say("Przywróć dane", "Restore data")}</button>
      <dialog ref={dialog} aria-labelledby="restore-title" onCancel={(event) => busy && event.preventDefault()}>
        <h2 id="restore-title">{say("Przywrócić dane przykładowe?", "Restore the demo data?")}</h2>
        <p>{say("Twoje biuro wróci do stanu początkowego, z datami liczonymi od dzisiaj. Wszystko, co w nim zmieniono lub dodano, zniknie.", "Your office goes back to how it was at the start, with dates counted from today. Everything changed or added in it will be gone.")}</p>
        {error && <p role="alert" className="problem">{error}</p>}
        <div className="buttons">
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>{say("Anuluj", "Cancel")}</button>
          <button type="button" className="primary" disabled={busy} onClick={restore}>{busy ? say("Przywracam…", "Restoring…") : say("Przywróć", "Restore")}</button>
        </div>
      </dialog>
    </>
  );
}
