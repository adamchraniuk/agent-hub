"use client";

import { useSay } from "language/react";
import Link from "next/link";
import { useState } from "react";
import { dated, useApi } from "@/components/api";
import { useRefresh } from "@/components/useRefresh";
import { AGENT_IDS, agentNames, type ArtifactRow, kindNames, linkTo } from "@/lib/contract";

const REFRESH_MS = 3000;

/** Amounts in names hold spaces that do not break, and nobody types those. */
const plain = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

export default function ArtifactsPage() {
  const say = useSay();
  const names = agentNames(say);
  const kinds = kindNames(say);
  const { data, error, reload } = useApi<ArtifactRow[]>("/api/artifacts");
  const talks = useApi<{ id: string; title: string; active: boolean }[]>("/api/conversations");
  useRefresh(reload, REFRESH_MS);
  useRefresh(talks.reload, REFRESH_MS);
  const working = talks.data?.filter((t) => t.active) ?? [];
  const [words, setWords] = useState("");
  const [agent, setAgent] = useState("");
  const found = data?.filter((a) => (!agent || a.agentId === agent) && plain(a.name).includes(plain(words)));
  return (
    <main className="stack">
      <h1>{say("Artefakty", "Artifacts")}</h1>
      <p className="quiet">{say("Wyniki pracy agentów, do których możesz wrócić. Każda zmiana to nowa wersja, a stare zostają. Działka otwiera się zawsze z obecnym projektem. Artefakty widzisz tylko Ty.", "Results of the agents that you can come back to. Each change is a new version, and the old ones stay. A plot always opens with its current project. Only you see your artifacts.")}</p>
      {error && <p className="problem">{error}</p>}
      <p role="status" className="quiet">
        {!!working.length && <>{say("Agent jeszcze pracuje. Jeśli powstanie artefakt, pojawi się tutaj po zakończeniu odpowiedzi:", "An agent is still working. If it makes an artifact, it will appear here when the answer is finished:")} {working.map((t, i) => <span key={t.id}>{i > 0 && ", "}<Link href={`/?c=${encodeURIComponent(t.id)}`}>{t.title}</Link></span>)}</>}
      </p>
      {!data && !error && <p className="quiet">{say("Wczytuję artefakty…", "Loading the artifacts…")}</p>}
      {data?.length === 0 && <p className="quiet">{say("Nie masz jeszcze artefaktów. Poproś w czacie o złożenie komputera, projekt działki, tłumaczenie, korektę, raport miesiąca albo wiadomość do firmy, a wynik pojawi się tutaj.", "You have no artifacts yet. Ask in the chat for a computer, a design of a plot, a translation, a correction, a month report or a message to a company, and the result will appear here.")}</p>}
      {!!data?.length && (
        <>
          <div className="tools find">
            <input type="search" aria-label={say("Szukaj po nazwie", "Search by name")} placeholder={say("Szukaj po nazwie…", "Search by name…")} value={words} onChange={(e) => setWords(e.target.value)} />
          </div>
          <div className="chips" role="group" aria-label="Agent">{["" as const, ...AGENT_IDS.filter((id) => data.some((a) => a.agentId === id))].map((id) => <button type="button" key={id} aria-pressed={agent === id} onClick={() => setAgent(id)}>{id ? names[id] : say("Wszystkie", "All")}</button>)}</div>
          {!found!.length && <p className="quiet">{say("Nic nie pasuje do wyszukiwania.", "Nothing matches the search.")}</p>}
          {!!found!.length && <ul className="artifacts" aria-label={say("Lista artefaktów", "List of artifacts")}>{found!.map((a) => (
            <li key={a.id}><span><Link href={`/artifacts/${a.id}`}>{a.name}</Link><small>{names[a.agentId]}</small></span><span className="kind">{kinds[a.kind]}</span><span className="flag">{linkTo[a.kind] ? say(`zmiany: ${a.version}`, `changes: ${a.version}`) : `v${a.version}`}</span><span className="when">{dated(a.updatedAt)}</span></li>
          ))}</ul>}
        </>
      )}
    </main>
  );
}
