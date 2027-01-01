import { type Both, inSpoken, localeOf, spoken } from "language";
import { checkedByUser, limitsNow } from "../agent/zoning";
import { designText } from "../garden/designText";
import { kindName, variantName } from "../names";
import type { Project } from "../project";
import type { Skill } from "../skills";
import type { ParcelCard, ZoningKey } from "../types";
import { areaName, planAreas, zoningOf } from "../zoneAreas";

export const num = (v: number, digits = 2) => v.toLocaleString(localeOf(spoken()), { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace(/[\u00a0\u202f]/g, " ");
export const PARAMETERS: Record<ZoningKey, Both> = {
  maxCoverage: { pl: "powierzchnia zabudowy, najwyżej %", en: "building coverage, at most %" }, maxFloorAreaRatio: { pl: "intensywność zabudowy, najwyżej", en: "floor area ratio, at most" },
  minGreen: { pl: "powierzchnia biologicznie czynna, co najmniej %", en: "green area, at least %" }, maxHeight: { pl: "wysokość, najwyżej m", en: "height, at most m" },
  parkingPerDwelling: { pl: "miejsca parkingowe na mieszkanie", en: "parking spaces per dwelling" }, parkingPer1000: { pl: "miejsca parkingowe na 1000 m²", en: "parking spaces per 1000 m²" },
};

/** What the chat may talk about, as text for the model. Without names of owners or other people. */
export function factsOf(card: ParcelCard, project: Project, selected: number, skills: Skill[] = []): string {
  const zoning = limitsNow(project.zoning, card);
  return [
    card.plots.length > 1 && `A site of ${card.plots.length} plots that count as one: ${card.plots.map((p) => `${p.id}, ${num(p.area, 0)} m²`).join("; ")}. The user says they belong together; nobody checked who owns them`,
    `${card.plots.length > 1 ? "The whole site" : `Plot ${card.id}`}: ${num(card.measurements.area, 0)} m², perimeter ${num(card.measurements.perimeter)} m, narrowest width ${num(card.measurements.narrowestWidth)} m`,
    card.around.length > 0 && `Plots that touch it: ${card.around.map((p) => `${p.id.split(".").at(-1)}${p.road ? " (road)" : ""}`).join(", ")}`,
    `Buildings on the plot: ${card.buildings.filter((b) => b.onParcel).length}`,
    `Zone: ${card.localPlan?.zone ? `${card.localPlan.zone} (local plan)${card.localPlan.zoneShare === undefined ? "" : `, the main one of several zones on the plot, about ${Math.round(card.localPlan.zoneShare)}% of it`}` : card.generalPlan?.symbol ? `${card.generalPlan.symbol} (general plan, no local plan)` : "unknown"}`,
    zoning ? `Plan parameters, ${checkedByUser(zoning) ? "confirmed by the user" : zoning.confirmed ? "accepted by the agent, NOT checked by the user" : "NOT confirmed yet"}:\n${(Object.keys(PARAMETERS) as ZoningKey[]).map((key) => `- ${inSpoken(PARAMETERS[key])}: ${zoning.values[key] ?? "not given"}`).join("\n")}` : "Plan parameters: not read yet",
    ...planAreas(card).slice(1).map((part) => {
      const other = zoning && zoningOf(zoning, part.id);
      return `Another zone of the site, ${areaName(card, part)}: ${other ? (Object.keys(PARAMETERS) as ZoningKey[]).map((key) => `${inSpoken(PARAMETERS[key])}: ${other.values[key] ?? "not given"}`).join("; ") : "parameters not read"}`;
    }),
    project.brief.wishes && `Wishes so far: ${project.brief.wishes}`,
    project.variants.length ? `Layouts:\n${project.variants.map((v, i) => `${i + 1}. ${variantName(v.layout.name, skills)}${i === selected ? " (open on the screen)" : ""}. ${designText(v.layout)}\n${v.layout.elements.slice(0, 40).map((e) => `   - ${kindName(e.kind)} „${e.label}”: ${num(e.width, 1)} × ${num(e.depth, 1)} m`).join("\n")}`).join("\n")}` : "Layouts: none yet",
  ].filter(Boolean).join("\n");
}
