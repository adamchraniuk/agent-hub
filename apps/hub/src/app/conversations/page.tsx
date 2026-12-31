"use client";

import { useSay } from "language/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, messageOf, when } from "@/components/api";
import { keepDraft } from "@/components/drafts";
import { useThings } from "@/components/Things";

export default function ConversationsPage() {
  const say = useSay();
  const { data, error, reload } = useThings().talks;
  const [problem, setProblem] = useState("");
  useEffect(reload, [reload]);
  const remove = async (id: string) => {
    if (!confirm(say("Usunąć tę rozmowę i jej przebiegi z huba? Artefakty, które w niej powstały, zostaną razem z danymi, które w nich są. Usuniesz je na stronie „Artefakty”. Wysłane pliki zostaną u agenta, który je czytał.", "Delete this conversation and its runs from the hub? The artifacts made in it stay, together with the data in them. You can delete them on the page “Artifacts”. The files that you sent stay with the agent that read them."))) return;
    try {
      await api(`/api/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
      keepDraft(id, "");
      setProblem("");
      reload();
    } catch (e) {
      setProblem(messageOf(e));
    }
  };
  return (
    <main className="stack">
      <header className="split"><h1>{say("Rozmowy", "Conversations")}</h1><Link className="button main" href="/">{say("Nowa rozmowa", "New conversation")}</Link></header>
      {(problem || error) && <p className="problem" role="alert">{problem || error}</p>}
      {!data && !error && <p className="quiet">{say("Wczytuję rozmowy…", "Loading the conversations…")}</p>}
      {data?.length === 0 && <p className="quiet">{say("Nie masz jeszcze rozmów. Zacznij pierwszą na biurku.", "You have no conversations yet. Start the first one on the desk.")}</p>}
      {!!data?.length && <ul className="talks" aria-label={say("Lista rozmów", "List of conversations")}>{data.map((c) => (
        <li key={c.id}><Link href={`/?c=${encodeURIComponent(c.id)}`}>{c.title}</Link><span className="when">{c.active ? say("agent pracuje…", "an agent is working…") : when(c.updatedAt)}</span><button type="button" aria-label={say(`Usuń rozmowę: ${c.title}`, `Delete the conversation: ${c.title}`)} onClick={() => void remove(c.id)}>{say("Usuń", "Delete")}</button></li>
      ))}</ul>}
    </main>
  );
}
