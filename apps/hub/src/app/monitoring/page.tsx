"use client";

import "../admin.css";
import { localeOf, spoken } from "language";
import { useSay } from "language/react";
import type { UsageReport as Report } from "model-usage";
import Link from "next/link";
import { useState } from "react";
import { type Loaded, seconds, useApi, when } from "@/components/api";
import { runWords, TONE } from "@/components/runWords";
import { Records } from "@/components/Records";
import { apiCost, dollars, UsageReport } from "@/components/UsageReport";
import { useRefresh } from "@/components/useRefresh";
import { agentNames, type AgentStatus, type HubHistory, type HubLoad } from "@/lib/contract";

const LOAD_MS = 5000;
/** Each question about the agents goes to every one of them. */
const AGENTS_MS = 30_000;
const HISTORY_MS = 60_000;

/** A state this many turns old says nothing about now. */
const OLD_AFTER = 3;
const clock = (at: number) => new Date(at).toLocaleTimeString(localeOf(spoken()));
const isFresh = ({ data, at, error }: Pick<Loaded<unknown>, "data" | "at" | "error">, everyMs: number) => !!data && !error && Date.now() - at < OLD_AFTER * everyMs;

const time = (ms: number | null) => (ms === null ? "–" : seconds(ms));
const number = (value: number) => value.toLocaleString(localeOf(spoken()));
const share = (part: number, all: number) => (all ? (part / all).toLocaleString(localeOf(spoken()), { style: "percent", maximumFractionDigits: 1 }) : "–");

export default function MonitoringPage() {
  const say = useSay();
  const names = agentNames(say);
  const { BY, STATUS } = runWords(say);
  const [days, setDays] = useState(7);
  const [evals, setEvals] = useState(false);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const load = useApi<HubLoad>("/api/monitoring");
  const team = useApi<{ agents: (AgentStatus & { id: string; name: string })[] }>("/api/agents");
  const history = useApi<HubHistory & { usage: Report; me: string }>(`/api/monitoring/history?days=${days}&zone=${encodeURIComponent(zone)}${evals ? "&evals=1" : ""}`);
  useRefresh(load.reload, LOAD_MS);
  useRefresh(team.reload, AGENTS_MS);
  useRefresh(history.reload, HISTORY_MS);

  const now = load.data;
  const loadIsFresh = isFresh(load, LOAD_MS);
  const teamIsFresh = isFresh(team, AGENTS_MS);
  const [kept, setKept] = useState(history.data);
  if (history.data && history.data !== kept) setKept(history.data);
  const past = history.data ?? (history.error ? null : kept);
  const waits = !!past && !history.data;
  const places = now && ([[say("Miejsca dla agentów", "Places for the agents"), now.places.agents], [say("Miejsca dla huba", "Places for the hub"), now.places.hub]] as const);
  const chosen = past?.choices.reduce((sum, c) => sum + c.count, 0) ?? 0;
  const warnings = [
    ...(loadIsFresh && !now?.redis ? [say("Kolejka zadań (Redis) nie działa.", "The queue of tasks (Redis) is not running.")] : []),
    ...(loadIsFresh && now?.redis && !now.worker ? [say("Program wykonujący zadania nie działa. Zadania czekają.", "The program that does the tasks is not running. The tasks wait.")] : []),
    ...((teamIsFresh && team.data?.agents.flatMap((a) => (a.up ? (a.modelReady ? [] : [`${a.name}: ${say("bez modelu", "no model")}.`]) : [`${a.name}: ${say("nie odpowiada", "does not answer")}.`]))) || []),
  ];

  const agents = team.data?.agents;
  const running = agents?.filter((a) => a.up).length ?? 0;
  const answered = now && agents;
  const isFirst = !answered && !load.error && !team.error;
  const ended = past?.agents.reduce((sum, a) => sum + a.tasks, 0) ?? 0;
  const wrong = past?.agents.filter((a) => a.failed + a.interrupted > 0) ?? [];
  const wrongs = wrong.reduce((sum, a) => sum + a.failed + a.interrupted, 0);
  const cost = past?.usage.total;
  const checking = say("Sprawdzam…", "Checking…");
  const unknown = say("Nie wiadomo", "Not known");

  return (
    <main className="stack report" aria-busy={waits}>
      <header><h1>Monitoring</h1><div className="seg" role="group" aria-label={say("Okres", "Period")}>
        {[[1, say("Dziś", "Today")], [7, say("7 dni", "7 days")], [30, say("30 dni", "30 days")]].map(([value, name]) => <button key={value} type="button" aria-pressed={days === value} onClick={() => setDays(value as number)}>{name}</button>)}
      </div></header>
      {[load.error, team.error, history.error].filter((error, i, all) => error && all.indexOf(error) === i).map((error) => <p key={error} className="problem">{error}</p>)}

      <div className="answers">
        <div role="group" aria-labelledby="works">
          <h2 id="works">{say("Czy teraz wszystko działa?", "Does everything work now?")}</h2>
          {warnings.length > 0 ? <div role="alert"><p className="answer bad">{say("Nie wszystko działa", "Not everything works")}</p>{warnings.map((text) => <p key={text}>{text}</p>)}</div>
            : <p className="answer">{loadIsFresh && teamIsFresh ? say("Wszystko działa", "Everything works") : isFirst ? checking : unknown}</p>}
          {loadIsFresh ? <p className="quiet">{say(`Kolejka i worker: sprawdzone o ${clock(load.at)}.`, `Queue and worker: checked at ${clock(load.at)}.`)}</p>
            : !isFirst && <p>{now ? say(`Kolejka i worker: ostatnia odpowiedź o ${clock(load.at)}, teraz nie wiadomo.`, `Queue and worker: the last answer came at ${clock(load.at)}, the state now is not known.`) : say("Kolejka i worker: brak odpowiedzi.", "Queue and worker: no answer.")}</p>}
          {teamIsFresh && agents ? <p className="quiet">{say(`Odpowiada ${running} z ${agents.length} agentów, sprawdzone o ${clock(team.at)}.`, `${running} of ${agents.length} agents answer, checked at ${clock(team.at)}.`)}</p>
            : !isFirst && <p>{agents ? say(`Agenci: ostatnia odpowiedź o ${clock(team.at)}, teraz nie wiadomo.`, `Agents: the last answer came at ${clock(team.at)}, the state now is not known.`) : say("Agenci: brak odpowiedzi.", "Agents: no answer.")}</p>}
        </div>
        <div role="group" aria-labelledby="cost" className={waits ? "waits" : undefined}>
          <h2 id="cost">{say("Ile to kosztowało?", "What did it cost?")}</h2>
          <p className="answer">{cost ? (cost.calls ? apiCost(cost, say) : dollars(0)) : history.error ? unknown : checking}</p>
          {!!cost?.unpriced && <p>{say(`Kwota jest niepełna. Wywołania bez znanej ceny: ${number(cost.unpriced)}.`, `The sum is not complete. Calls without a known price: ${number(cost.unpriced)}.`)}</p>}
          {!!cost?.cutOff && <p>{say(`Przerwane wywołania, których kosztu nikt nie podał: ${number(cost.cutOff)}.`, `Calls that were cut off, whose cost nobody told: ${number(cost.cutOff)}.`)}</p>}
          {!!cost?.subscriptionUsd && <p className="quiet">{say(`Na abonamencie: praca warta ${dollars(cost.subscriptionUsd)}, której nikt nie płaci osobno.`, `On the subscription: work worth ${dollars(cost.subscriptionUsd)}, which nobody pays for separately.`)}</p>}
        </div>
        <div role="group" aria-labelledby="wrong" className={waits ? "waits" : undefined}>
          <h2 id="wrong">{say("Co się nie udało?", "What went wrong?")}</h2>
          <p className={`answer ${wrongs ? "bad" : ""}`}>{past ? (wrongs ? say(`${number(wrongs)} z ${number(ended)} zadań`, `${number(wrongs)} of ${number(ended)} tasks`) : ended ? say("Nic", "Nothing") : say("Nie ma zakończonych zadań", "No task has ended")) : history.error ? unknown : checking}</p>
          {wrong.map((a) => <p key={a.agentId}>{names[a.agentId]}: {number(a.failed + a.interrupted)}</p>)}
          {wrongs > 0 && <Link href="/runs">{say("Zobacz przebiegi", "See the runs")}</Link>}
        </div>
      </div>

      <section aria-label={say("Teraz", "Now")} className={now && !loadIsFresh ? "waits" : undefined}>
        <h2>{now && !loadIsFresh ? say(`Stan o ${clock(load.at)}`, `The state at ${clock(load.at)}`) : say("Teraz", "Now")}</h2>
        {now && places && (
          <dl className="states">
            {([[say("Kolejka zadań", "Queue of tasks"), now.redis], ["Worker", now.redis ? now.worker : null]] as const).map(([name, up]) => <div key={name}><dt>{name}</dt><dd className={up ? undefined : "bad"}>{up ? say("działa", "running") : up === null ? say("nie wiadomo", "not known") : say("nie działa", "not running")}</dd></div>)}
            {places.map(([name, { taken, of }]) => <div key={name}><dt>{name}</dt><dd>{now.redis ? say(`${taken} z ${of} zajęte`, `${taken} of ${of} in use`) : "–"}</dd></div>)}
          </dl>
        )}
        {!now && <p className="quiet">{load.error ? say("Nie wiadomo, co się teraz dzieje.", "What is going on now is not known.") : checking}</p>}
        {now?.tasks.length === 0 && <p className="quiet">{say("Nic się teraz nie dzieje.", "Nothing is going on now.")}</p>}
        {!!now?.tasks.length && <Records label={say("Zadania teraz", "Tasks now")} rows={now.tasks} keyOf={(t) => `${t.agentId} ${t.status}`} columns={[
          { name: "Agent", cell: (t) => names[t.agentId] },
          { name: say("Stan", "State"), cell: (t) => <span className={`flag ${TONE[t.status]}`}>{t.status === "waiting" ? say("czeka na decyzję", "waits for a decision") : STATUS[t.status]}</span> },
          { name: say("Zadania", "Tasks"), number: true, cell: (t) => number(t.count) },
          { name: say("Najstarsze od", "Oldest since"), number: true, minor: true, cell: (t) => when(t.oldest) },
        ]} />}
      </section>

      {past && <UsageReport report={past.usage} me={past.me} evals={evals} onEvals={setEvals} waits={waits} />}
      {past?.days.length === 0 && <p className="quiet">{say("W tym okresie nie było zadań.", "There were no tasks in this period.")}</p>}
      {!!past?.days.length && (
        <section aria-label={say("Zdrowie", "Health")} className={waits ? "waits" : undefined}>
          <h2>{say("Zdrowie", "Health")}</h2>
          <Records label={say("Zdrowie agentów", "Health of the agents")} rows={past.agents} keyOf={(a) => a.agentId} columns={[
            { name: "Agent", cell: (a) => names[a.agentId] },
            { name: say("Zakończone", "Ended"), number: true, cell: (a) => number(a.tasks) },
            { name: say("Błędy", "Errors"), number: true, cell: (a) => <span className={a.failed ? "bad" : undefined}>{number(a.failed)} ({share(a.failed, a.tasks)})</span> },
            { name: say("Przerwane", "Interrupted"), number: true, minor: true, cell: (a) => number(a.interrupted) },
            { name: say("Zatrzymane", "Stopped"), number: true, minor: true, cell: (a) => number(a.stopped) },
            { name: say("Czas pracy: typowy", "Time of work: typical"), number: true, cell: (a) => time(a.typicalMs) },
            { name: say("Najdłuższy", "Longest"), number: true, minor: true, cell: (a) => time(a.worstMs) },
            { name: say("W kolejce: typowo", "In the queue: typical"), number: true, minor: true, cell: (a) => time(a.typicalWaitMs) },
            { name: say("W kolejce: najdłużej", "In the queue: longest"), number: true, minor: true, cell: (a) => time(a.worstWaitMs) },
          ]} />
          <p className="hint">{say("Czas pracy obejmuje wybór agenta, bez kolejki. Zatrzymane i przerwane zadania nie liczą się do czasów. Czas w kolejce jest znany od wprowadzenia tej strony i obejmuje też czekanie na poprzednią sprawę u tego samego agenta.", "The time of work includes the choice of the agent, without the queue. Stopped and interrupted tasks do not count in the times. The time in the queue is known since this page exists, and includes waiting for the previous matter of the same agent.")}</p>
          {chosen > 0 && <><h3>{say("Kto wybrał agenta", "Who chose the agent")}</h3><p>{past.choices.map((c) => `${BY[c.by]}: ${number(c.count)} (${share(c.count, chosen)})`).join(" · ")}</p>
            {past.choices.some((c) => c.by === "rules-fallback") && <p className="hint">{say("„Słowa kluczowe” znaczą, że model wybierający agenta nie odpowiedział.", "“Keywords” mean that the model that chooses the agent did not answer.")}</p>}</>}
          <h3>{say("Zadania według dni", "Tasks by day")}</h3>
          <Records label={say("Zadania według dni", "Tasks by day")} rows={past.days} keyOf={(d) => d.day} columns={[
            { name: say("Dzień", "Day"), cell: (d) => d.day },
            { name: say("Zadania", "Tasks"), number: true, cell: (d) => number(d.tasks) },
            { name: say("Błędy i przerwane", "Errors and interrupted"), number: true, cell: (d) => <span className={d.failed ? "bad" : undefined}>{number(d.failed)}</span> },
          ]} />
        </section>
      )}
    </main>
  );
}
