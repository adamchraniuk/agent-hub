import { useLanguage, useSay } from "language/react";
import type { Company } from "../../../shared/types";
import { formats } from "./words";

export interface ScopeProps {
  companies: Company[];
  months: string[];
  company: string | null;
  month: string | null;
  onScope: (change: { company?: string; month?: string }) => void;
}

/** The Company and the month of everything on the screen. */
export function Scope({ companies, months, company, month, onScope }: ScopeProps) {
  const say = useSay();
  const format = formats(useLanguage());
  return (
    <div className="pair">
      <select aria-label={say("Firma", "Company")} value={company ?? ""} onChange={({ target }) => onScope({ company: target.value })}>
        <option value="">{say("Wszystkie firmy", "All companies")}</option>
        {companies.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
      <select aria-label={say("Miesiąc", "Month")} value={month ?? ""} onChange={({ target }) => onScope({ month: target.value })}>
        <option value="">{say("Wszystkie miesiące", "All months")}</option>
        {(month && !months.includes(month) ? [month, ...months] : months).map((one) => <option key={one} value={one}>{format.month(one)}</option>)}
      </select>
    </div>
  );
}
