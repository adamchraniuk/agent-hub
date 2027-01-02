"use client";

import { useSay } from "language/react";
import { useSearchParams } from "next/navigation";
import { Chat } from "./Chat";
import { TalkLink } from "./TalkLink";
import { useOpenTalk } from "./useOpenTalk";

/** The address says which conversation is open. Without one it is the start of a new one, on the desk. */
export function ChatPage({ parcelAgent, invoicesAgent }: { parcelAgent: string; invoicesAgent: string }) {
  const say = useSay();
  const asked = useSearchParams().get("c");
  const { open, changed, title } = useOpenTalk(asked, (id) => `/?c=${encodeURIComponent(id)}`);
  const head = asked && <div className="bar"><h1>{title ?? say("Nowa rozmowa", "New conversation")}</h1><TalkLink className="elsewhere" href="/">{say("Nowa rozmowa", "New conversation")}</TalkLink></div>;
  return (
    <main className="chat-page">
      {open && <Chat key={open.id} id={open.id} exists={open.exists} head={head} parcelAgent={parcelAgent} invoicesAgent={invoicesAgent} onChanged={changed} />}
    </main>
  );
}
