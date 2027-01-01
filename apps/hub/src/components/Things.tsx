"use client";

import { createContext, type ReactNode, useContext, useEffect, useMemo } from "react";
import type { ArtifactRow } from "@/lib/contract";
import { type Loaded, useApi } from "./api";

export interface TalkRow { id: string; title: string; updatedAt: string; active: boolean }
interface Things { talks: Loaded<TalkRow[]>; artifacts: Loaded<ArtifactRow[]> }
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
  const things = useMemo(() => ({ talks, artifacts }), [talks.data, talks.error, artifacts.data, artifacts.error]);
  return <Known.Provider value={things}>{children}</Known.Provider>;
}

export const useThings = () => useContext(Known)!;
