"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

/** An open thing. The id of a trail is where it starts, such as `order/OR-QZC2VU`. Only its id is kept in the browser: its name comes from the hub, which tells it to the owner alone. */
export interface Tab { kind: "chat" | "artifact" | "trail"; id: string; at: number }

const MOST = 40;
const CHANGED = "agent-hub.tabs";
const placeOf = (owner: string) => `${CHANGED}.${owner}`;
const read = (owner: string) => {
  try { return localStorage.getItem(placeOf(owner)) ?? ""; } catch { return ""; }
};
const parse = (text: string): Tab[] => {
  try {
    const kept: unknown = JSON.parse(text || "[]");
    return Array.isArray(kept) ? kept.filter((t): t is Tab => ["chat", "artifact", "trail"].includes(t?.kind) && typeof t.id === "string" && typeof t.at === "number") : [];
  } catch {
    return [];
  }
};
const write = (owner: string, tabs: Tab[]) => {
  try {
    if (tabs.length) localStorage.setItem(placeOf(owner), JSON.stringify(tabs));
    else localStorage.removeItem(placeOf(owner));
  } catch { /* Without the storage of the browser there are no open things. */ }
  dispatchEvent(new Event(CHANGED));
};
const listen = (changed: () => void) => {
  addEventListener(CHANGED, changed);
  addEventListener("storage", changed);
  return () => { removeEventListener(CHANGED, changed); removeEventListener("storage", changed); };
};

export const same = (a: Pick<Tab, "kind" | "id"> | null, b: Pick<Tab, "kind" | "id">) => a?.kind === b.kind && a.id === b.id;
const newest = (tabs: Tab[], most: number) => {
  const kept = new Set(tabs.toSorted((a, b) => b.at - a.at).slice(0, most));
  return tabs.filter((tab) => kept.has(tab));
};
/** The ones that fit, in the order in which they were opened, so that a visit does not move them. The rest were not looked at for the longest time. */
export const split = (tabs: Tab[], room: number) => {
  const shown = newest(tabs, room);
  return { shown, rest: tabs.filter((tab) => !shown.includes(tab)) };
};

/** The things that one person has open in this browser. What they opened as a guest goes with them to the account. */
export function useTabs(owner: string, guests: string[]) {
  const text = useSyncExternalStore(listen, () => read(owner), () => "");
  const tabs = useMemo(() => parse(text), [text]);
  useEffect(() => {
    const theirs = guests.filter((guest) => guest !== owner).flatMap((guest) => {
      const kept = parse(read(guest));
      if (kept.length) write(guest, []);
      return kept;
    });
    if (theirs.length) write(owner, newest([...theirs.filter((tab) => !parse(read(owner)).some((own) => same(own, tab))), ...parse(read(owner))], MOST));
  }, [owner, guests]);
  const visit = useCallback((tab: Pick<Tab, "kind" | "id">) => {
    const now = parse(read(owner));
    const at = Date.now();
    write(owner, newest(now.some((one) => same(one, tab)) ? now.map((one) => (same(one, tab) ? { ...one, at } : one)) : [...now, { ...tab, at }], MOST));
  }, [owner]);
  const close = useCallback((tab: Pick<Tab, "kind" | "id">) => write(owner, parse(read(owner)).filter((one) => !same(one, tab))), [owner]);
  return { tabs, visit, close };
}
