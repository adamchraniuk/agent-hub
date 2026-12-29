import type { NewRun } from "./run.ts";
import type { Scenario, ScenarioDraft } from "./types.ts";

export const AT = "2026-12-17T00:00:00.000Z";

export function seedScenario(id: string, title = `Seed ${id}`): Scenario {
  return {
    id,
    title,
    category: "availability",
    turns: [{ text: "10 ryz papieru A3" }],
    expectations: { tools: [{ id: "t1", kind: "availability", product: "papier A3", quantity: 10, status: "available" }], conversation: [] },
    status: "proposed",
    origin: "seed",
    note: "",
    today: "2026-12-17",
    createdAt: AT,
    updatedAt: AT,
  };
}

export const draft: ScenarioDraft = {
  title: "Koszulki",
  category: "availability",
  turns: [{ text: "5 op. koszulek" }],
  expectations: {
    tools: [{ kind: "availability", product: "koszulki", quantity: 5, status: "available", suggested: true }],
    conversation: [{ kind: "language", language: "pl", suggested: true }],
  },
};

export function run(scenarioId: string, mode: NewRun["mode"], ranAt: string): NewRun {
  return { scenarioId, mode, playedBy: "test", ranAt, status: "pass", transcript: [], results: [], notes: [] };
}
