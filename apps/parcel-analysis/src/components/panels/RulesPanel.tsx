import { useLanguage, useSay } from "language/react";
import { checkedByUser } from "@/lib/agent/zoning";
import type { WrongLight } from "@/lib/garden/light";
import { named } from "@/lib/names";
import { type CheckResult, NOT_CHECKED, type RuleResult } from "@/lib/rules/check";
import { GARDEN_NOT_CHECKED } from "@/lib/rules/garden";
import type { Note } from "@/lib/rules/marks";
import type { Zoning } from "@/lib/types";
import { lightText } from "../lightNotes";

interface Props {
  garden: boolean;
  zoning: Zoning | null;
  check: CheckResult;
  misplaced: WrongLight[];
  onShow: (element: string) => void;
  /** Absent while the project is changing. */
  onTask?: (note: Note) => void;
}

export function RulesPanel({ garden, zoning, check, misplaced, onShow, onTask }: Props) {
  const say = useSay();
  const language = useLanguage();
  const of = (status: RuleResult["status"]) => check.results.filter((r) => r.status === status);
  const [verify, passed] = [of("verify"), of("pass")];
  const rule = (r: RuleResult) => (
    <li key={r.id} className={r.status} data-testid={`rule-${r.id}`}>
      <div><strong>{named(r.title)}</strong> <small>{named(r.source)}</small></div>
      <p>{r.detail}</p>
      {(r.status === "verify" || (r.status === "fail" && r.elements[0])) && (
        <div className="row">
          {r.elements[0] && <button type="button" className="s" onClick={() => onShow(r.elements[0]!)}>{say("Pokaż na rysunku", "Show on the drawing")}</button>}
          {r.status === "verify" && <button type="button" className="s" disabled={!onTask} onClick={() => onTask?.(r)}>{say("Dodaj zadanie", "Add a task")}</button>}
        </div>
      )}
    </li>
  );
  return (
    <>
      {!garden && !checkedByUser(zoning) && <p className="note">{zoning?.confirmed ? say("Parametry w zakładce „Plan” przyjął agent i nikt ich nie sprawdził.", "The agent accepted the parameters in the “Plan” tab and nobody has checked them.") : say("Parametry w zakładce „Plan” nie są zatwierdzone.", "The parameters in the “Plan” tab are not confirmed.")} {say("Wynik sprawdzenia jest wstępny.", "The result of the check is preliminary.")}</p>}
      <ul className="rules" data-testid="failed">{of("fail").map(rule)}</ul>
      {verify.length > 0 && <><h3>{say("Do sprawdzenia", "To check")}: {verify.length}</h3><ul className="rules">{verify.map(rule)}</ul></>}
      {misplaced.length > 0 && (
        <section data-testid="light">
          <h3>{say("Rośliny a słońce", "Plants and sun")}: {misplaced.length}</h3>
          <ul className="rules">{misplaced.map((w) => <li key={`${w.id}-${w.name}`} className="verify"><div><strong>{w.name}</strong> <small>{w.label}</small></div><p>{lightText(w)}</p><div className="row"><button type="button" className="s" onClick={() => onShow(w.id)}>{say("Pokaż na rysunku", "Show on the drawing")}</button></div></li>)}</ul>
        </section>
      )}
      <details className="more"><summary>{say("Spełnione", "Met")} ({passed.length})</summary><ul className="rules">{passed.map(rule)}</ul></details>
      <details className="more"><summary>{say("Czego aplikacja nie sprawdza", "What the app does not check")}</summary><ul className="dots">{(garden ? GARDEN_NOT_CHECKED : NOT_CHECKED)[language].map((t) => <li key={t}>{t}</li>)}</ul></details>
    </>
  );
}
