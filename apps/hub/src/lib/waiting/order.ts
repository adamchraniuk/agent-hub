import type { AppId } from "../apps";
import { WAITING_KINDS, type WaitingThing } from "../contract";

/** What one source has said: the hub itself or an agent. `things` stay from its last answer while it is silent. */
export interface Part {
  things: WaitingThing[] | null;
  matters?: number;
  silent: boolean;
}

/** By kind, and in one kind the oldest first. One whose age nobody knows comes after the others. */
export const inOrder = (things: WaitingThing[]): WaitingThing[] =>
  [...things].sort((a, b) => WAITING_KINDS.indexOf(a.kind) - WAITING_KINDS.indexOf(b.kind) || (a.since === b.since ? 0 : a.since === null ? 1 : b.since === null ? -1 : Date.parse(a.since) - Date.parse(b.since)));

/** One list from all the sources, however many there are. `complete`: each of them has answered, so a full number may be said. */
export const joined = (parts: Part[]) => ({
  things: inOrder(parts.flatMap(({ things }) => things ?? [])),
  complete: parts.every(({ things, silent }) => things !== null && !silent),
  asking: parts.some(({ things, silent }) => things === null && !silent),
});

/** What waits for the person, what waits for an answer of somebody else, and what the person put off. Each thing is in one of them. */
export const sorted = (things: WaitingThing[]) => ({
  mine: things.filter(({ later, answer }) => !later && !answer),
  asked: things.filter(({ later, answer }) => !later && answer),
  later: things.filter(({ later }) => later).sort((a, b) => a.later!.until.localeCompare(b.later!.until)),
});

/** One row of the desk. Without a pile it is a single thing. */
export interface Row { key: string; things: WaitingThing[]; pile?: "alike" | "plots"; /** The app that has the other matters. */ app?: AppId }

/** How many rows there are before the person opens any. A pile is one, however many it holds. */
export const countOf = (things: WaitingThing[]) => rowsOf(things, new Set()).length;
/** Piles only of things that share a day, because a row names one. */
export const rowsByDay = (things: WaitingThing[], dayOf: (thing: WaitingThing) => string): Row[] =>
  [...new Set(things.map(dayOf))].sort().flatMap((day) => rowsOf(things.filter((thing) => dayOf(thing) === day), new Set(["plots"])).map((row) => ({ ...row, key: `${day} ${row.key}` })));

const PLOTS_APART = 3;
/** Things that are alike take one row, in the place of the first. So do many plots after the third, because the invoices come after them and must not end far below. */
export function rowsOf(things: WaitingThing[], opened: ReadonlySet<string>): Row[] {
  const plots = new Set(things.filter(({ kind }) => kind === "plot").slice(PLOTS_APART));
  const keyOf = (thing: WaitingThing) => (thing.alike ? `alike ${thing.alike.key}` : plots.has(thing) ? "plots" : "");
  const piles = new Map<string, WaitingThing[]>();
  for (const thing of things) piles.set(keyOf(thing), [...(piles.get(keyOf(thing)) ?? []), thing]);
  return things.flatMap((thing): Row[] => {
    const key = keyOf(thing);
    const pile = piles.get(key)!;
    if (!key || pile.length < 2 || opened.has(key)) return [{ key: `${thing.kind} ${thing.id}`, things: [thing] }];
    return pile[0] === thing ? [{ key, things: pile, pile: key === "plots" ? "plots" : "alike" }] : [];
  });
}

/** What the agent of an app waits with, in the order in which the person meets it there. */
export interface AppThings { app: AppId; things: WaitingThing[] }

/** The rows of the desk, how many things wait, and how many of them are matters of each app. Of the matters of an app only the first has a row, and the app has the rest. All of them are in the number. */
export function deskOf(mine: WaitingThing[], apps: AppThings[], opened: ReadonlySet<string> = new Set()): { rows: Row[]; count: number; matters: Map<AppId, number> } {
  const own = apps.map(({ app, things }) => ({ app, things: things.filter((thing) => thing.matters?.length && mine.includes(thing)) })).filter(({ things }) => things.length);
  const inApps = new Set(own.flatMap(({ things }) => things));
  const firsts = new Map(own.map(({ app, things }) => [things[0]!, app]));
  const matters = new Map(own.map(({ app, things }) => [app, new Set(things.flatMap(({ matters }) => matters!)).size]));
  return {
    rows: rowsOf(mine.filter((thing) => !inApps.has(thing) || firsts.has(thing)), opened).map((row) => { const app = firsts.get(row.things[0]!); return app ? { ...row, app } : row; }),
    count: countOf(mine.filter((thing) => !inApps.has(thing))) + [...matters.values()].reduce((sum, one) => sum + one, 0),
    matters,
  };
}
