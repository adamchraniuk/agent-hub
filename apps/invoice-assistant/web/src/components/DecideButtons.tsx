import { useSay } from "language/react";
import { useId, useRef, useState } from "react";
import type { Decided } from "../../../shared/types";
import { send } from "./api";
import { useAction } from "./useAction";
import { numberName } from "./words";

type State = "approved" | "rejected";

/** A decision cannot be taken back, so it asks first, except for the approval of one Invoice that the person looks at. */
export function DecideButtons({ ids, stopped = false, onDecided }: { ids: string[]; stopped?: boolean; onDecided: (said: string) => void }) {
  const say = useSay();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [wanted, setWanted] = useState<State>("approved");
  const { busy, error, run } = useAction();

  const decide = (state: State) => run(async () => {
    const { changed, skipped } = await send<Decided>("invoices/decide", { ids, state });
    dialog.current?.close();
    const numbers = (why: Decided["skipped"][number]["why"]) => skipped.filter((one) => one.why === why).map((one) => numberName(say, one)).join(", ");
    onDecided([
      `${state === "approved" ? say("Zatwierdzone faktury", "Invoices approved") : say("Odrzucone faktury", "Invoices rejected")}: ${changed.length}.`,
      numbers("findings") && `${say("Pominięte, bo mają otwarte uwagi", "Left out, because they have open findings")}: ${numbers("findings")}.`,
      numbers("unsure") && `${say("Pominięte, bo model nie odczytał wszystkiego", "Left out, because the model did not read everything")}: ${numbers("unsure")}.`,
      numbers("decided") && `${say("Pominięte, bo decyzja już zapadła", "Left out, because they were decided before")}: ${numbers("decided")}.`,
    ].filter(Boolean).join(" "));
  });
  const ask = (state: State) => {
    setWanted(state);
    if (state === "approved" && ids.length === 1) void decide(state);
    else dialog.current?.showModal();
  };
  const verb = wanted === "approved" ? say("Zatwierdź", "Approve") : say("Odrzuć", "Reject");
  return (
    <>
      <button type="button" className="primary" disabled={busy || stopped} onClick={() => ask("approved")}>{say("Zatwierdź", "Approve")}</button>
      <button type="button" className="danger" disabled={busy} onClick={() => ask("rejected")}>{say("Odrzuć", "Reject")}</button>
      {error && <p role="alert" className="problem">{error}</p>}
      <dialog ref={dialog} aria-labelledby={title}>
        <h2 id={title}>{wanted === "approved" ? say("Zatwierdzić faktury?", "Approve the invoices?") : say("Odrzucić faktury?", "Reject the invoices?")}</h2>
        <p>{say("Liczba faktur", "Invoices")}: <b>{ids.length}</b>. {say("Tej decyzji nie można cofnąć.", "This decision cannot be taken back.")}</p>
        <div className="buttons">
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>{say("Anuluj", "Cancel")}</button>
          <button type="button" className={wanted === "approved" ? "primary" : "danger"} disabled={busy} onClick={() => decide(wanted)}>{verb}: {ids.length}</button>
        </div>
      </dialog>
    </>
  );
}
