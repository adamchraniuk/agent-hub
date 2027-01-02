"use client";

import { useSay } from "language/react";
import Link from "next/link";
import { useEffect } from "react";
import { when } from "@/components/api";
import { useRemoveTalk } from "@/components/talks";
import { useThings } from "@/components/Things";

export default function ConversationsPage() {
  const say = useSay();
  const { data, error, reload } = useThings().talks;
  const { remove, problem } = useRemoveTalk();
  useEffect(reload, [reload]);
  return (
    <main className="stack">
      <header className="split"><h1>{say("Rozmowy", "Conversations")}</h1><Link className="button main elsewhere" href="/">{say("Nowa rozmowa", "New conversation")}</Link></header>
      {(problem || error) && <p className="problem" role="alert">{problem || error}</p>}
      {!data && !error && <p className="quiet">{say("Wczytuję rozmowy…", "Loading the conversations…")}</p>}
      {data?.length === 0 && <p className="quiet">{say("Nie masz jeszcze rozmów. Zacznij pierwszą na biurku.", "You have no conversations yet. Start the first one on the desk.")}</p>}
      {!!data?.length && <ul className="talks" aria-label={say("Lista rozmów", "List of conversations")}>{data.map((c) => (
        <li key={c.id}><Link href={`/?c=${encodeURIComponent(c.id)}`}>{c.title}</Link><span className="when">{c.active ? say("agent pracuje…", "an agent is working…") : when(c.updatedAt)}</span><button type="button" aria-label={say(`Usuń rozmowę: ${c.title}`, `Delete the conversation: ${c.title}`)} onClick={() => void remove(c.id)}>{say("Usuń", "Delete")}</button></li>
      ))}</ul>}
    </main>
  );
}
