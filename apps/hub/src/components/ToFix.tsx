"use client";

import Link from "next/link";
import { useState } from "react";
import { api, messageOf, useApi, when } from "./api";
import { AGENT_NAMES, type RunRecord } from "@/lib/contract";

/** The answers marked as bad, until someone says that they are fixed. */
export function ToFix() {
  const { data, error, reload } = useApi<RunRecord[]>("/api/runs?fix=1");
  const [problem, setProblem] = useState("");
  const act = (work: Promise<unknown>) => work.then(() => { setProblem(""); reload(); }, (e) => setProblem(messageOf(e)));
  return (
    <section className="panel" aria-label="Do poprawy">
      <h2>Do poprawy</h2>
      {(problem || error) && <p className="problem">{problem || error}</p>}
      {data?.length === 0 && <p className="quiet">Nic tu nie ma. Oceń odpowiedź w czacie jako złą, a trafi na tę listę.</p>}
      <ul className="lines">{data?.map((run) => {
        const url = `/api/runs/${encodeURIComponent(run.id)}`;
        const { reason, rightAgent, caseAt } = run.review ?? {};
        return (
          <li key={run.id}>
            <span><small>{AGENT_NAMES[run.agentId]} · {when(run.startedAt)}</small><strong>{run.request ?? "Bez treści"}</strong>{reason && <small>Źle: {reason}</small>}{rightAgent && <small>Powinien odpowiedzieć: {AGENT_NAMES[rightAgent]}</small>}</span>
            <span className="tools"><Link href={`/runs/${run.id}`}>Przebieg</Link>
              {caseAt ? <span className="flag good">przypadek zapisany</span> : <button type="button" onClick={() => void act(api(`${url}/case`, { method: "POST" }))}>Utwórz przypadek testowy</button>}
              <button type="button" onClick={() => void act(api(url, { method: "PATCH", body: { fixed: true } }))}>Poprawione</button></span>
          </li>
        );
      })}</ul>
      {!!data?.length && <p className="hint">Przypadki trafiają do <code>.local/cases</code>. Zły wybór agenta sprawdza potem <code>bun run eval</code>, odpowiedzi huba <code>bun run eval:hub</code>, a resztę uruchamia się w projekcie agenta.</p>}
    </section>
  );
}
