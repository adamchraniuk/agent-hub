"use client";

import { localeOf, say, spoken } from "language";
import { useCallback, useEffect, useState } from "react";
import type { AgentId, FileRef } from "@/lib/contract";

export const api = <T,>(url: string, init?: { method: string; body?: unknown }): Promise<T> =>
  reach(url, init && { method: init.method, headers: { "Content-Type": "application/json" }, body: init.body === undefined ? undefined : JSON.stringify(init.body) });

export const passFile = (file: File, agent: AgentId): Promise<FileRef> => reach(`/api/files?${new URLSearchParams({ name: file.name, agent })}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });

async function reach<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new Error(say("Hub nie odpowiada. Sprawdź, czy jest uruchomiony.", "The hub does not answer. Check that it is running."));
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || data === null) throw new Error(data?.error ?? say("Hub odpowiedział błędem.", "The hub answered with an error."));
  return data;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : say("Coś poszło nie tak.", "Something went wrong."));

export interface Loaded<T> {
  data: T | null;
  /** When the data came. */
  at: number;
  error: string;
  reload: () => void;
  set: (data: T) => void;
}

/** A null address loads nothing. A late answer to an earlier address is dropped. */
export function useApi<T>(url: string | null): Loaded<T> {
  const [state, setState] = useState<{ url: string | null; data: T | null; at: number; error: string }>({ url: null, data: null, at: 0, error: "" });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!url) return;
    let current = true;
    api<T>(url).then((data) => current && setState({ url, data, at: Date.now(), error: "" }), (error) => current && setState((s) => ({ url, data: s.url === url ? s.data : null, at: s.at, error: messageOf(error) })));
    return () => { current = false; };
  }, [url, turn]);
  const reload = useCallback(() => setTurn((t) => t + 1), []);
  const set = useCallback((data: T) => setState((s) => ({ ...s, data, at: Date.now(), error: "" })), []);
  const own = state.url === url;
  return { data: own ? state.data : null, at: state.at, error: own ? state.error : "", reload, set };
}

export const seconds = (ms: number) => `${(ms / 1000).toLocaleString(localeOf(spoken()), { maximumFractionDigits: 1 })} s`;
/** With the year, for things that people keep. */
export const dated = (iso: string) => new Date(iso).toLocaleString(localeOf(spoken()), { dateStyle: "medium", timeStyle: "short" });
export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(localeOf(spoken()), { hour: "2-digit", minute: "2-digit" });
export const when = (iso: string) => new Date(iso).toLocaleString(localeOf(spoken()), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
