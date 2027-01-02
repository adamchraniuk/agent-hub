import { useSay } from "language/react";
import { useRef } from "react";
import type { Removed } from "../../../shared/types";
import { ask } from "./api";
import { ConfirmDialog } from "./ConfirmDialog";
import { useAction } from "./useAction";

/** Only for an Invoice from an uploaded file. */
export function DeleteInvoice({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const say = useSay();
  const dialog = useRef<HTMLDialogElement>(null);
  const { busy, error, run, clear } = useAction();
  const remove = () => void run(async () => {
    await ask<Removed>(`invoices/${id}`, { method: "DELETE" });
    dialog.current?.close();
    onDeleted();
  });
  return (
    <>
      <button type="button" className="txt" onClick={() => { clear(); dialog.current?.showModal(); }}>{say("Usuń fakturę i plik", "Delete the invoice and the file")}</button>
      <ConfirmDialog dialog={dialog} title={say("Usunąć fakturę i plik?", "Delete the invoice and the file?")} verb={busy ? say("Usuwam…", "Deleting…") : say("Usuń", "Delete")} tone="no" busy={busy} error={error} onYes={remove}>
        <p>{say("Zniknie oryginał, odczytane wartości i historia decyzji. Jeśli z tego pliku powstała też faktura w drugiej firmie biura, zniknie razem z nią. Nie da się tego cofnąć.", "The original, the values that were read and the history of decisions will be gone. If the file also made an invoice in another company of the office, it goes too. This cannot be undone.")}</p>
        <p>{say("Zostaną: rozmowy z agentem, zapisane artefakty, napisane wiadomości, firma dodana z tej faktury i kopie zapasowe.", "What stays: conversations with the agent, saved artifacts, written messages, a company added from this invoice, and backups.")}</p>
      </ConfirmDialog>
    </>
  );
}
