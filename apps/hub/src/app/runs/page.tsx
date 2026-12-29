"use client";

import Link from "next/link";
import { useState } from "react";
import { seconds, useApi, when } from "@/components/api";
import { BY, DECISION, MARK, STATUS, TONE } from "@/components/runWords";
import { AGENT_IDS, AGENT_NAMES, type RunRecord } from "@/lib/contract";

export default function RunsPage() {
  const [agent, setAgent] = useState("");
  const { data, error, reload } = useApi<RunRecord[]>(`/api/runs${agent ? `?agent=${agent}` : ""}`);
  return (
    <main className="stack">
      <section className="panel">
      <header className="split"><h1>Przebiegi</h1><div className="tools"><span className="quiet">Dziennik wszystkich zleceń dla agentów.</span>
        <label>Agent <select value={agent} onChange={(e) => setAgent(e.target.value)}><option value="">wszyscy</option>{[...AGENT_IDS, "hub" as const].map((a) => <option key={a} value={a}>{AGENT_NAMES[a]}</option>)}</select></label>
        <button type="button" onClick={reload}>Odśwież</button></div></header>
      {error && <p className="problem">{error}</p>}
      {data?.length === 0 && <p className="quiet">Nie ma jeszcze przebiegów.</p>}
      {!!data?.length && (
        <div className="scroll"><table>
          <thead><tr><th>Kiedy</th><th>Zlecenie</th><th>Agent</th><th>Decyzja</th><th>Kto zdecydował</th><th>Wybór agenta</th><th>Razem</th><th>Kroki</th><th>Stan</th><th>Ocena</th></tr></thead>
          <tbody>{data.map((r) => (
            <tr key={r.id}><td><Link href={`/runs/${r.id}`}>{when(r.startedAt)}</Link></td><td className="request">{r.request ?? "–"}{r.ref && <small>{r.ref}</small>}</td><td>{AGENT_NAMES[r.agentId]}</td><td>{r.route ? DECISION[r.route.decision] : "–"}</td><td>{r.route ? BY[r.route.by] : "–"}</td><td>{r.route ? seconds(r.route.ms) : "–"}</td><td>{seconds(r.ms)}</td><td>{r.steps.length}</td><td><span className={`flag ${TONE[r.status]}`}>{STATUS[r.status]}</span></td><td>{r.mark && <span className={`flag ${r.mark}`}>{MARK[r.mark]}</span>}</td></tr>
          ))}</tbody>
        </table></div>
      )}
      </section>
    </main>
  );
}
