import { useEffect, useRef, useState } from "react";

/** The start of a conversation that the hub does not have yet. */
const DESK = "";
const kept = new Map<string, string>();
const warn = (event: BeforeUnloadEvent) => event.preventDefault();

export function keepDraft(id: string, text: string): void {
  if (text.trim()) kept.set(id, text);
  else kept.delete(id);
  if (kept.size) addEventListener("beforeunload", warn);
  else removeEventListener("beforeunload", warn);
}

/** A message that waits in its conversation while the person looks at another tab. Only the page remembers it, so the browser asks before it closes the page. */
export function useDraft(id: string, begun: boolean, start = DESK) {
  const place = begun ? id : start;
  const [draft, setDraft] = useState(() => kept.get(place) ?? "");
  const last = useRef(place);
  useEffect(() => {
    if (last.current === place) return;
    keepDraft(last.current, "");
    keepDraft(place, draft);
    last.current = place;
  }, [place, draft]);
  const change = (text: string) => { keepDraft(last.current, text); setDraft(text); };
  return [draft, change] as const;
}
