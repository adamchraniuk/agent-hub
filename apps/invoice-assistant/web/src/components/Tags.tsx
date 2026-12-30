import { useSay } from "language/react";
import type { InvoiceSummary } from "../../../shared/types";
import { findingTitle, outOfScopeName, stateName } from "./words";

const TONES = { to_check: "tag", approved: "tag ok", rejected: "tag bad" };

/** What a person has to know about an Invoice before its values. */
export function Tags({ invoice: { state, unsure, attention, outOfScope, byModel, corrected } }: { invoice: InvoiceSummary }) {
  const say = useSay();
  return (
    <span className="tags">
      {unsure.length > 0 && <span className="tag warn">{say("Do uzupełnienia", "To fill in")}</span>}
      {attention.map((kind) => <span key={kind} className="tag warn">{findingTitle(say, kind)}</span>)}
      {outOfScope.length > 0 && <span className="tag">{say("Poza zakresem", "Out of scope")}: {outOfScope.map((why) => outOfScopeName(say)[why]).join(", ")}</span>}
      {byModel && state === "to_check" && !unsure.length && <span className="tag">{corrected ? say("Model, poprawiona", "Model, corrected") : say("Odczytał model", "Read by a model")}</span>}
      <span className={TONES[state]}>{stateName(say)[state]}</span>
    </span>
  );
}
