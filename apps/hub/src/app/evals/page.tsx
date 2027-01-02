"use client";

import "../admin.css";
import { useSay } from "language/react";
import { useApi } from "@/components/api";
import { Records } from "@/components/Records";
import { ToFix } from "@/components/ToFix";
import { agentNames, type EvalView } from "@/lib/contract";

type Row = NonNullable<EvalView["rows"]>[number];
/** A longer set shows first only what did not pass. */
const SHORT = 5;

function Rows({ label, rows }: { label: string; rows: Row[] }) {
  const say = useSay();
  return <Records label={label} rows={rows} keyOf={(_, i) => String(i)} columns={[
    { name: say("Co", "What"), cell: (r) => r.subject },
    { name: say("Wynik", "Result"), number: true, cell: (r) => (r.total ? <span className={r.passed < r.total ? "bad" : undefined}>{say(`${r.passed} z ${r.total}`, `${r.passed} of ${r.total}`)} ({Math.round((r.passed / r.total) * 100)}%)</span> : say("bez wyniku", "no result")) },
    { name: say("Szczegóły", "Details"), narrow: "brief", cell: (r) => <small>{r.note}</small> },
  ]} />;
}

function View({ view: { title, meta, missing, rows = [], runs, markdown } }: { view: EvalView }) {
  const say = useSay();
  const isLong = !runs && rows.length > SHORT;
  const wrong = rows.filter((r) => r.passed < r.total);
  const passed = rows.filter((r) => r.total > 0 && r.passed === r.total);
  const without = rows.length - wrong.length - passed.length;
  return (
    <div role="group" aria-label={title} className="view">
      <h3>{title}</h3>
      {meta && <p className="quiet">{meta}</p>}
      {missing && <p className="quiet">{missing}</p>}
      {isLong && <p>{say(`Bez błędu: ${passed.length} z ${rows.length - without} przypadków z wynikiem.`, `Without an error: ${passed.length} of ${rows.length - without} cases with a result.`)}{without > 0 && say(` Bez wyniku: ${without}.`, ` Without a result: ${without}.`)}</p>}
      {isLong && wrong.length > 0 && <Rows label={say("Przypadki z błędem", "Cases with an error")} rows={wrong} />}
      {isLong ? <details><summary>{say("Pokaż wszystkie przypadki", "Show all cases")}</summary><Rows label={title} rows={rows} /></details> : rows.length > 0 && <Rows label={title} rows={rows} />}
      {markdown && <details><summary>{say("Pokaż raport", "Show the report")}</summary><pre>{markdown}</pre></details>}
    </div>
  );
}

export default function EvalsPage() {
  const say = useSay();
  const names = agentNames(say);
  const { data, error } = useApi<EvalView[]>("/api/evals");
  const sources = [...new Set(data?.map(({ source }) => source))];
  return (
    <main className="stack report">
      <header><h1>{say("Oceny", "Evaluations")}</h1></header>
      <ToFix />
      <p className="quiet">{say("Wyniki pochodzą z projektów agentów. Hub ich nie uruchamia, bo każde uruchomienie zużywa limit modelu.", "The results come from the projects of the agents. The hub does not run them, because each run uses up the limit of the model.")}</p>
      {error && <p className="problem">{error}</p>}
      {!data && !error && <p className="quiet">{say("Zbieram wyniki…", "Collecting the results…")}</p>}
      {sources.map((source) => {
        const name = names[source as keyof typeof names] ?? source;
        return <section key={source} aria-label={name}><h2>{name}</h2>{data!.filter((v) => v.source === source).map((v) => <View key={v.title} view={v} />)}</section>;
      })}
    </main>
  );
}
