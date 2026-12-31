import { useLanguage } from "language/react";
import type { SaidFinding } from "../../../shared/types";
import { useActs } from "./acts";

/** Findings as they were said in a report or a message, each with the way to its Invoice. */
export function SaidFindings({ title, findings }: { title: string; findings: SaidFinding[] }) {
  const language = useLanguage();
  const acts = useActs();
  return (
    <section aria-label={title}>
      <h3>{title}{findings.length > 0 && <>: {findings.length}</>}</h3>
      {findings.length > 0 && (
        <ul className="points">{findings.map(({ said, invoice }, at) => (
          <li key={at}>
            <span className="what">{invoice ? <button type="button" className="txt" lang="pl" onClick={() => acts.open(invoice)}>{said[language].title}</button> : <b lang="pl">{said[language].title}</b>}<small>{said[language].detail}</small></span>
            <span className="tag warn">{said[language].tag}</span>
            <b className="num">{said[language].amount}</b>
          </li>
        ))}</ul>
      )}
    </section>
  );
}
