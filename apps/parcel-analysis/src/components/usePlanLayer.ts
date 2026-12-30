import { useEffect, useState } from "react";
import type { ParcelCard } from "@/lib/types";
import { api, type PlanLayer } from "./api";

export function usePlanLayer(card: ParcelCard | null, shown: boolean): { found?: PlanLayer; problem?: string; loading: boolean } {
  const [layer, setLayer] = useState<{ id: string; found?: PlanLayer; problem?: string } | null>(null);
  const wanted = shown && card?.localPlan ? card.id : null;
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    api.drawing(wanted).then((found) => { if (live) setLayer({ id: wanted, found }); }, (error: unknown) => { if (live) setLayer({ id: wanted, problem: error instanceof Error ? error.message : String(error) }); });
    return () => { live = false; };
  }, [wanted]);
  const loaded = layer?.id === wanted ? layer : null;
  return { found: loaded?.found, problem: loaded?.problem, loading: wanted !== null && !loaded };
}
