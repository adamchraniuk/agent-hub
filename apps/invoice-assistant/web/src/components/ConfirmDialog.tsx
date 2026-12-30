import { type ReactNode, type RefObject, useId } from "react";
import { useSay } from "language/react";

interface Props {
  dialog: RefObject<HTMLDialogElement | null>;
  title: string;
  verb: string;
  tone?: "main" | "no";
  busy: boolean;
  error?: string;
  onYes: () => void;
  children: ReactNode;
}

export function ConfirmDialog({ dialog, title, verb, tone = "main", busy, error, onYes, children }: Props) {
  const say = useSay();
  const heading = useId();
  return (
    <dialog ref={dialog} aria-labelledby={heading} onCancel={(event) => busy && event.preventDefault()}>
      <h2 id={heading}>{title}</h2>
      {children}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="row">
        <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>{say("Anuluj", "Cancel")}</button>
        <button type="button" className={tone} disabled={busy} onClick={onYes}>{verb}</button>
      </div>
    </dialog>
  );
}
