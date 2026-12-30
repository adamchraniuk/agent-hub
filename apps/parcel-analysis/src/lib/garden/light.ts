import type { Point } from "../geo/polygon";
import type { LayoutElement, ParcelCard } from "../types";
import { type Light, speciesOf } from "./catalogue";
import { GROWN } from "./growth";
import { plantsOf } from "./plants";
import { lightFor, solidsOf, sunHours } from "./sun";

export interface WrongLight {
  id: string;
  label: string;
  name: string;
  hours: number;
  has: Light;
}

const JUNE = 6;
/** Hours next to a limit are not reported, because the heights are estimates. */
const DOUBT = 1;
const SAMPLES = 6;

/** Plants whose place has clearly more or less sun than they need, in the middle of summer. */
export function wrongLight(card: ParcelCard, elements: LayoutElement[], years = GROWN): WrongLight[] {
  const solids = solidsOf(card, elements, { month: JUNE, years });
  return elements.filter((e) => (e.kind === "bed" || e.kind === "hedge") && !e.existing).flatMap((e) => {
    // Plants of one bed do not count as shade for each other: tall ones stand behind low ones by design.
    const others = solids.filter((s) => s.id !== e.id);
    const placed = plantsOf(e);
    return (e.plants ?? []).flatMap((p, i): WrongLight[] => {
      const species = speciesOf(p.name);
      const own = placed.filter((q) => q.plant === i).map((q): Point => q.at);
      if (!species || !own.length) return [];
      const some = own.filter((_, k) => k % Math.ceil(own.length / SAMPLES) === 0);
      const all = sunHours(card, others, JUNE, some, 1);
      const hours = all.reduce((sum, h) => sum + h, 0) / all.length;
      if ([hours, hours - DOUBT, hours + DOUBT].some((h) => species.light.includes(lightFor(h)))) return [];
      return [{ id: e.id, label: e.label, name: p.name, hours, has: lightFor(hours) }];
    });
  });
}
