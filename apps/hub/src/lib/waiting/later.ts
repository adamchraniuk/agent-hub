import type { WaitingThing } from "../contract";

const DAY = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" });
/** The day in Poland, whatever the time zone of the computer: YYYY-MM-DD. */
export const polishDay = (at = new Date()): string => DAY.format(at);
export const after = (day: string, days: number): string => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
export const MAX_DAYS = 366;

/** What was put off: the day on which it comes back, and how many it stood for then. */
export type PutOff = Pick<WaitingThing, "kind" | "id" | "many"> & { until: string };

/** More under the same row than before is something that the person has not seen, so the row comes back at once. */
export function withLater(things: WaitingThing[], kept: PutOff[], today = polishDay()): WaitingThing[] {
  return things.map((thing) => {
    const own = kept.find(({ kind, id }) => kind === thing.kind && id === thing.id);
    return own && today < own.until && thing.many <= own.many ? { ...thing, later: { until: own.until } } : thing;
  });
}
