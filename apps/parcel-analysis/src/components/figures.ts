import type { Say } from "language";
import type { CheckResult } from "@/lib/rules/check";
import { num } from "./api";

export interface Figure {
  name: string;
  value: (c: CheckResult) => number;
  text: (c: CheckResult) => string;
}

export function figuresOf(garden: boolean, say: Say): Figure[] {
  const figure = (name: string, value: Figure["value"], text: (v: number, c: CheckResult) => string): Figure => ({ name, value, text: (c) => text(value(c), c) });
  const percent = (v: number) => `${num(v, 1)}%`;
  const area = (name: string, key: "lawn" | "planted" | "paved" | "roofed") => figure(name, (c) => c.metrics.garden?.[key] ?? 0, (v) => `${num(v, 1)} m²`);
  const green = figure(say("Zieleń", "Green area"), (c) => c.metrics.green, percent);
  return garden
    ? [area(say("Trawnik", "Lawn"), "lawn"), area(say("Rabaty i żywopłoty", "Beds and hedges"), "planted"), area(say("Nawierzchnie", "Paving"), "paved"), area(say("Zadaszenia", "Roofs"), "roofed"), green]
    : [
        figure(say("Zabudowa", "Coverage"), (c) => c.metrics.coverage, percent),
        figure(say("Intensywność", "Floor area ratio"), (c) => c.metrics.floorAreaRatio, (v) => num(v)),
        green,
        figure(say("Miejsca postojowe", "Parking spaces"), (c) => c.metrics.spaces, (v, c) => `${v}${c.metrics.requiredSpaces === null ? "" : ` / ${c.metrics.requiredSpaces}`}`),
        figure(say("Powierzchnia kondygnacji", "Floor area"), (c) => c.metrics.grossFloorArea, (v) => `${num(v, 0)} m²`),
      ];
}
