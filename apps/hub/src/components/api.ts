"use client";

import { useCallback, useEffect, useState } from "react";

export async function api<T>(url: string, init?: { method: string; body?: unknown }): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init && { method: init.method, headers: { "Content-Type": "application/json" }, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  } catch {
    throw new Error("Hub nie odpowiada. Sprawdź, czy jest uruchomiony.");
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || data === null) throw new Error(data?.error ?? "Hub odpowiedział błędem.");
  return data;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Coś poszło nie tak.");

export interface Loaded<T> {
  data: T | null;
  error: string;
  reload: () => void;
  set: (data: T) => void;
}

/** A null address loads nothing. A late answer to an earlier address is dropped. */
export function useApi<T>(url: string | null): Loaded<T> {
  const [state, setState] = useState<{ url: string | null; data: T | null; error: string }>({ url: null, data: null, error: "" });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!url) return;
    let current = true;
    api<T>(url).then((data) => current && setState({ url, data, error: "" }), (error) => current && setState((s) => ({ url, data: s.url === url ? s.data : null, error: messageOf(error) })));
    return () => { current = false; };
  }, [url, turn]);
  const reload = useCallback(() => setTurn((t) => t + 1), []);
  const set = useCallback((data: T) => setState((s) => ({ ...s, data, error: "" })), []);
  const own = state.url === url;
  return { data: own ? state.data : null, error: own ? state.error : "", reload, set };
}

export const seconds = (ms: number) => `${(ms / 1000).toLocaleString("pl-PL", { maximumFractionDigits: 1 })} s`;
export const when = (iso: string) => new Date(iso).toLocaleString("pl-PL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
