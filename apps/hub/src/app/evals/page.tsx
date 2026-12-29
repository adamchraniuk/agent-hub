"use client";

import { useApi } from "@/components/api";
import { ToFix } from "@/components/ToFix";
import { AGENT_NAMES, type EvalView } from "@/lib/contract";

export default function EvalsPage() {
  const { data, error } = useApi<EvalView[]>("/api/evals");
  return (
    <main className="stack">
      <ToFix />
      <p className="quiet">Wyniki pochodzą z projektów agentów. Hub ich nie uruchamia, bo każde uruchomienie zużywa limit modelu.</p>
      {error && <p className="problem">{error}</p>}
      {!data && !error && <p className="quiet">Zbieram wyniki…</p>}
      {data?.map((v) => (
        <section key={`${v.source}-${v.title}`} className="panel" aria-label={v.title}>
          <h2>{AGENT_NAMES[v.source as keyof typeof AGENT_NAMES] ?? v.source}</h2>
          <p className="heading">{v.title}</p>
          {v.meta && <p className="quiet">{v.meta}</p>}
          {v.missing && <p className="quiet">{v.missing}</p>}
          {!!v.rows?.length && <div className="scroll"><table><thead><tr><th>Co</th><th>Wynik</th><th>Udział</th><th>Szczegóły</th></tr></thead><tbody>{v.rows.map((r, i) => (
            <tr key={i}><td>{r.subject}</td><td>{r.passed}/{r.total}</td><td>{r.total > 0 && <span className="share"><progress max={r.total} value={r.passed} aria-label={`${r.passed} z ${r.total}`} />{Math.round((r.passed / r.total) * 100)}%</span>}</td><td><small>{r.note}</small></td></tr>
          ))}</tbody></table></div>}
          {v.markdown && <details><summary>Pokaż raport</summary><pre>{v.markdown}</pre></details>}
        </section>
      ))}
    </main>
  );
}
