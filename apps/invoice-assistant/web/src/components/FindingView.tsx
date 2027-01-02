import { useSay } from "language/react";
import { useEffect, useRef } from "react";
import type { Finding } from "../../../shared/types";
import { EmptySheet } from "./EmptySheet";
import { FindingCard } from "./FindingCard";
import type { LetterOf } from "./useLetters";

/** A Finding that stands at no Invoice of the list, such as one about a missing Invoice. */
export function FindingView({ finding, company, back, isFar, onBack, letterOf }: { finding: Finding | undefined; company: string | undefined; back: string; isFar: boolean; onBack: () => void; letterOf: LetterOf }) {
  const say = useSay();
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = finding?.id;
  useEffect(() => heading.current?.focus(), [shown]);
  return (
    <section className="paper on-desk" aria-label={say("Uwaga", "Finding")}>
      <div className="pad">
        <button type="button" className={isFar ? "txt back far" : "txt back"} onClick={onBack}>{back}</button>
        <div className="head"><h2 ref={heading} tabIndex={-1}>{finding ? <span lang="pl">{finding.partner}</span> : say("Tej uwagi już nie ma", "This finding is not there any more")}</h2><p className="q" lang="pl">{company}</p></div>
        {finding?.kind === "missing" ? <EmptySheet finding={finding} company={company} letter={letterOf(finding.companyId, finding.month)} /> : finding ? <FindingCard finding={finding} letter={letterOf(finding.companyId, finding.month)} /> : <p>{say("Dane mogły się zmienić.", "The data may have changed.")}</p>}
      </div>
    </section>
  );
}
