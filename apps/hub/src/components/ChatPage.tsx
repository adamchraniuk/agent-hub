"use client";

import { useSay } from "language/react";
import { generateId } from "ai";
import { useCallback, useEffect, useState } from "react";
import { api, messageOf, useApi, when } from "./api";
import { Chat } from "./Chat";
import { guardLinks, mayLeave } from "./leaving";
import { writeAddress } from "./useWindow";

const POLL_MS = 3000;

export function ChatPage({ parcelAgent, invoicesAgent }: { parcelAgent: string; invoicesAgent: string }) {
  const say = useSay();
  const list = useApi<{ id: string; title: string; updatedAt: string; active: boolean }[]>("/api/conversations");
  const [open, setOpen] = useState<{ id: string; exists: boolean } | null>(null);
  const [error, setError] = useState("");
  /** Only a narrow screen hides the list. */
  const [listed, setListed] = useState(false);

  const show = useCallback((next: { id: string; exists: boolean }) => {
    setOpen(next);
    setListed(false);
    // The window in the history belongs to the conversation that is left.
    history.replaceState(null, "", next.exists ? `/?c=${encodeURIComponent(next.id)}` : "/");
  }, []);
  const fresh = useCallback(() => show({ id: generateId(), exists: false }), [show]);
  const change = (next: { id: string; exists: boolean }) => { if (next.id === open?.id || mayLeave(say)) show(next); };
  const start = () => change({ id: generateId(), exists: false });
  useEffect(() => guardLinks(say), [say]);
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("c");
    if (id) show({ id, exists: true });
    else fresh();
  }, [show, fresh]);
  useEffect(() => {
    const back = () => {
      const id = new URLSearchParams(location.search).get("c");
      if (location.pathname === "/" && id && id !== open?.id) show({ id, exists: true });
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [open?.id, show]);

  const working = list.data?.some((c) => c.active);
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(list.reload, POLL_MS);
    return () => clearInterval(timer);
  }, [working, list.reload]);

  const remove = async (id: string) => {
    if (id === open?.id && !mayLeave(say)) return;
    if (!confirm(say("Usunąć tę rozmowę i jej przebiegi z huba? Artefakty, które w niej powstały, zostaną razem z danymi, które w nich są. Usuniesz je na stronie „Artefakty”. Wysłane pliki zostaną u agenta, który je czytał.", "Delete this conversation and its runs from the hub? The artifacts made in it stay, together with the data in them. You can delete them on the page “Artifacts”. The files that you sent stay with the agent that read them."))) return;
    try {
      await api(`/api/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (open?.id === id) fresh();
      list.reload();
    } catch (e) {
      setError(messageOf(e));
    }
  };
  // The address of a new conversation works from its first message, before the answer is ready.
  const changed = useCallback(() => {
    list.reload();
    if (open) writeAddress(`/?c=${encodeURIComponent(open.id)}`);
  }, [list.reload, open]);

  return (
    <main className="chat-page">
      <div className="bar"><h1>{listed ? say("Rozmowy", "Conversations") : list.data?.find((c) => c.id === open?.id)?.title ?? say("Nowa rozmowa", "New conversation")}</h1><button type="button" aria-expanded={listed} onClick={() => setListed(!listed)}>{listed ? say("Wróć do rozmowy", "Back to the conversation") : say("Rozmowy", "Conversations")}</button>{!listed && <button type="button" onClick={start}>{say("Nowa rozmowa", "New conversation")}</button>}</div>
      <aside className={`conversations ${listed ? "open" : ""}`} aria-label={say("Rozmowy", "Conversations")}>
        <button type="button" className="main" onClick={start}>{say("Nowa rozmowa", "New conversation")}</button>
        {(error || list.error) && <p className="problem">{error || list.error}</p>}
        <ul>{list.data?.map((c) => (
          <li key={c.id}><button type="button" aria-current={c.id === open?.id || undefined} onClick={() => change({ id: c.id, exists: true })}><span>{c.title}</span><small>{c.active ? say("agent pracuje…", "an agent is working…") : when(c.updatedAt)}</small></button><button type="button" className="remove" aria-label={say(`Usuń rozmowę: ${c.title}`, `Delete the conversation: ${c.title}`)} onClick={() => void remove(c.id)}>✕</button></li>
        ))}</ul>
      </aside>
      {open && <Chat key={open.id} id={open.id} exists={open.exists} parcelAgent={parcelAgent} invoicesAgent={invoicesAgent} onChanged={changed} />}
    </main>
  );
}
