import { useSay } from "language/react";

export const DAYS = [1, 7, 30] as const;
export type Days = (typeof DAYS)[number];
export const zoneHere = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Null is the whole time, for pages that can show it. */
export function Period<Value extends Days | null>({ value, all, onChange }: { value: Value; all?: boolean; onChange: (days: Value) => void }) {
  const say = useSay();
  const names = { 1: say("Dziś", "Today"), 7: say("7 dni", "7 days"), 30: say("30 dni", "30 days") };
  return (
    <div className="seg" role="group" aria-label={say("Okres", "Period")}>
      {all && <button type="button" aria-pressed={value === null} onClick={() => onChange(null as Value)}>{say("Cały czas", "All time")}</button>}
      {DAYS.map((days) => <button key={days} type="button" aria-pressed={value === days} onClick={() => onChange(days as Value)}>{names[days]}</button>)}
    </div>
  );
}
