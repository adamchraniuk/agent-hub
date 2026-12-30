import type { BatchScenario, Check } from "./types";

/** Counts one run into its scenario. Null is a run that a provider outage stopped. */
export function tally(scenario: BatchScenario, run: { passed: boolean; checks: Check[] } | null): void {
  if (!run) {
    scenario.notRun += 1;
    return;
  }
  scenario.runs += 1;
  if (run.passed) scenario.passed += 1;
  for (const { id, expected, pass, mark, actual } of run.checks) {
    const entry = (scenario.expectations[id] ??= { expected, runs: 0, passed: 0 });
    entry.runs += 1;
    if (pass) entry.passed += 1;
    if (mark !== undefined) entry.marks = { ...entry.marks, [mark]: (entry.marks?.[mark] ?? 0) + 1 };
    if (!pass && actual !== undefined && !entry.actual?.includes(actual)) entry.actual = [...(entry.actual ?? []), actual];
  }
}

/** How many results of these scenarios got each mark, in all expectations or only in some. */
export function marksOf(scenarios: BatchScenario[], ids?: readonly string[]): Record<string, number> {
  const all: Record<string, number> = {};
  for (const { expectations } of scenarios) {
    for (const [id, { marks = {} }] of Object.entries(expectations)) {
      if (ids && !ids.includes(id)) continue;
      for (const [mark, count] of Object.entries(marks)) all[mark] = (all[mark] ?? 0) + count;
    }
  }
  return all;
}
