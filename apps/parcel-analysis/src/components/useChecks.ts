import { useMemo } from "react";
import { gardenZoning } from "@/lib/agent/zoning";
import type { Project } from "@/lib/project";
import { type CheckResult, checkLayout, type Status } from "@/lib/rules/check";
import type { Layout, ParcelCard } from "@/lib/types";
import type { AppState } from "./api";

export const countOf = (check: CheckResult, status: Status) => check.results.filter((r) => r.status === status).length;

export function useChecks(app: AppState | null, card: ParcelCard | null, project: Project | null) {
  const skill = app?.skills.find((s) => s.id === project?.skillId) ?? null;
  const garden = skill?.rules.use === "garden";
  const { zoning, assumptions, brief, variants } = project ?? {};
  const checkOf = useMemo(
    () => (card && assumptions && brief && skill && (zoning || garden) ? (layout: Layout) => checkLayout(card, gardenZoning(zoning ?? null, card), skill.rules, assumptions, layout, brief) : null),
    [card, zoning, assumptions, brief, skill, garden],
  );
  const checks = useMemo(() => (checkOf && variants ? variants.map((v) => checkOf(v.layout)) : []), [checkOf, variants]);
  return { skill, garden, checks, checkOf };
}
