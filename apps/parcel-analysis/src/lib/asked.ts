export const STEP_IDS = ["card", "plan", "brief", "design", "decision"] as const;
export type Step = (typeof STEP_IDS)[number];

/** The variant that the address names. The first one when there is no such variant. */
export function askedVariant(search: string, count: number): number {
  const asked = new URLSearchParams(search).get("variant") ?? "";
  return /^\d+$/.test(asked) && Number(asked) < count ? Number(asked) : 0;
}

/** The step that the address names. Null when it names none, or a design that is not there. */
export function askedStep(search: string, count: number): Step | null {
  const asked = STEP_IDS.find((step) => step === new URLSearchParams(search).get("step"));
  return !asked || (asked === "design" && !count) ? null : asked;
}
