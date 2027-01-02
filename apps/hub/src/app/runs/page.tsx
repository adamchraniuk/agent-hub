"use client";

import "../admin.css";
import { useSay } from "language/react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { startTransition, useOptimistic } from "react";
import { seconds, useApi, when } from "@/components/api";
import { DAYS, type Days, Period, zoneHere } from "@/components/Period";
import { Records } from "@/components/Records";
import { runWords, TONE } from "@/components/runWords";
import { AGENT_IDS, agentNames, type RunRecord } from "@/lib/contract";

/** The same as the limit of the store. */
const MOST = 200;

export default function RunsPage() {
  const say = useSay();
  const names = agentNames(say);
  const { MARK, STATUS } = runWords(say);
  const router = useRouter();
  const path = usePathname();
  const [chosen, setChosen] = useOptimistic(useSearchParams().toString());
  const query = new URLSearchParams(chosen);
  const agent = query.get("agent") ?? "";
  const isWrong = query.has("wrong");
  const days: Days | null = DAYS.find((one) => String(one) === query.get("days")) ?? null;
  const choose = (name: "agent" | "wrong" | "days", value: string) => {
    const next = new URLSearchParams(query);
    if (value) next.set(name, value);
    else next.delete(name);
    startTransition(() => {
      setChosen(next.toString());
      router.replace(next.size ? `${path}?${next}` : path, { scroll: false });
    });
  };
  const asked = new URLSearchParams({ ...(agent && { agent }), ...(isWrong && { wrong: "1" }), ...(days && { days: String(days), zone: zoneHere() }) });
  const { data, error, reload } = useApi<RunRecord[]>(`/api/runs${asked.size ? `?${asked}` : ""}`);
  const wrongs = data?.filter(({ status }) => status === "error" || status === "interrupted").length ?? 0;
  return (
    <main className="stack report">
      <header><h1>{say("Przebiegi", "Runs")}</h1><Period value={days} all onChange={(next) => choose("days", next ? String(next) : "")} /></header>
      <div className="filters">
        <label className="switch"><input type="checkbox" checked={isWrong} onChange={(e) => choose("wrong", e.target.checked ? "1" : "")} />{say("Tylko błędy", "Only errors")}</label>
        <label>Agent <select value={agent} onChange={(e) => choose("agent", e.target.value)}><option value="">{say("wszyscy", "all")}</option>{[...AGENT_IDS, "hub" as const].map((a) => <option key={a} value={a}>{names[a]}</option>)}</select></label>
        <button type="button" onClick={reload}>{say("Odśwież", "Refresh")}</button>
      </div>
      {error && <p className="problem">{error}</p>}
      {!data && !error && <p className="quiet">{say("Wczytuję przebiegi…", "Loading the runs…")}</p>}
      {data?.length === 0 && <p>{asked.size ? say("Nie ma takich przebiegów.", "There are no such runs.") : say("Nie ma jeszcze przebiegów.", "There are no runs yet.")}</p>}
      {!!data?.length && (
        <section aria-label={say("Lista przebiegów", "List of runs")}>
          <p role="status">{data.length < MOST ? say(`Przebiegi: ${data.length}, w tym błędy i przerwane: ${wrongs}.`, `Runs: ${data.length}, errors and interrupted among them: ${wrongs}.`) : say(`Widać ${MOST} najnowszych przebiegów, w tym błędy i przerwane: ${wrongs}. Starszych tu nie ma.`, `These are the ${MOST} newest runs, errors and interrupted among them: ${wrongs}. Older ones are not here.`)}</p>
          <Records label={say("Przebiegi", "Runs")} rows={data} keyOf={(r) => r.id} main={1} columns={[
            { name: say("Stan", "State"), cell: (r) => <span className={`state ${TONE[r.status]}`}>{STATUS[r.status]}</span> },
            { name: say("Zlecenie", "Task"), cell: (r) => <><Link href={`/runs/${r.id}`}>{r.request || say("Bez treści", "No content")}</Link>{r.ref && <small>{r.ref}</small>}</> },
            { name: "Agent", narrow: "brief", cell: (r) => names[r.agentId] },
            { name: say("Kiedy", "When"), narrow: "brief", cell: (r) => when(r.startedAt) },
            { name: say("Czas", "Time"), number: true, narrow: "brief", cell: (r) => seconds(r.ms) },
            { name: say("Ocena", "Mark"), narrow: "brief", cell: (r) => r.mark && <span className={`state ${r.mark}`}>{MARK[r.mark]} {say("odpowiedź", "answer")}</span> },
          ]} />
        </section>
      )}
    </main>
  );
}
