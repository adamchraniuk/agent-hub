import { useEffect, useState } from "react";
import type { ParcelCard } from "@/lib/types";
import { api, type PlanLayer } from "./api";

export function usePlanLayer(card: ParcelCard | null, shown: boolean): { found?: PlanLayer; problem?: string; loading: boolean } {
  const [layer, setLayer] = useState<{ id: string; plots: string; found?: PlanLayer; problem?: string } | null>(null);
  const wanted = shown && card?.localPlan ? card.id : null;
  /** The drawing is cut around the whole site, so another set of plots has another one. */
  const plots = card?.plots.map((p) => p.id).join(" ") ?? "";
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    api.drawing(wanted).then((found) => { if (live) setLayer({ id: wanted, plots, found }); }, (error: unknown) => { if (live) setLayer({ id: wanted, plots, problem: error instanceof Error ? error.message : String(error) }); });
    return () => { live = false; };
  }, [wanted, plots]);
  const loaded = layer?.id === wanted && layer.plots === plots ? layer : null;
  return { found: loaded?.found, problem: loaded?.problem, loading: wanted !== null && !loaded };
}
