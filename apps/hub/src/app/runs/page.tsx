"use client";

import { useSay } from "language/react";
import Link from "next/link";
import { useState } from "react";
import { seconds, useApi, when } from "@/components/api";
import { runWords, TONE } from "@/components/runWords";
import { AGENT_IDS, agentNames, type RunRecord } from "@/lib/contract";

export default function RunsPage() {
  const say = useSay();
  const names = agentNames(say);
  const { BY, DECISION, MARK, STATUS } = runWords(say);
  const [agent, setAgent] = useState("");
  const { data, error, reload } = useApi<RunRecord[]>(`/api/runs${agent ? `?agent=${agent}` : ""}`);
  return (
    <main className="stack">
      <section className="panel">
      <header className="split"><h1>{say("Przebiegi", "Runs")}</h1><div className="tools"><span className="quiet">{say("Dziennik wszystkich zleceń dla agentów.", "A log of all tasks for the agents.")}</span>
        <label>Agent <select value={agent} onChange={(e) => setAgent(e.target.value)}><option value="">{say("wszyscy", "all")}</option>{[...AGENT_IDS, "hub" as const].map((a) => <option key={a} value={a}>{names[a]}</option>)}</select></label>
        <button type="button" onClick={reload}>{say("Odśwież", "Refresh")}</button></div></header>
      {error && <p className="problem">{error}</p>}
      {data?.length === 0 && <p className="quiet">{say("Nie ma jeszcze przebiegów.", "There are no runs yet.")}</p>}
      {!!data?.length && (
        <div className="scroll"><table>
          <thead><tr><th>{say("Kiedy", "When")}</th><th>{say("Zlecenie", "Task")}</th><th>Agent</th><th>{say("Decyzja", "Decision")}</th><th>{say("Kto zdecydował", "Decided by")}</th><th>{say("Wybór agenta", "Choice of agent")}</th><th>{say("Razem", "Total")}</th><th>{say("Kroki", "Steps")}</th><th>{say("Stan", "State")}</th><th>{say("Ocena", "Mark")}</th></tr></thead>
          <tbody>{data.map((r) => (
            <tr key={r.id}><td><Link href={`/runs/${r.id}`}>{when(r.startedAt)}</Link></td><td className="request">{r.request ?? "–"}{r.ref && <small>{r.ref}</small>}</td><td>{names[r.agentId]}</td><td>{r.route ? DECISION[r.route.decision] : "–"}</td><td>{r.route ? BY[r.route.by] : "–"}</td><td>{r.route ? seconds(r.route.ms) : "–"}</td><td>{seconds(r.ms)}</td><td>{r.steps.length}</td><td><span className={`flag ${TONE[r.status]}`}>{STATUS[r.status]}</span></td><td>{r.mark && <span className={`flag ${r.mark}`}>{MARK[r.mark]}</span>}</td></tr>
          ))}</tbody>
        </table></div>
      )}
      </section>
    </main>
  );
}
