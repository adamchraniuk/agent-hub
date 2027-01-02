import { useSearchParams } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";
import { isLostInPage } from "ui/browser";
import { leave } from "./leaving";

const listeners = new Set<() => void>();
const now = () => new URLSearchParams(location.search).toString();
let shown: string | undefined;
const tell = () => { shown = location.href; for (const listener of listeners) listener(); };

/** "Back" cannot be stopped, so the address of the unsaved form comes back first, and the way out waits for the answer. */
function moved() {
  const wanted = location.href;
  if (!isLostInPage() || !shown || wanted === shown) return tell();
  window.history.pushState(null, "", shown);
  leave(() => { window.history.replaceState(null, "", wanted); tell(); });
}
const subscribe = (listener: () => void) => {
  if (!listeners.size) {
    shown = location.href;
    window.addEventListener("popstate", moved);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("popstate", moved);
  };
};

/**
 * Reads the address itself, because `useSearchParams` can miss a change for good: after a reload and "back"
 * Next.js 16.5 loads the page twice, and it never shows what `pushState` or `replaceState` set between the two.
 */
export function useAddress(): URLSearchParams {
  const asked = useSearchParams().toString();
  const query = useSyncExternalStore(subscribe, now, () => asked);
  return useMemo(() => new URLSearchParams(query), [query]);
}

export type How = "pushState" | "replaceState";
let outside: ((how: How) => void) | null = null;
/** The hub around the screen writes the history, so that Back has one list of places and not two. `moved` tells it of each change. Returns the way to stop. */
export function leaveHistory(moved: (how: How) => void): () => void {
  outside = moved;
  return () => { outside = null; };
}

export function changeAddress(query: URLSearchParams, how: How) {
  window.history[outside ? "replaceState" : how](null, "", query.size ? `?${query}` : location.pathname);
  tell();
  outside?.(how);
}
