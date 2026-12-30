"use client";

import { localeOf } from "language";
import { useLanguage, useSay } from "language/react";
import type { UsageSum } from "model-usage";
import Link from "next/link";
import { use } from "react";
import { seconds, useApi } from "@/components/api";
import { dollars } from "@/components/UsageReport";
import { runWords, TONE } from "@/components/runWords";
import { agentNames, type RunRecord } from "@/lib/contract";

export default function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const say = useSay();
  const locale = localeOf(useLanguage());
  const names = agentNames(say);
  const { BY, DECISION, MARK, STATUS } = runWords(say);
  const { id } = use(params);
  const { data: run, error } = useApi<RunRecord & { mine: boolean; usage: (UsageSum & { app: string })[] }>(`/api/runs/${encodeURIComponent(id)}`);
  const longest = Math.max(1, ...(run?.steps.map((s) => s.ms ?? 0) ?? []));
  const spent = (u: UsageSum) => {
    const [input, cached, output] = [u.input + u.cacheRead + u.cacheWrite, u.cacheRead, u.output].map((n) => n.toLocaleString(locale));
    const cost = u.subscriptionUsd ? say(`${dollars(u.subscriptionUsd)} wartości z abonamentu`, `worth ${dollars(u.subscriptionUsd)} on the subscription`) : u.unpriced ? say("cena nieznana", "price not known") : dollars(u.apiUsd);
    return say(`${input} tokenów wejścia (${cached} z pamięci podręcznej), ${output} wyjścia, ${cost}`, `${input} input tokens (${cached} from the cache), ${output} output, ${cost}`);
  };
  const graph = run && `/graphs?agent=${run.agentId}&source=${encodeURIComponent(`run:${run.id}`)}`;
  return (
    <main className="stack">
      <p><Link href="/runs">{say("← Przebiegi", "← Runs")}</Link></p>
      {error && <p className="problem">{error}</p>}
      {run && (
        <div className="run">
          <section className="panel">
            <h2>{say("Przebieg", "Run")}</h2>
            <h1 className="heading">{names[run.agentId]}<span className={`flag ${TONE[run.status]}`}>{STATUS[run.status]}</span>{run.mark && <span className={`flag ${run.mark}`}>{MARK[run.mark]} {say("odpowiedź", "answer")}</span>}</h1>
            <dl className="facts">
              <dt>{say("Rozpoczęty", "Started")}</dt><dd>{new Date(run.startedAt).toLocaleString(locale)}</dd><dt>{say("Czas całej tury", "Time of the whole turn")}</dt><dd>{seconds(run.ms)}</dd>
              {run.request && <><dt>{say("Zlecenie", "Task")}</dt><dd>{run.request}</dd></>}{run.route && <><dt>{say("Decyzja", "Decision")}</dt><dd>{DECISION[run.route.decision]} ({BY[run.route.by]}, {seconds(run.route.ms)})</dd><dt>{say("Powód", "Reason")}</dt><dd>{run.route.reason}</dd></>}
              {!!run.skills?.length && <><dt>{say("Skille", "Skills")}</dt><dd>{run.skills.map((s, i) => <span key={s.id}>{i > 0 && ", "}<Link href={`/skills/${s.id}`}>{s.name}</Link> v{s.version}</span>)}</dd></>}{run.usage.length > 0 && <><dt>{say("Użycie modelu", "Model usage")}</dt><dd>{run.usage.map((u) => <div key={`${u.app} ${u.key}`}>{u.key}: {spent(u)}</div>)}</dd></>}{run.result && <><dt>{say("Wynik", "Result")}</dt><dd>{run.result}</dd></>}{run.ref && <><dt>{say("Numer u agenta", "Number at the agent")}</dt><dd>{run.ref}</dd></>}
            </dl>
            {run.review?.reason && <p className="note">{say("Źle:", "Wrong:")} {run.review.reason}</p>}
            {run.error && <p className="problem">{run.error}</p>}
            <p className="row">{run.mine && <Link href={`/?c=${encodeURIComponent(run.conversationId)}`}>{say("Otwórz rozmowę", "Open the conversation")}</Link>}{graph && <Link href={graph}>{say("Pokaż na grafie", "Show on the graph")}</Link>}</p>
          </section>
          <section className="panel">
            <h2>{say("Kroki", "Steps")}</h2>
            {!run.steps.length && <p className="quiet">{say("Agent nie zgłosił kroków.", "The agent reported no steps.")}</p>}
            <ol className="timeline">{run.steps.map((s, i) => (
              <li key={i} className={s.tone ?? ""}><div><strong>{s.title}</strong><small>{s.ms ? seconds(s.ms) : ""}</small></div>{s.detail && <p>{s.detail}</p>}{!!s.ms && <progress max={longest} value={s.ms} aria-hidden="true" />}<small>{s.path.join(" → ")}</small></li>
            ))}</ol>
          </section>
        </div>
      )}
    </main>
  );
}
