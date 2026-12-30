import { localeOf } from "language";
import { useLanguage, useSay } from "language/react";
import { GROWN, type Moment } from "@/lib/garden/growth";
import { sunOn } from "@/lib/garden/sun";
import type { ParcelCard } from "@/lib/types";
import type { ReactNode } from "react";

export const START: Moment = { month: 6, hour: 14, years: 5 };
export const clock = (hour: number) => `${Math.floor(hour)}:${String(Math.round((hour % 1) * 60)).padStart(2, "0")}`;

export function TimeBar({ card, moment, onChange, children }: { card: ParcelCard; moment: Moment; onChange: (m: Moment) => void; children?: ReactNode }) {
  const say = useSay();
  const locale = localeOf(useLanguage());
  const month = new Date(Date.UTC(2026, moment.month - 1, 15)).toLocaleString(locale, { month: "long", timeZone: "UTC" });
  const years = moment.years === 0 ? say("po posadzeniu", "just planted") : moment.years >= GROWN ? say("dorosły", "grown") : say(`${moment.years} ${moment.years === 1 ? "rok" : moment.years < 5 ? "lata" : "lat"}`, `${moment.years} ${moment.years === 1 ? "year" : "years"}`);
  const altitude = sunOn(card, moment).altitude;
  const slider = (key: keyof Moment, label: string, shown: string, min: number, max: number, step: number) => (
    <label className="f"><span>{label}: <strong>{shown}</strong></span><input type="range" min={min} max={max} step={step} value={moment[key]} aria-label={label} aria-valuetext={shown} onChange={(e) => onChange({ ...moment, [key]: Number(e.target.value) })} /></label>
  );
  return (
    <div className="time" role="group" aria-label={say("Czas w ogrodzie", "Time in the garden")}>
      {slider("month", say("Miesiąc", "Month"), month, 1, 12, 1)}
      {slider("hour", say("Godzina", "Hour"), altitude < 0 ? `${clock(moment.hour)}, ${say("noc", "night")}` : clock(moment.hour), 4, 22, 0.5)}
      {slider("years", say("Wiek ogrodu", "Age of the garden"), years, 0, GROWN, 1)}
      {children}
    </div>
  );
}
