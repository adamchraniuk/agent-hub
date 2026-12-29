import { checkedByUser } from "../agent/zoning";
import type { Project } from "../project";
import { KIND_NAMES } from "../rules/check";
import type { ParcelCard, ZoningKey } from "../types";

export const num = (v: number, digits = 2) => v.toLocaleString("pl-PL", { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace(/[\u00a0\u202f]/g, " ");
export const PARAMETERS: Record<ZoningKey, string> = {
  maxCoverage: "powierzchnia zabudowy, najwyżej %", maxFloorAreaRatio: "intensywność zabudowy, najwyżej", minGreen: "powierzchnia biologicznie czynna, co najmniej %",
  maxHeight: "wysokość, najwyżej m", parkingPerDwelling: "miejsca parkingowe na mieszkanie", parkingPer1000: "miejsca parkingowe na 1000 m²",
};

/** What the chat may talk about, as text for the model. Without names of owners or other people. */
export function factsOf(card: ParcelCard, project: Project, selected: number): string {
  const { zoning } = project;
  return [
    `Plot ${card.id}: ${num(card.measurements.area, 0)} m², perimeter ${num(card.measurements.perimeter)} m, narrowest width ${num(card.measurements.narrowestWidth)} m`,
    `Buildings on the plot: ${card.buildings.filter((b) => b.onParcel).length}`,
    `Zone: ${card.localPlan?.zone ? `${card.localPlan.zone} (local plan)` : card.generalPlan?.symbol ? `${card.generalPlan.symbol} (general plan, no local plan)` : "unknown"}`,
    zoning ? `Plan parameters, ${checkedByUser(zoning) ? "confirmed by the user" : zoning.confirmed ? "accepted by the agent, NOT checked by the user" : "NOT confirmed yet"}:\n${(Object.keys(PARAMETERS) as ZoningKey[]).map((key) => `- ${PARAMETERS[key]}: ${zoning.values[key] ?? "not given"}`).join("\n")}` : "Plan parameters: not read yet",
    project.brief.wishes && `Wishes so far: ${project.brief.wishes}`,
    project.variants.length ? `Layouts:\n${project.variants.map((v, i) => `${i + 1}. ${v.layout.name}${i === selected ? " (open on the screen)" : ""}. ${v.layout.rationale}\n${v.layout.elements.slice(0, 40).map((e) => `   - ${KIND_NAMES[e.kind]} „${e.label}”: ${num(e.width, 1)} × ${num(e.depth, 1)} m`).join("\n")}`).join("\n")}` : "Layouts: none yet",
  ].filter(Boolean).join("\n");
}
