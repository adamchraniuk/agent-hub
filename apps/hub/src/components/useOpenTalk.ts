import { generateId } from "ai";
import { useCallback, useEffect, useRef, useState } from "react";
import { useThings } from "./Things";
import { writeAddress } from "./useWindow";

/** The conversation that the address asks for, or a new one, which gets its address with its first message. */
export function useOpenTalk(asked: string | null, addressOf: (id: string) => string) {
  const { talks } = useThings();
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
  const latest = useRef(addressOf);
  latest.current = addressOf;
  // The address of a new conversation works from its first message, before the answer is ready.
  const changed = useCallback(() => {
    talks.reload();
    // Only once: after that the address may already belong to the next tab.
    if (!born || written.current === born) return;
    written.current = born;
    writeAddress(latest.current(born));
  }, [talks.reload, born]);
  return { open, changed, title: talks.data?.find((one) => one.id === asked)?.title };
}
