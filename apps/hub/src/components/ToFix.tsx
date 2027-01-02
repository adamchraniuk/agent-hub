"use client";

import { useSay } from "language/react";
import Link from "next/link";
import { useState } from "react";
import { api, messageOf, useApi, when } from "./api";
import { agentNames, type RunRecord } from "@/lib/contract";

/** The answers marked as bad, until someone says that they are fixed. */
export function ToFix() {
  const say = useSay();
  const names = agentNames(say);
  const { data, error, reload } = useApi<RunRecord[]>("/api/runs?fix=1");
  const [problem, setProblem] = useState("");
  const act = (work: Promise<unknown>) => work.then(() => { setProblem(""); reload(); }, (e) => setProblem(messageOf(e)));
  return (
    <section aria-label={say("Do poprawy", "To fix")}>
      <h2>{say("Do poprawy", "To fix")}{!!data && `: ${data.length}`}</h2>
      {!!data?.length && <p>{say("Odpowiedzi ocenione w czacie jako złe.", "Answers marked as bad in the chat.")}</p>}
      {(problem || error) && <p className="problem">{problem || error}</p>}
      {data?.length === 0 && <p className="quiet">{say("Nic tu nie ma. Oceń odpowiedź w czacie jako złą, a trafi na tę listę.", "Nothing here. Mark an answer in the chat as bad, and it comes to this list.")}</p>}
      <ul className="lines">{data?.map((run) => {
        const url = `/api/runs/${encodeURIComponent(run.id)}`;
        const { reason, rightAgent, caseAt } = run.review ?? {};
        return (
          <li key={run.id}>
            <span><small>{names[run.agentId]} · {when(run.startedAt)}</small><strong>{run.request ?? say("Bez treści", "No content")}</strong>{reason && <small>{say("Źle:", "Wrong:")} {reason}</small>}{rightAgent && <small>{say("Powinien odpowiedzieć:", "Should have answered:")} {names[rightAgent]}</small>}</span>
            <span className="tools"><Link className="tap" href={`/runs/${run.id}`}>{say("Przebieg", "Run")}</Link>
              {caseAt ? <span className="flag good">{say("przypadek zapisany", "case saved")}</span> : <button type="button" onClick={() => void act(api(`${url}/case`, { method: "POST" }))}>{say("Utwórz przypadek testowy", "Make a test case")}</button>}
              <button type="button" onClick={() => void act(api(url, { method: "PATCH", body: { fixed: true } }))}>{say("Poprawione", "Fixed")}</button></span>
          </li>
        );
      })}</ul>
      {!!data?.length && <p className="hint">{say("Przypadki trafiają do", "The cases go to")} <code>.local/cases</code>. {say("Zły wybór agenta sprawdza potem", "A wrong choice of agent is then checked by")} <code>bun run eval</code>, {say("odpowiedzi huba", "the hub's answers by")} <code>bun run eval:hub</code>, {say("a resztę uruchamia się w projekcie agenta.", "and the rest is run in the project of the agent.")}</p>}
    </section>
  );
}
