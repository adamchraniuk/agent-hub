"use client";

import { useSay } from "language/react";
import { useApi } from "@/components/api";
import { ToFix } from "@/components/ToFix";
import { agentNames, type EvalView } from "@/lib/contract";

export default function EvalsPage() {
  const say = useSay();
  const names = agentNames(say);
  const { data, error } = useApi<EvalView[]>("/api/evals");
  return (
    <main className="stack">
      <ToFix />
      <p className="quiet">{say("Wyniki pochodzą z projektów agentów. Hub ich nie uruchamia, bo każde uruchomienie zużywa limit modelu.", "The results come from the projects of the agents. The hub does not run them, because each run uses up the limit of the model.")}</p>
      {error && <p className="problem">{error}</p>}
      {!data && !error && <p className="quiet">{say("Zbieram wyniki…", "Collecting the results…")}</p>}
      {data?.map((v) => (
        <section key={`${v.source}-${v.title}`} className="panel" aria-label={v.title}>
          <h2>{names[v.source as keyof typeof names] ?? v.source}</h2>
          <p className="heading">{v.title}</p>
          {v.meta && <p className="quiet">{v.meta}</p>}
          {v.missing && <p className="quiet">{v.missing}</p>}
          {!!v.rows?.length && <div className="scroll"><table><thead><tr><th>{say("Co", "What")}</th><th>{say("Wynik", "Result")}</th><th>{say("Udział", "Share")}</th><th>{say("Szczegóły", "Details")}</th></tr></thead><tbody>{v.rows.map((r, i) => (
            <tr key={i}><td>{r.subject}</td><td>{r.passed}/{r.total}</td><td>{r.total > 0 && <span className="share"><progress max={r.total} value={r.passed} aria-label={say(`${r.passed} z ${r.total}`, `${r.passed} of ${r.total}`)} />{Math.round((r.passed / r.total) * 100)}%</span>}</td><td><small>{r.note}</small></td></tr>
          ))}</tbody></table></div>}
          {v.markdown && <details><summary>{say("Pokaż raport", "Show the report")}</summary><pre>{v.markdown}</pre></details>}
        </section>
      ))}
    </main>
  );
}
