"use client";

import { useSay } from "language/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import { agentNames, type ArtifactVersion, type ArtifactView, type HubData, linkTo } from "@/lib/contract";
import { api, dated, messageOf, useApi } from "./api";
import { ArtifactCard } from "./ArtifactCard";
import { ArtifactWindow } from "./ArtifactWindow";
import { mayDropFrame, mayLeave } from "./leaving";
import { PlotFrame } from "./PlotFrame";
import { useThings } from "./Things";
import { useWindow } from "./useWindow";
import { useUnsaved } from "ui/react";

interface Props {
  id: string;
  /** The version in the address. */
  asked: number;
  parcelAgent: string;
}

export function ArtifactPage({ id, asked, parcelAgent }: Props) {
  const say = useSay();
  const router = useRouter();
  const known = useThings().artifacts;
  const url = `/api/artifacts/${encodeURIComponent(id)}`;
  const { data: artifact, error, reload } = useApi<ArtifactView>(url);
  const [picked, setPicked] = useState<number | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  /** The agent has only the current state, so there are no older ones to open. */
  const current = !!artifact && !!linkTo[artifact.kind];
  const shown = (!current && artifact?.versions.find((v) => v.version === (picked ?? asked))) || artifact?.versions[0];
  const version = useApi<ArtifactVersion>(shown ? `${url}/versions/${shown.version}` : null);

  const goOnButton = useRef<HTMLButtonElement>(null);
  const [plot, setPlot] = useState("");
  const [variant, setVariant] = useState(0);
  const { open, close, move, place, narrow } = useWindow(!!plot, goOnButton);
  useUnsaved(name !== null && name.trim() !== artifact?.name, true);

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem("");
    await work().catch((e) => setProblem(messageOf(e)));
    setBusy(false);
  };
  const rename = (event: FormEvent) => {
    event.preventDefault();
    void act(async () => { await api(url, { method: "PATCH", body: { name } }); setName(null); reload(); known.reload(); });
  };
  const remove = () => {
    if (mayLeave(say) && confirm(say("Usunąć ten artefakt ze wszystkimi wersjami? Rozmowy zostaną.", "Delete this artifact with all its versions? The conversations stay."))) void act(async () => { await api(url, { method: "DELETE" }); known.reload(); router.push("/artifacts"); });
  };
  /** `button` is what a button of the card adds to its words. It saves the choice of the person, so nothing is lost. */
  const goOn = async (text = "", button?: Record<string, unknown>) => {
    if (!button && !(text ? mayDropFrame(say) : mayLeave(say))) return false;
    let gone = false;
    await act(async () => {
      const { conversationId } = await api<{ conversationId: string }>(`${url}/continue`, { method: "POST", body: { version: shown!.version } });
      if (text) await api("/api/chat", { method: "POST", body: { id: conversationId, text: text.trim(), act: button && { agentId: artifact!.agentId, data: button }, context: { agentId: artifact!.agentId, parcelVariant: variant, parcelOpen: true } } });
      router.push(`/?c=${encodeURIComponent(conversationId)}`);
      gone = true;
    });
    return gone;
  };

  const history = current ? say("Historia zmian", "History of changes") : say("Historia wersji", "History of versions");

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
            <form className="tools find" onSubmit={rename}><input autoFocus aria-label={say("Nazwa", "Name")} maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /><button type="submit" className="main" disabled={busy || !name.trim()}>{say("Zapisz", "Save")}</button><button type="button" onClick={() => setName(null)}>{say("Anuluj", "Cancel")}</button></form>
          )}
          <div className={`skill artifact ${current ? "current" : ""}`}>
            <section className="stack-inner" aria-label={current ? say("Obecny projekt", "Current project") : say(`Wersja ${shown.version}`, `Version ${shown.version}`)}>
              <div className="split"><p className="quiet">{agentNames(say)[artifact.agentId]} · {current ? say("obecny projekt", "the current project") : <>v{shown.version} · {dated(shown.createdAt)}</>}</p><button type="button" ref={goOnButton} className={current ? "" : "main"} disabled={busy} onClick={() => void goOn()}>{current ? say("Kontynuuj w czacie", "Continue in the chat") : say(`Kontynuuj od v${shown.version}`, `Continue from v${shown.version}`)}</button></div>
              {version.error && <p className="problem">{version.error}</p>}
              {version.data ? <ArtifactCard kind={artifact.kind} version={version.data} busy={busy} onGoOn={goOn} onOpen={() => { setPlot((version.data!.content as HubData["parcel"]).parcelId); open(); }} /> : !version.error && <p className="quiet">{say("Wczytuję wersję…", "Loading the version…")}</p>}
            </section>
            <section className="panel" aria-label={history}><h2>{history}</h2>
              {current && <p className="quiet">{say("Zmiany z rozmów z agentem. Otwiera się zawsze obecny projekt, bez starych wersji. Zmian zrobionych ręcznie w edytorze tu nie ma.", "Changes from the conversations with the agent. The current project always opens, without old versions. Changes made by hand in the editor are not listed.")}</p>}
              <ol className="timeline versions">{artifact.versions.map((v) => (
                <li key={v.version} className={current || v.version === shown.version ? "" : "past"}>
                  <div>{current ? <strong>{dated(v.createdAt)}</strong> : <><strong>v{v.version}{v.version === artifact.version && say(" · obecna", " · current")}</strong><small>{dated(v.createdAt)}</small></>}</div>
                  <p className="quiet">{v.conversation === "deleted" ? say("Rozmowa jest usunięta.", "The conversation was deleted.") : v.conversation ? <>{say("Rozmowa:", "Conversation:")} <Link href={`/?c=${encodeURIComponent(v.conversation.id)}`}>{v.conversation.title}</Link></> : say("Bez rozmowy.", "Without a conversation.")}</p>
                  {!current && v.version !== shown.version && <button type="button" aria-label={say(`Pokaż v${v.version}`, `Show v${v.version}`)} onClick={() => { if (mayDropFrame(say)) setPicked(v.version); }}>{say("Pokaż", "Show")}</button>}
                </li>
              ))}</ol></section>
          </div>
        </>
      )}
      {plot && (
        <ArtifactWindow place={place} narrow={narrow} onPlace={move} onClose={close} backTo={say("Do artefaktu", "To the artifact")} dropping={false} name={say("Okno działki", "Plot window")} title={say(`Działka ${plot}`, `Plot ${plot}`)}
          field={say("Co zmienić", "What to change")} example={say("Napisz, co zmienić, np. więcej kwiatów przy tarasie", "Write what to change, e.g. more flowers by the terrace")} note={say("Wiadomość otworzy rozmowę o tej działce.", "A message opens the conversation about this plot.")} problem={problem} onAsk={(text) => goOn(text)}>
          <PlotFrame agent={parcelAgent} id={plot} onVariant={setVariant} onEscape={close} />
        </ArtifactWindow>
      )}
    </main>
  );
}
