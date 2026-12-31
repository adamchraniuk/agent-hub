import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { Place } from "./places";
import { useNarrow } from "./useNarrow";

const MARK = "artifactWindow";

/** The entry of the window in the history stays one while the hub writes another address into it. */
export const writeAddress = (address: string) => {
  // Next.js drops a page that is on its way when the history is written, so a link clicked at that moment would do nothing.
  if (location.pathname + location.search !== address) history.replaceState(history.state?.[MARK] ? { [MARK]: true } : null, "", address);
};

/** Opens and closes the window of an artifact. `field` gets the focus when the button that opened it is gone. */
export function useWindow(ready: boolean, field: RefObject<HTMLElement | null>) {
  const narrow = useNarrow();
  const [chosen, setChosen] = useState<Place | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  /** The window has its own entry in the history, so that Back closes it. */
  const entry = useRef(false);
  const leaving = useRef(false);
  const latest = useRef({ ready, chosen });
  latest.current = { ready, chosen };

  const open = useCallback(() => {
    if (latest.current.chosen) return;
    opener.current = document.activeElement as HTMLElement | null;
    setChosen("full");
    if (entry.current) return;
    entry.current = true;
    history.pushState({ [MARK]: true }, "", location.href);
  }, []);
  const close = useCallback(() => {
    setChosen(null);
    if (!entry.current) return;
    entry.current = false;
    leaving.current = true;
    history.back();
  }, []);

  useEffect(() => {
    const moved = ({ state }: PopStateEvent) => {
      if (leaving.current) return void (leaving.current = false);
      entry.current = !!state?.[MARK];
      if (!entry.current) setChosen(null);
      else if (latest.current.ready) setChosen((now) => now ?? "full");
    };
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, []);

  const opened = chosen !== null;
  useEffect(() => {
    if (!opened) return;
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing) close(); };
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("keydown", escape);
      const back = opener.current?.isConnected && opener.current !== document.body ? opener.current : field.current;
      // The page behind the window takes the focus only after it can be used again.
      requestAnimationFrame(() => back?.focus());
    };
  }, [opened, close, field]);

  return { place: narrow && chosen ? "full" as const : chosen, narrow, open, move: setChosen, close };
}
