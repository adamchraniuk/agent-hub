import { useMemo } from "react";
import { gardenZoning } from "@/lib/agent/zoning";
import type { Project } from "@/lib/project";
import { type CheckResult, checkLayout, type Status } from "@/lib/rules/check";
import type { ParcelCard } from "@/lib/types";
import type { AppState } from "./api";

export const countOf = (check: CheckResult, status: Status) => check.results.filter((r) => r.status === status).length;

export function useChecks(app: AppState | null, card: ParcelCard | null, project: Project | null) {
  const skill = app?.skills.find((s) => s.id === project?.skillId) ?? null;
  const garden = skill?.rules.use === "garden";
  const checks = useMemo(
    () => (card && project && skill && (project.zoning || garden) ? project.variants.map((v) => checkLayout(card, gardenZoning(project.zoning, card), skill.rules, project.assumptions, v.layout, project.brief)) : []),
    [card, project, skill, garden],
  );
  return { skill, garden, checks };
}
