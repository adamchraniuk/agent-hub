"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ArtifactRow } from "@/lib/contract";
import { type Loaded, useApi } from "./api";

export interface TalkRow { id: string; title: string; updatedAt: string; active: boolean }
interface Things { talks: Loaded<TalkRow[]>; artifacts: Loaded<ArtifactRow[]>; /** Trails that a page has found, with the number of an invoice. Nothing of them is stored. */ trails: Record<string, string>; foundTrail: (id: string, number: string) => void; /** How many things wait on the desk. Null when it may have changed since the desk asked. */ waiting: number | null; foundWaiting: (count: number | null) => void }
const Known = createContext<Things | null>(null);
const POLL_MS = 3000;

/** The person's conversations and artifacts, for the tabs and the pages alike. */
export function ThingsProvider({ children }: { children: ReactNode }) {
  const talks = useApi<TalkRow[]>("/api/conversations");
  const artifacts = useApi<ArtifactRow[]>("/api/artifacts");
  const working = talks.data?.some((talk) => talk.active);
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(talks.reload, POLL_MS);
    return () => clearInterval(timer);
  }, [working, talks.reload]);
  const [trails, setTrails] = useState<Record<string, string>>({});
  const foundTrail = useCallback((id: string, number: string) => setTrails((now) => (now[id] === number ? now : { ...now, [id]: number })), []);
  const [waiting, foundWaiting] = useState<number | null>(null);
  const state = JSON.stringify(talks.data?.map(({ id, updatedAt, active }) => [id, updatedAt, active]));
  useEffect(() => foundWaiting(null), [state]);
  const things = useMemo(() => ({ talks, artifacts, trails, foundTrail, waiting, foundWaiting }), [waiting, trails, talks.data, talks.error, artifacts.data, artifacts.error]);
  return <Known.Provider value={things}>{children}</Known.Provider>;
}

export const useThings = () => useContext(Known)!;
