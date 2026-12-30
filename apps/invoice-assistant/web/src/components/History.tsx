import { localeOf } from "language";
import { useLanguage, useSay } from "language/react";
import type { Decision, Invoice, InvoiceState } from "../../../shared/types";

/** Who decided and when. What nobody wrote down is said to be unknown. */
export function History({ invoice: { state, decisions } }: { invoice: Invoice }) {
  const say = useSay();
  const language = useLanguage();
  const first = decisions[0]?.before ?? state;
  if (!decisions.length && first === "to_check") return null;
  const made: Record<InvoiceState, string> = { approved: say("Zatwierdzono", "Approved"), rejected: say("Odrzucono", "Rejected"), to_check: "" };
  const undone: Record<InvoiceState, string> = { approved: say("Cofnięto zatwierdzenie", "Approval taken back"), rejected: say("Cofnięto odrzucenie", "Rejection taken back"), to_check: "" };
  const at = (one: Decision) => new Date(one.at).toLocaleString(localeOf(language), { dateStyle: "medium", timeStyle: "short" });
  return (
    <section className="history" aria-label={say("Historia decyzji", "History of decisions")}>
      <h3>{say("Historia decyzji", "History of decisions")}</h3>
      <ol>
        {first !== "to_check" && <li><b>{made[first]}</b> <small>{say("Nie zapisano, kto i kiedy. Tak jest w danych przykładowych i przy decyzjach sprzed tej historii.", "It was not written down who did it and when. So it is in the demo data and for decisions from before this history.")}</small></li>}
        {decisions.map((one, index) => <li key={index}><b>{one.after === "to_check" ? undone[one.before] : made[one.after]}</b> <small>{one.by ?? say("gość", "a guest")}, <time dateTime={one.at}>{at(one)}</time></small></li>)}
      </ol>
    </section>
  );
}
