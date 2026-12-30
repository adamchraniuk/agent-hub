import { useSearchParams } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
};
const now = () => new URLSearchParams(location.search).toString();

/**
 * Reads the address itself, because `useSearchParams` can miss a change for good: after a reload and "back"
 * Next.js 16.5 loads the page twice, and it never shows what `pushState` or `replaceState` set between the two.
 */
export function useAddress(): URLSearchParams {
  const asked = useSearchParams().toString();
  const query = useSyncExternalStore(subscribe, now, () => asked);
  return useMemo(() => new URLSearchParams(query), [query]);
}

export function changeAddress(query: URLSearchParams, how: "pushState" | "replaceState") {
  window.history[how](null, "", query.size ? `?${query}` : location.pathname);
  for (const listener of listeners) listener();
}
