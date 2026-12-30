import { useEffect, useRef } from "react";

/** Runs `again` when the hub says that the project was changed from the chat. The first version is the one already shown. */
export function useReload(version: string, again: () => void) {
  const seen = useRef("");
  const latest = useRef(again);
  latest.current = again;
  useEffect(() => {
    if (!version || version === seen.current) return;
    const first = !seen.current;
    seen.current = version;
    if (!first) latest.current();
  }, [version]);
}
