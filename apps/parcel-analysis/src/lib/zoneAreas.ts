import { say } from "language";
import { area, type Polygon } from "./geo/polygon";
import { plotNumbers } from "./parcelId";
import type { GeneralPlanZone, ParcelCard, SitePlot, Zoning } from "./types";

/** The plots of a site that lie in one zone, so that the same limits apply to them. */
export interface ZoneArea {
  /** Key of its limits in `Zoning.others`. */
  id: string;
  plan: string | null;
  /** Empty when it is not known. */
  zone: string;
  general: GeneralPlanZone | null;
  documentUrl: string | null;
  plots: string[];
  polygons: Polygon[];
}

type Plots = Pick<ParcelCard, "plots">;
/** The plots to build on. The register calls the others roads. */
export const lotsOf = ({ plots }: Plots): SitePlot[] => (plots.some((p) => !p.road) ? plots.filter((p) => !p.road) : plots);

const sizeOf = (polygons: Polygon[]) => polygons.reduce((sum, p) => sum + area(p), 0);
function grouped(plots: SitePlot[], key: (plot: SitePlot) => string): ZoneArea[] {
  const areas = new Map<string, ZoneArea>();
  for (const plot of plots) {
    const id = key(plot);
    const known = areas.get(id);
    if (known) {
      known.plots.push(plot.id);
      known.polygons.push(plot.polygon);
    } else areas.set(id, { id, plan: plot.plan, zone: plot.zone, general: plot.general, documentUrl: plot.documentUrl, plots: [plot.id], polygons: [plot.polygon] });
  }
  return [...areas.values()].toSorted((a, b) => sizeOf(b.polygons) - sizeOf(a.polygons));
}

/** Zones of the local plans, first the one that the card itself is about. A plot without a plan has the zone of the general plan. */
export function planAreas(card: Pick<ParcelCard, "plots" | "localPlan">): ZoneArea[] {
  const areas = grouped(lotsOf(card), (p) => [p.id.slice(0, 6), p.plan ?? "", p.plan ? p.zone : p.general?.zone ?? ""].join("|"));
  const main = areas.find((a) => a.plan === (card.localPlan?.plan ?? null) && a.zone === (card.localPlan?.zone ?? ""));
  return main ? [main, ...areas.filter((a) => a !== main)] : areas;
}
export const generalAreas = (card: Plots): ZoneArea[] => grouped(lotsOf(card), (p) => `${p.id.slice(0, 6)}|${p.general?.zone ?? ""}`);

/** The zone of the plan in which most of the site lies. A known one goes before an unknown one. */
export function largestZone(plots: SitePlot[], plan: string): string {
  const areas = grouped(lotsOf({ plots }).filter((p) => p.plan === plan), (p) => p.zone);
  return (areas.find((a) => a.zone) ?? areas[0])?.zone ?? "";
}

export const zoneName = ({ plan, zone, general }: ZoneArea): string =>
  plan ? say(`plan ${plan}, strefa ${zone || "nieznana"}`, `plan ${plan}, zone ${zone || "unknown"}`) : general ? say(`bez planu miejscowego, plan ogólny ${general.zone}`, `no local plan, general plan ${general.zone}`) : say("bez planu", "no plan");

export function areaName(card: Plots, part: ZoneArea): string {
  const all = card.plots.map((p) => p.id);
  const numbers = plotNumbers(all).filter((_, i) => part.plots.includes(all[i]!)).join(", ");
  return `${part.plots.length > 1 ? say("działki", "plots") : say("działka", "plot")} ${numbers} (${zoneName(part)})`;
}

/** The limits of a zone other than the main one. Null when nobody has read or typed them. */
export const zoningOf = (zoning: Zoning, id: string): Zoning | null => zoning.others?.find((o) => o.area === id)?.zoning ?? null;
