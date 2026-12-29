import { say } from "language";
import { Busy } from "./gate";

const WINDOW_MS = 600_000;
/** New plots and refreshes of one person in ten minutes. One of them asks the public registers about fifteen times. */
export const FETCHES_OF_ONE = 20;

const holder = globalThis as { parcelFetches?: Map<string, number[]> };

export function countFetch(person: string): void {
  const all = (holder.parcelFetches ??= new Map<string, number[]>());
  const since = Date.now() - WINDOW_MS;
  for (const [who, times] of all) if (times.at(-1)! < since) all.delete(who);
  const recent = (all.get(person) ?? []).filter((at) => at >= since);
  if (recent.length >= FETCHES_OF_ONE) throw new Busy(say(`Pobrano już dane ${FETCHES_OF_ONE} razy w ciągu 10 minut. Poczekaj chwilę i spróbuj ponownie.`, `The data has already been loaded ${FETCHES_OF_ONE} times in 10 minutes. Wait a moment and try again.`));
  all.set(person, [...recent, Date.now()]);
}
