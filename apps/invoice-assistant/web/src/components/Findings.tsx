import { useSay } from "language/react";
import type { Company, Finding } from "../../../shared/types";
import { FindingCard, type Open } from "./FindingCard";

export function Findings({ findings, companies, onOpen, onChanged }: { findings: Finding[]; companies: Company[]; onOpen: Open; onChanged: () => void }) {
  const say = useSay();
  const nameOf = new Map(companies.map(({ id, name }) => [id, name]));
  const cards = (some: Finding[]) => some.map((one) => <FindingCard key={one.id} finding={one} company={nameOf.get(one.companyId)} onOpen={onOpen} onChanged={onChanged} />);
  const [open, closed] = [findings.filter((one) => !one.closed), findings.filter((one) => one.closed)];
  return (
    <section className={open.length ? "attention" : "attention none"} aria-label={say("Do wyjaśnienia", "To look into")}>
      <h2 tabIndex={-1}>{open.length ? <>{say("Do wyjaśnienia", "To look into")} <span className="count" data-testid="open-findings">{open.length}</span></> : say("Nic nie wymaga wyjaśnienia", "Nothing to look into")}</h2>
      {open.length > 0 && <ul className="findings">{cards(open)}</ul>}
      {closed.length > 0 && (
        <details>
          <summary>{say("Zamknięte jako w porządku", "Closed as fine")}: {closed.length}</summary>
          <ul className="findings">{cards(closed)}</ul>
        </details>
      )}
    </section>
  );
}
