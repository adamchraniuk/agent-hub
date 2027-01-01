"use client";

import "../../admin.css";
import { localeOf } from "language";
import { useLanguage, useSay } from "language/react";
import type { UsageSum } from "model-usage";
import Link from "next/link";
import { use } from "react";
import { seconds, useApi } from "@/components/api";
import { dollars } from "@/components/UsageReport";
import { runWords, TONE } from "@/components/runWords";
import { isRawName, stepTitle } from "@/components/stepWords";
import { agentNames, isActive, type RunRecord } from "@/lib/contract";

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
  const failed = run?.status === "error" || run?.status === "interrupted";
  return (
    <main className="stack report">
      <p><Link className="tap" href="/runs">{say("← Przebiegi", "← Runs")}</Link></p>
      {error && <p className="problem">{error}</p>}
      {run && <>
        <header>
          <div><h1>{names[run.agentId]}: <span className={`state ${TONE[run.status]}`}>{STATUS[run.status]}</span></h1>
            <p className="quiet">{new Date(run.startedAt).toLocaleString(locale)} · {say("czas całej tury:", "time of the whole turn:")} {seconds(run.ms)}</p></div>
          <p className="row">{run.mine && <Link className="tap" href={`/?c=${encodeURIComponent(run.conversationId)}`}>{say("Otwórz rozmowę", "Open the conversation")}</Link>}{graph && <Link className="tap" href={graph}>{say("Pokaż na grafie", "Show on the graph")}</Link>}</p>
        </header>
        {run.mark && <p className={`verdict ${run.mark}`}><strong>{MARK[run.mark]} {say("odpowiedź", "answer")}</strong>{run.review?.reason && <>: {run.review.reason}</>}</p>}
        <section aria-label={say("Droga odpowiedzi", "The way of the answer")}>
          <ol className="steps">
            <li><strong>{say("Zlecenie", "Task")}</strong><p>{run.request || say("Bez treści", "No content")}</p></li>
            {run.route && <li><div><strong>{say("Wybór agenta:", "Choice of the agent:")} {DECISION[run.route.decision]}</strong><small>{seconds(run.route.ms)}</small></div><p>{run.route.reason}</p><small>{say("Kto zdecydował:", "Decided by:")} {BY[run.route.by]}</small></li>}
            {run.steps.map((s, i) => <li key={i} className={s.tone}><div><strong>{stepTitle(s.title, say)}</strong>{!!s.ms && <small>{seconds(s.ms)}</small>}</div>{s.detail && <p>{s.detail}</p>}{!!s.ms && <progress max={longest} value={s.ms} aria-hidden="true" />}</li>)}
            {!run.steps.length && !isActive(run.status) && <li><p className="quiet">{say("Agent nie zgłosił kroków.", "The agent reported no steps.")}</p></li>}
            <li className={`end ${failed ? "error" : ""}`}><strong>{say("Wynik:", "Result:")} <span className={`state ${TONE[run.status]}`}>{STATUS[run.status]}</span></strong>{run.error && <p className="bad">{run.error}</p>}{run.result && <p>{run.result}</p>}</li>
          </ol>
        </section>
        <section aria-label={say("Szczegóły", "Details")}>
          <h2>{say("Szczegóły", "Details")}</h2>
          <dl className="facts">
            {run.ref && <><dt>{say("Numer u agenta", "Number at the agent")}</dt><dd>{run.ref}</dd></>}
            {!!run.skills?.length && <><dt>{say("Skille", "Skills")}</dt><dd>{run.skills.map((s, i) => <span key={s.id}>{i > 0 && ", "}<Link href={`/skills/${s.id}`}>{s.name}</Link> v{s.version}</span>)}</dd></>}
            <dt>{say("Użycie modelu", "Model usage")}</dt><dd>{run.usage.length ? run.usage.map((u) => <div key={`${u.app} ${u.key}`}>{u.key}: {spent(u)}</div>) : say("bez wywołań modelu", "no model calls")}</dd>
          </dl>
          {run.steps.some((s) => s.path.length > 0 || isRawName(s.title)) && <details><summary>{say("Nazwy wewnętrzne kroków", "Internal names of the steps")}</summary><ol className="paths">{run.steps.map((s, i) => <li key={i}>{stepTitle(s.title, say)}: <code>{(isRawName(s.title) && !s.path.includes(s.title) ? [s.title, ...s.path] : s.path).join(" → ")}</code></li>)}</ol></details>}
        </section>
      </>}
    </main>
  );
}
