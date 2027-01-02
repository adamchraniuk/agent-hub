import { useCallback, useEffect, useState } from "react";
import type { HubMessage, TalkEvent, TaskView } from "@/lib/contract";

interface Talk {
  messages: HubMessage[];
  tasks: TaskView[];
}
const FIRST_WAIT_MS = 1000;
const LONGEST_WAIT_MS = 30_000;
const EMPTY: Talk = { messages: [], tasks: [] };

/** Follows one conversation. The hub keeps it, so the page only shows what comes and never puts answers together itself. */
export function useTalk(id: string, exists: boolean) {
  const [open, setOpen] = useState(exists);
  const [offline, setOffline] = useState(false);
  const [talk, setTalk] = useState<Talk>(EMPTY);
  useEffect(() => {
    if (!open) return;
    let source: EventSource;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wait = FIRST_WAIT_MS;
    const follow = () => {
      source = new EventSource(`/api/conversations/${encodeURIComponent(id)}/events`);
      source.onopen = () => { wait = FIRST_WAIT_MS; setOffline(false); };
      source.onerror = () => {
        setOffline(true);
        // The browser connects again by itself after a broken connection, but never after an answer with an error.
        if (source.readyState !== EventSource.CLOSED) return;
        timer = setTimeout(follow, wait);
        wait = Math.min(wait * 2, LONGEST_WAIT_MS);
      };
      source.onmessage = show;
    };
    const show = ({ data }: MessageEvent<string>) => {
      const event = JSON.parse(data) as TalkEvent;
      if (event.type === "state") return setTalk({ messages: event.messages, tasks: event.tasks });
      setTalk((now) => ({
        messages: now.messages.map((m) => (m.id === event.message.id ? event.message : m)),
        tasks: now.tasks.map((t) => (t.id === event.task.id ? event.task : t)),
      }));
    };
    follow();
    return () => { clearTimeout(timer); source.close(); };
  }, [id, open]);
  const connect = useCallback(() => setOpen(true), []);
  return { ...talk, offline, connect };
}
