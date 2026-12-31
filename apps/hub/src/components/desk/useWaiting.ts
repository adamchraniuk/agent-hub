import { useCallback, useEffect, useRef, useState } from "react";
import { WAITING_AGENTS, type WaitingAgent, type WaitingThing } from "@/lib/contract";
import { joined, type Part } from "@/lib/waiting/order";
import { api } from "../api";

type Source = "hub" | WaitingAgent;
const SOURCES: readonly Source[] = ["hub", ...WAITING_AGENTS];
const addressOf = (source: Source) => (source === "hub" ? "/api/waiting" : `/api/waiting/${source}`);
/** A tab that comes back gives both a focus and a visible page. */
const TWICE_MS = 1000;

/** Asks each source by itself, so none waits for another. */
export function useWaiting(changes: number, onReturn: () => void) {
  const [parts, setParts] = useState<Record<string, Part & { again?: boolean }>>({});
  const turns = useRef<Record<string, number>>({});
  const ask = useCallback((source: Source) => {
    const turn = (turns.current[source] = (turns.current[source] ?? 0) + 1);
    const settle = (next: (before: Part | undefined) => Part) => { if (turns.current[source] === turn) setParts((all) => ({ ...all, [source]: next(all[source]) })); };
    api<WaitingThing[]>(addressOf(source)).then((things) => settle(() => ({ things, silent: false })), () => settle((before) => ({ things: before?.things ?? null, silent: true })));
  }, []);
  const returned = useRef(onReturn);
  returned.current = onReturn;

  useEffect(() => {
    SOURCES.forEach(ask);
    let last = Date.now();
    const back = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < TWICE_MS) return;
      last = Date.now();
      SOURCES.forEach(ask);
      returned.current();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      turns.current = {};
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [ask]);
  useEffect(() => { if (changes) WAITING_AGENTS.forEach(ask); }, [changes, ask]);

  const partOf = (source: Source) => parts[source] ?? { things: null, silent: false };
  return {
    ...joined(SOURCES.map(partOf)),
    silent: SOURCES.filter((source) => partOf(source).silent).map((source) => ({ source, hasOld: !!partOf(source).things?.length, asking: !!parts[source]?.again })),
    retry: (source: Source) => {
      setParts((all) => ({ ...all, [source]: { ...partOf(source), again: true } }));
      ask(source);
    },
  };
}
