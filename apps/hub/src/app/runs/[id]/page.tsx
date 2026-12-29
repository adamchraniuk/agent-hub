"use client";

import Link from "next/link";
import { use } from "react";
import { seconds, useApi } from "@/components/api";
import { BY, DECISION, MARK, STATUS, TONE } from "@/components/runWords";
import { AGENT_NAMES, type RunRecord } from "@/lib/contract";

export default function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: run, error } = useApi<RunRecord & { mine: boolean }>(`/api/runs/${encodeURIComponent(id)}`);
  const longest = Math.max(1, ...(run?.steps.map((s) => s.ms ?? 0) ?? []));
  const graph = run && `/graphs?agent=${run.agentId}&source=${encodeURIComponent(`run:${run.id}`)}`;
  return (
    <main className="stack">
      <p><Link href="/runs">← Przebiegi</Link></p>
      {error && <p className="problem">{error}</p>}
      {run && (
        <div className="run">
          <section className="panel">
            <h2>Przebieg</h2>
            <h1 className="heading">{AGENT_NAMES[run.agentId]}<span className={`flag ${TONE[run.status]}`}>{STATUS[run.status]}</span>{run.mark && <span className={`flag ${run.mark}`}>{MARK[run.mark]} odpowiedź</span>}</h1>
            <dl className="facts">
              <dt>Rozpoczęty</dt><dd>{new Date(run.startedAt).toLocaleString("pl-PL")}</dd><dt>Czas całej tury</dt><dd>{seconds(run.ms)}</dd>
              {run.request && <><dt>Zlecenie</dt><dd>{run.request}</dd></>}{run.route && <><dt>Decyzja</dt><dd>{DECISION[run.route.decision]} ({BY[run.route.by]}, {seconds(run.route.ms)})</dd><dt>Powód</dt><dd>{run.route.reason}</dd></>}
              {!!run.skills?.length && <><dt>Skille</dt><dd>{run.skills.map((s, i) => <span key={s.id}>{i > 0 && ", "}<Link href={`/skills/${s.id}`}>{s.name}</Link> v{s.version}</span>)}</dd></>}{run.result && <><dt>Wynik</dt><dd>{run.result}</dd></>}{run.ref && <><dt>Numer u agenta</dt><dd>{run.ref}</dd></>}
            </dl>
            {run.review?.reason && <p className="note">Źle: {run.review.reason}</p>}
            {run.error && <p className="problem">{run.error}</p>}
            <p className="row">{run.mine && <Link href={`/?c=${encodeURIComponent(run.conversationId)}`}>Otwórz rozmowę</Link>}{graph && <Link href={graph}>Pokaż na grafie</Link>}</p>
          </section>
          <section className="panel">
            <h2>Kroki</h2>
            {!run.steps.length && <p className="quiet">Agent nie zgłosił kroków.</p>}
            <ol className="timeline">{run.steps.map((s, i) => (
              <li key={i} className={s.tone ?? ""}><div><strong>{s.title}</strong><small>{s.ms ? seconds(s.ms) : ""}</small></div>{s.detail && <p>{s.detail}</p>}{!!s.ms && <progress max={longest} value={s.ms} aria-hidden="true" />}<small>{s.path.join(" → ")}</small></li>
            ))}</ol>
          </section>
        </div>
      )}
    </main>
  );
}
