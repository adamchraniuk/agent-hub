import { useSay } from "language/react";
import type { ReactNode } from "react";
import { type Invoice, STOPS_APPROVAL } from "../../../shared/types";
import { useActs } from "./acts";

/** The decision about one Invoice, always in view. `children` is where to go from here. */
export function DecideBar({ invoice: { id, state, unsure, attention }, children }: { invoice: Invoice; children?: ReactNode }) {
  const say = useSay();
  const acts = useActs();
  const why = unsure.length ? say("Zatwierdzisz po uzupełnieniu wartości.", "You can approve it after the values are filled in.")
    : attention.some((kind) => STOPS_APPROVAL.includes(kind)) ? say("Zatwierdzisz po wyjaśnieniu uwag.", "You can approve it after the findings are closed.") : "";
  return (
    <div className="end" role="group" aria-label={say("Decyzja", "Decision")}>
      {acts.error && <p role="alert" className="error">{acts.error}</p>}
      {state === "to_check" ? (
        <>
          <button type="button" className="main" disabled={acts.busy || !!why} aria-describedby={why ? "why-stopped" : undefined} onClick={() => void acts.decide([id], "approved")}>{say("Zatwierdź", "Approve")}</button>
          <button type="button" className="no" disabled={acts.busy} onClick={() => void acts.decide([id], "rejected")}>{say("Odrzuć", "Reject")}</button>
          {why && <small id="why-stopped">{why}</small>}
        </>
      ) : (
        <>
          <span>{state === "approved" ? say("Zatwierdzona.", "Approved.") : say("Odrzucona, nie wchodzi do sum.", "Rejected, not in the sums.")}</span>
          <button type="button" disabled={acts.busy} onClick={() => void acts.undo([id])}>{say("Cofnij decyzję", "Take the decision back")}</button>
        </>
      )}
      {children}
    </div>
  );
}
