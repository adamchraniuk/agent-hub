import { useCallback, useEffect, useState } from "react";
import type { HubMessage, TalkEvent, TaskView } from "@/lib/contract";

interface Talk {
  messages: HubMessage[];
  tasks: TaskView[];
}
const EMPTY: Talk = { messages: [], tasks: [] };

/** Follows one conversation. The hub keeps it, so the page only shows what comes and never puts answers together itself. */
export function useTalk(id: string, exists: boolean) {
  const [open, setOpen] = useState(exists);
  const [offline, setOffline] = useState(false);
  const [talk, setTalk] = useState<Talk>(EMPTY);
  useEffect(() => {
    if (!open) return;
    const source = new EventSource(`/api/conversations/${encodeURIComponent(id)}/events`);
    source.onopen = () => setOffline(false);
    source.onerror = () => setOffline(true);
    source.onmessage = ({ data }) => {
      const event = JSON.parse(data) as TalkEvent;
      if (event.type === "state") return setTalk({ messages: event.messages, tasks: event.tasks });
      setTalk((now) => ({
        messages: now.messages.map((m) => (m.id === event.message.id ? event.message : m)),
        tasks: now.tasks.map((t) => (t.id === event.task.id ? event.task : t)),
      }));
    };
    return () => source.close();
  }, [id, open]);
  const connect = useCallback(() => setOpen(true), []);
  return { ...talk, offline, connect };
}
