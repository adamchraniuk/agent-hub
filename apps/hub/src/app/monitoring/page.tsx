"use client";

import { localeOf, spoken } from "language";
import { useSay } from "language/react";
import { useState } from "react";
import { seconds, useApi, when } from "@/components/api";
import { runWords, TONE } from "@/components/runWords";
import { useRefresh } from "@/components/useRefresh";
import { agentNames, type AgentStatus, type HubHistory, type HubLoad, type ModelUsage } from "@/lib/contract";

const LOAD_MS = 5000;
/** Each question about the agents goes to every one of them. */
const AGENTS_MS = 30_000;
const HISTORY_MS = 60_000;

const time = (ms: number | null) => (ms === null ? "–" : seconds(ms));
const number = (value: number) => value.toLocaleString(localeOf(spoken()));
const share = (part: number, all: number) => (all ? (part / all).toLocaleString(localeOf(spoken()), { style: "percent", maximumFractionDigits: 1 }) : "–");

function sumBy<T extends ModelUsage>(rows: T[], key: (row: T) => string): [string, number, number][] {
  const sums = new Map<string, [number, number]>();
  for (const row of rows) {
    const [input, output] = sums.get(key(row)) ?? [0, 0];
    sums.set(key(row), [input + row.input, output + row.output]);
  }
  return [...sums].map(([name, [input, output]]) => [name, input, output]);
}

export default function MonitoringPage() {
  const say = useSay();
  const names = agentNames(say);
  const { BY, STATUS } = runWords(say);
  const [days, setDays] = useState(7);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const load = useApi<HubLoad>("/api/monitoring");
  const team = useApi<{ agents: (AgentStatus & { id: string; name: string })[] }>("/api/agents");
  const history = useApi<HubHistory>(`/api/monitoring/history?days=${days}&zone=${encodeURIComponent(zone)}`);
  useRefresh(load.reload, LOAD_MS);
  useRefresh(team.reload, AGENTS_MS);
  useRefresh(history.reload, HISTORY_MS);

  const now = load.data;
  const past = history.data;
  const places = now && ([[say("Miejsca dla agentów", "Places for the agents"), now.places.agents], [say("Miejsca dla huba", "Places for the hub"), now.places.hub]] as const);
  const chosen = past?.choices.reduce((sum, c) => sum + c.count, 0) ?? 0;
  const warnings = [
    ...(now && !now.redis ? [say("Kolejka zadań (Redis) nie działa.", "The queue of tasks (Redis) is not running.")] : []),
    ...(now?.redis && !now.worker ? [say("Program wykonujący zadania nie działa. Zadania czekają.", "The program that does the tasks is not running. The tasks wait.")] : []),
    ...(team.data?.agents.flatMap((a) => (a.up ? (a.modelReady ? [] : [`${a.name}: ${say("bez modelu", "no model")}.`]) : [`${a.name}: ${say("nie działa", "not running")}.`])) ?? []),
  ];
  const tokens = (title: string, rows: [string, number, number][]) => (
    <div className="scroll"><table>
      <thead><tr><th>{title}</th><th className="number">{say("Wejście", "Input")}</th><th className="number">{say("Wyjście", "Output")}</th></tr></thead>
      <tbody>{rows.map(([name, input, output]) => <tr key={name}><td>{name}</td><td className="number">{number(input)}</td><td className="number">{number(output)}</td></tr>)}</tbody>
    </table></div>
  );

  return (
    <main className="stack">
      <header className="split"><h1>Monitoring</h1></header>
      {[load.error, team.error, history.error].filter((error, i, all) => error && all.indexOf(error) === i).map((error) => <p key={error} className="problem">{error}</p>)}
      {warnings.length > 0 && <div role="alert" className="problem">{warnings.map((text) => <p key={text}>{text}</p>)}</div>}

      <section className="panel" aria-label={say("Teraz", "Now")}>
        <h2>{say("Teraz", "Now")}</h2>
        {now && places && (
          <dl className="facts">
            <dt>{say("Kolejka zadań", "Queue of tasks")}</dt><dd><span className={`flag ${now.redis ? "good" : "bad"}`}>{now.redis ? say("działa", "running") : say("nie działa", "not running")}</span></dd>
            <dt>Worker</dt><dd><span className={`flag ${now.worker ? "good" : "bad"}`}>{now.worker ? say("działa", "running") : say("nie działa", "not running")}</span></dd>
            {places.map(([name, { taken, of }]) => <div key={name} className="pair"><dt>{name}</dt><dd>{now.redis ? say(`${taken} z ${of} zajęte`, `${taken} of ${of} in use`) : "–"}</dd></div>)}
          </dl>
        )}
        {now?.tasks.length === 0 && <p className="quiet">{say("Nic się teraz nie dzieje.", "Nothing is going on now.")}</p>}
        {!!now?.tasks.length && (
          <div className="scroll"><table>
            <thead><tr><th>Agent</th><th>{say("Stan", "State")}</th><th className="number">{say("Zadania", "Tasks")}</th><th>{say("Najstarsze od", "Oldest since")}</th></tr></thead>
            <tbody>{now.tasks.map((t) => <tr key={`${t.agentId} ${t.status}`}><td>{names[t.agentId]}</td><td><span className={`flag ${TONE[t.status]}`}>{t.status === "waiting" ? say("czeka na decyzję", "waits for a decision") : STATUS[t.status]}</span></td><td className="number">{number(t.count)}</td><td>{when(t.oldest)}</td></tr>)}</tbody>
          </table></div>
        )}
      </section>

      <header className="split"><h2>{say("Historia", "History")}</h2><div className="seg" role="group" aria-label={say("Okres", "Period")}>
        {[[1, say("Dziś", "Today")], [7, say("7 dni", "7 days")], [30, say("30 dni", "30 days")]].map(([value, name]) => <button key={value} type="button" aria-pressed={days === value} onClick={() => setDays(value as number)}>{name}</button>)}
      </div></header>
      {past?.days.length === 0 && <p className="quiet">{say("W tym okresie nie było zadań.", "There were no tasks in this period.")}</p>}
      {!!past?.days.length && <>
        <section className="panel" aria-label={say("Zdrowie", "Health")}>
          <h2>{say("Zdrowie", "Health")}</h2>
          <div className="scroll"><table>
            <thead><tr><th>Agent</th><th className="number">{say("Zakończone", "Ended")}</th><th className="number">{say("Błędy", "Errors")}</th><th className="number">{say("Zatrzymane", "Stopped")}</th><th className="number">{say("Przerwane", "Interrupted")}</th><th className="number">{say("Czas pracy: typowy", "Time of work: typical")}</th><th className="number">{say("najdłuższy", "longest")}</th><th className="number">{say("W kolejce: typowo", "In the queue: typical")}</th><th className="number">{say("najdłużej", "longest")}</th></tr></thead>
            <tbody>{past.agents.map((a) => <tr key={a.agentId}><td>{names[a.agentId]}</td><td className="number">{number(a.tasks)}</td><td className="number">{number(a.failed)} ({share(a.failed, a.tasks)})</td><td className="number">{number(a.stopped)}</td><td className="number">{number(a.interrupted)}</td><td className="number">{time(a.typicalMs)}</td><td className="number">{time(a.worstMs)}</td><td className="number">{time(a.typicalWaitMs)}</td><td className="number">{time(a.worstWaitMs)}</td></tr>)}</tbody>
          </table></div>
          <p className="hint">{say("Czas pracy obejmuje wybór agenta, bez kolejki. Zatrzymane i przerwane zadania nie liczą się do czasów. Czas w kolejce jest znany od wprowadzenia tej strony i obejmuje też czekanie na poprzednią sprawę u tego samego agenta.", "The time of work includes the choice of the agent, without the queue. Stopped and interrupted tasks do not count in the times. The time in the queue is known since this page exists, and includes waiting for the previous matter of the same agent.")}</p>
          {chosen > 0 && <><h3>{say("Kto wybrał agenta", "Who chose the agent")}</h3><p>{past.choices.map((c) => `${BY[c.by]}: ${number(c.count)} (${share(c.count, chosen)})`).join(" · ")}</p>
            {past.choices.some((c) => c.by === "rules-fallback") && <p className="note">{say("„Słowa kluczowe” znaczą, że model wybierający agenta nie odpowiedział.", "“Keywords” mean that the model that chooses the agent did not answer.")}</p>}</>}
          <h3>{say("Zadania według dni", "Tasks by day")}</h3>
          <div className="scroll"><table>
            <thead><tr><th>{say("Dzień", "Day")}</th><th className="number">{say("Zadania", "Tasks")}</th><th className="number">{say("Błędy i przerwane", "Errors and interrupted")}</th></tr></thead>
            <tbody>{past.days.map((d) => <tr key={d.day}><td>{d.day}</td><td className="number">{number(d.tasks)}</td><td className="number">{number(d.failed)}</td></tr>)}</tbody>
          </table></div>
        </section>
        <section className="panel" aria-label={say("Tokeny", "Tokens")}>
          <h2>{say("Tokeny", "Tokens")}</h2>
          <p className="note">{say("Liczby są niepełne. Na razie zużycie zgłaszają tylko hub, agent działek i agent faktur, a usunięcie rozmowy usuwa też jej liczby. Wejście zawiera tokeny z pamięci podręcznej modelu, więc nie nadaje się do liczenia kosztu.", "The numbers are not complete. For now only the hub, the plot agent and the invoices agent report what they use, and deleting a conversation deletes its numbers too. The input includes tokens from the model's cache, so it cannot be used to count the cost.")}</p>
          {past.usage.length === 0 ? <p className="quiet">{say("Nikt nie zgłosił zużycia w tym okresie.", "Nobody reported any use in this period.")}</p> : <>
            {tokens("Model", sumBy(past.usage, (u) => u.model))}
            {tokens(say("Agent, z wyborem agenta przez hub", "Agent, with the hub's choice of the agent"), sumBy(past.usage, (u) => names[u.agentId]))}
            {tokens(say("Dzień", "Day"), sumBy(past.usage, (u) => u.day))}
          </>}
        </section>
      </>}
    </main>
  );
}
