import type { LayoutElement } from "@/lib/types";
import { type Named, speciesOf } from "../catalogue";
import { checkedLook } from "./settings";

export const isApproximate = (plant: Named): boolean => !checkedLook(speciesOf(plant)?.look);

/** Names of the plants in a garden that have only the Approximate Look, each once. A tree without a name is called by its label. */
export function approximatePlants(elements: LayoutElement[]): string[] {
  const names = new Map<string, string>();
  for (const e of elements)
    for (const plant of e.plants?.length ? e.plants : e.kind === "tree" ? [{ name: "" }] : []) {
      const shown = plant.name || e.label;
      if (isApproximate(plant) && !names.has(shown.toLowerCase())) names.set(shown.toLowerCase(), shown);
    }
  return [...names.values()];
}
