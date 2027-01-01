"use client";

import { useSay } from "language/react";
import { generateId } from "ai";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Chat } from "./Chat";
import { TalkLink } from "./TalkLink";
import { useThings } from "./Things";
import { writeAddress } from "./useWindow";

/** The address says which conversation is open. Without one it is the start of a new one, on the desk. */
export function ChatPage({ parcelAgent, invoicesAgent }: { parcelAgent: string; invoicesAgent: string }) {
  const say = useSay();
  const { talks } = useThings();
  const asked = useSearchParams().get("c");
  const [fresh, setFresh] = useState<string | null>(null);
  const [before, setBefore] = useState(asked);
  if (asked !== before) {
    setBefore(asked);
    // The conversation begun here has its own address now, so the desk needs another one.
    if (before && before === fresh) setFresh(generateId());
  }
  useEffect(() => setFresh(generateId()), []);
  const open = fresh && (asked && asked !== fresh ? { id: asked, exists: true } : { id: fresh, exists: false });
  const born = open && !open.exists ? open.id : null;
  const written = useRef<string | null>(null);
  // The address of a new conversation works from its first message, before the answer is ready.
  const changed = useCallback(() => {
    talks.reload();
    // Only once: after that the address may already belong to the next tab.
    if (!born || written.current === born) return;
    written.current = born;
    writeAddress(`/?c=${encodeURIComponent(born)}`);
  }, [talks.reload, born]);
  const head = asked && <div className="bar"><h1>{talks.data?.find((c) => c.id === asked)?.title ?? say("Nowa rozmowa", "New conversation")}</h1><TalkLink className="elsewhere" href="/">{say("Nowa rozmowa", "New conversation")}</TalkLink></div>;
  return (
    <main className="chat-page">
      {open && <Chat key={open.id} id={open.id} exists={open.exists} head={head} parcelAgent={parcelAgent} invoicesAgent={invoicesAgent} onChanged={changed} />}
    </main>
  );
}
