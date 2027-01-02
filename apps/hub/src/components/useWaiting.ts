import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { APP_IDS, APPS } from "@/lib/apps";
import { sourceOf, WAITING_AGENTS, type WaitingAnswer, type WaitingSource, type WaitingThing } from "@/lib/contract";
import { deskOf, joined, type Part, sorted } from "@/lib/waiting/order";
import { api } from "./api";
import type { TalkRow } from "./Things";
import { useWho } from "./Who";

const SOURCES: readonly WaitingSource[] = ["hub", ...WAITING_AGENTS];
const addressOf = (source: WaitingSource) => (source === "hub" ? "/api/waiting" : `/api/waiting/${source}`);
/** Two reasons to ask that come together, such as the first load and the desk on it, are one. */
const TWICE_MS = 1000;
/** An agent that still counts goes on with each question, so it is asked again after a short rest. */
const COUNTING = { restMs: 150, most: 60 };
const countedBy = async (source: WaitingSource, isNewest: () => boolean): Promise<WaitingAnswer> => {
  for (let i = 0; i < COUNTING.most; i++) {
    const answer = await api<WaitingAnswer>(addressOf(source));
    if (!answer.counting || !isNewest()) return answer;
    await new Promise((done) => setTimeout(done, COUNTING.restMs));
  }
  throw new Error(`${source} is still counting`);
};
const same = (a: WaitingThing, b: WaitingThing) => a.kind === b.kind && a.id === b.id;

/** An answer has ended, or a conversation with its cards is gone. The start of an answer changes nothing that waits. */
export const mayHaveChanged = (before: TalkRow[], now: TalkRow[]): boolean =>
  before.some(({ id }) => !now.some((one) => one.id === id)) || now.some((one) => !one.active && !before.some((old) => old.id === one.id && !old.active && old.updatedAt === one.updatedAt));

/** What waits for the person, for the desk and for the number beside it. Asks each source by itself, so none waits for another, and only when something may have changed. */
export function useWaiting(talks: TalkRow[] | null) {
  const { may } = useWho();
  const usable = APP_IDS.filter((id) => may(APPS[id].role)).join(" ");
  const [parts, setParts] = useState<Record<string, Part & { again?: boolean }>>({});
  const turns = useRef<Record<string, number>>({});
  const askedAt = useRef(-Infinity);
  const ask = useCallback((sources: readonly WaitingSource[] = SOURCES) => {
    if (sources === SOURCES) askedAt.current = performance.now();
    for (const source of sources) {
      const turn = (turns.current[source] = (turns.current[source] ?? 0) + 1);
      const settle = (next: (before: Part | undefined) => Part) => { if (turns.current[source] === turn) setParts((all) => ({ ...all, [source]: next(all[source]) })); };
      countedBy(source, () => turns.current[source] === turn).then((answer) => settle(() => ({ ...answer, silent: false })), () => settle((before) => ({ ...before, things: before?.things ?? null, silent: true })));
    }
  }, []);
  const askOnce = useCallback(() => { if (performance.now() - askedAt.current > TWICE_MS) ask(); }, [ask]);
  useEffect(askOnce, [askOnce]);
  const before = useRef(talks);
  useEffect(() => {
    if (talks && before.current && mayHaveChanged(before.current, talks)) ask();
    before.current = talks ?? before.current;
  }, [talks, ask]);

  return useMemo(() => {
    const partOf = (source: WaitingSource) => parts[source] ?? { things: null, silent: false };
    /** Shown at once. An answer to an earlier question cannot undo it, because the sources are asked again in the same moment. */
    const change = (things: WaitingThing[], next: (all: WaitingThing[]) => WaitingThing[]) => {
      const sources = [...new Set(things.map(({ kind }) => sourceOf(kind)))];
      setParts((all) => ({ ...all, ...Object.fromEntries(sources.map((source) => [source, { ...(all[source] ?? { silent: false }), things: next(all[source]?.things ?? []) }])) }));
      ask(sources);
    };
    const { things, complete, asking } = joined(SOURCES.map(partOf));
    const { mine, asked, later } = sorted(things);
    const apps = APP_IDS.filter((id) => usable.split(" ").includes(id)).map((app) => ({ app, things: partOf(APPS[app].agent).things ?? [] }));
    return {
      mine, asked, later, apps, complete, asking,
      /** Null when a source is silent, because the number would not be true. */
      count: complete ? deskOf(mine, apps).count : null,
      silent: SOURCES.filter((source) => partOf(source).silent).map((source) => ({ source, hasOld: !!partOf(source).things?.length, asking: !!parts[source]?.again })),
      partOf, ask, askOnce,
      retry: (source: WaitingSource) => {
        setParts((all) => ({ ...all, [source]: { ...partOf(source), again: true } }));
        ask([source]);
      },
      /** Closes a thing as fine, or opens it again without a reason. */
      async settle(thing: WaitingThing, reason: string | null) {
        await api(`${addressOf(sourceOf(thing.kind))}/${encodeURIComponent(thing.id)}`, { method: "POST", body: { fine: reason } });
        change([thing], (all) => [...all.filter((one) => !same(one, thing)), ...(reason === null ? [thing] : [])]);
      },
      async putOff(things: WaitingThing[], until: string | null) {
        await api("/api/waiting/later", { method: "POST", body: { things: things.map(({ kind, id, many }) => ({ kind, id, many })), until } });
        change(things, (all) => all.map(({ later, ...one }) => (things.some((thing) => same(thing, one)) ? { ...one, ...(until && { later: { until } }) } : { ...one, ...(later && { later }) })));
      },
    };
  }, [parts, ask, askOnce, usable]);
}
export type Waiting = ReturnType<typeof useWaiting>;
