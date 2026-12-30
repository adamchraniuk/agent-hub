"use client";

import { useSay } from "language/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, use, useState } from "react";
import { api, dated, messageOf, useApi } from "@/components/api";
import { ArtifactCard } from "@/components/ArtifactCard";
import { agentNames, type ArtifactVersion, type ArtifactView } from "@/lib/contract";

export default function ArtifactPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const say = useSay();
  const router = useRouter();
  const { id } = use(params);
  const asked = Number(use(searchParams).v);
  const url = `/api/artifacts/${encodeURIComponent(id)}`;
  const { data: artifact, error, reload } = useApi<ArtifactView>(url);
  const [picked, setPicked] = useState<number | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const shown = artifact?.versions.find((v) => v.version === (picked ?? asked)) ?? artifact?.versions[0];
  const version = useApi<ArtifactVersion>(shown ? `${url}/versions/${shown.version}` : null);

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem("");
    await work().catch((e) => setProblem(messageOf(e)));
    setBusy(false);
  };
  const rename = (event: FormEvent) => {
    event.preventDefault();
    void act(async () => { await api(url, { method: "PATCH", body: { name } }); setName(null); reload(); });
  };
  const remove = () => {
    if (confirm(say("Usunąć ten artefakt ze wszystkimi wersjami? Rozmowy zostaną.", "Delete this artifact with all its versions? The conversations stay."))) void act(async () => { await api(url, { method: "DELETE" }); router.push("/artifacts"); });
  };
  const goOn = () => act(async () => {
    const { conversationId } = await api<{ conversationId: string }>(`${url}/continue`, { method: "POST", body: { version: shown!.version } });
    router.push(`/?c=${encodeURIComponent(conversationId)}`);
  });

  return (
    <main className="stack">
      <p><Link href="/artifacts">{say("← Artefakty", "← Artifacts")}</Link></p>
      {(problem || error) && <p className="problem" role="alert">{problem || error}</p>}
      {!artifact && !error && <p className="quiet">{say("Wczytuję artefakt…", "Loading the artifact…")}</p>}
      {artifact && shown && (
        <>
          {name === null ? (
            <header className="split"><h1 className="heading">{artifact.name}</h1><div className="tools"><button type="button" onClick={() => setName(artifact.name)}>{say("Zmień nazwę", "Rename")}</button><button type="button" disabled={busy} onClick={remove}>{say("Usuń", "Delete")}</button></div></header>
          ) : (
            <form className="tools find" onSubmit={rename}><input autoFocus aria-label={say("Nazwa", "Name")} maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /><button type="submit" className="primary" disabled={busy || !name.trim()}>{say("Zapisz", "Save")}</button><button type="button" onClick={() => setName(null)}>{say("Anuluj", "Cancel")}</button></form>
          )}
          <div className="skill artifact">
            <section className="stack-inner" aria-label={say(`Wersja ${shown.version}`, `Version ${shown.version}`)}>
              <div className="split"><p className="quiet">{agentNames(say)[artifact.agentId]} · v{shown.version} · {dated(shown.createdAt)}</p><button type="button" className="primary" disabled={busy || !shown.conversation} onClick={() => void goOn()}>{say(`Kontynuuj od v${shown.version}`, `Continue from v${shown.version}`)}</button></div>
              {version.error && <p className="problem">{version.error}</p>}
              {version.data ? <ArtifactCard kind={artifact.kind} content={version.data.content} /> : !version.error && <p className="quiet">{say("Wczytuję wersję…", "Loading the version…")}</p>}
            </section>
            <section className="panel" aria-label={say("Historia wersji", "History of versions")}><h2>{say("Historia wersji", "History of versions")}</h2>
              <ol className="timeline versions">{artifact.versions.map((v) => (
                <li key={v.version} className={v.version === shown.version ? "" : "past"}>
                  <div><strong>v{v.version}{v.version === artifact.version && say(" · obecna", " · current")}</strong><small>{dated(v.createdAt)}</small></div>
                  <p className="quiet">{v.conversation ? <>{say("Rozmowa:", "Conversation:")} <Link href={`/?c=${encodeURIComponent(v.conversation.id)}`}>{v.conversation.title}</Link></> : say("Rozmowa jest usunięta.", "The conversation was deleted.")}</p>
                  {v.version !== shown.version && <button type="button" aria-label={say(`Pokaż v${v.version}`, `Show v${v.version}`)} onClick={() => setPicked(v.version)}>{say("Pokaż", "Show")}</button>}
                </li>
              ))}</ol></section>
          </div>
        </>
      )}
    </main>
  );
}
