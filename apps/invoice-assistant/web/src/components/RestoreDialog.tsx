import { useSay } from "language/react";
import type { RefObject } from "react";
import { ask } from "./api";
import { ConfirmDialog } from "./ConfirmDialog";
import { useAction } from "./useAction";

export function RestoreDialog({ dialog, onRestored }: { dialog: RefObject<HTMLDialogElement | null>; onRestored: () => void }) {
  const say = useSay();
  const { busy, error, run } = useAction();
  const restore = () => void run(async () => {
    await ask("office/restore", { method: "POST" });
    dialog.current?.close();
    onRestored();
  });
  return (
    <ConfirmDialog dialog={dialog} title={say("Przywrócić dane przykładowe?", "Restore the demo data?")} verb={busy ? say("Przywracam…", "Restoring…") : say("Przywróć", "Restore")} tone="no" busy={busy} error={error} onYes={restore}>
      <p>{say("Twoje biuro wróci do stanu początkowego, z datami liczonymi od dzisiaj. Wszystko, co w nim zmieniono lub dodano, zniknie, także dodane firmy z ich fakturami i historia decyzji.", "Your office goes back to how it was at the start, with dates counted from today. Everything changed or added in it will be gone, also the added companies with their invoices and the history of decisions.")}</p>
    </ConfirmDialog>
  );
}
