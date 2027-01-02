import { useSay } from "language/react";
import type { ReactNode } from "react";
import { type Invoice, STOPS_APPROVAL } from "../../../shared/types";
import { useActs } from "./acts";

/** The decision about one Invoice, always in view. `children` is where to go from here. */
export function DecideBar({ invoice: { id, state, unsure, attention, ifPaid }, trial, onTrial, children }: { invoice: Invoice; trial: boolean; onTrial: (trial: boolean) => void; children?: ReactNode }) {
  const say = useSay();
  const acts = useActs();
  const why = unsure.length ? say("Zatwierdzisz po uzupełnieniu wartości.", "You can approve it after the values are filled in.")
    : attention.some((kind) => STOPS_APPROVAL.includes(kind)) ? say("Zatwierdzisz po wyjaśnieniu uwag.", "You can approve it after the findings are closed.") : "";
  const isTrial = trial && ifPaid.length > 0;
  return (
    <div className={isTrial ? "end trial" : "end"} role="group" aria-label={say("Decyzja", "Decision")}>
      {acts.error && <p role="alert" className="error">{acts.error}</p>}
      {!isTrial && (
        <div className="choices">
          {state === "to_check" ? (
            <>
              <button type="button" className="main" disabled={acts.busy || !!why} aria-describedby={why ? "why-stopped" : undefined} onClick={() => void acts.decide([id], "approved")}>{say("Zatwierdź", "Approve")}</button>
              <button type="button" className="no" disabled={acts.busy} onClick={() => void acts.decide([id], "rejected")}>{say("Odrzuć", "Reject")}</button>
            </>
          ) : <button type="button" disabled={acts.busy} onClick={() => void acts.undo([id])}>{say("Cofnij decyzję", "Take the decision back")}</button>}
          {children}
        </div>
      )}
      <div className="about">
        {isTrial ? <p role="status"><b>{say("Na próbę, nic się nie zapisało.", "A trial, nothing was saved.")}</b> {say("Tak byłoby, gdyby tę fakturę zapłacono dziś.", "So it would be if this invoice were paid today.")}</p>
          : state === "approved" ? <span>{say("Zatwierdzona.", "Approved.")}</span>
          : state === "rejected" ? <span>{say("Odrzucona, nie wchodzi do sum.", "Rejected, not in the sums.")}</span>
          : why && <small id="why-stopped">{why}</small>}
        {ifPaid.length > 0 && <button key="trial" type="button" className={isTrial ? "main" : "txt"} onClick={() => onTrial(!isTrial)}>{isTrial ? say("Wróć do tego, co jest", "Back to what is") : say("A gdyby zapłacono dziś?", "What if it were paid today?")}</button>}
      </div>
    </div>
  );
}
