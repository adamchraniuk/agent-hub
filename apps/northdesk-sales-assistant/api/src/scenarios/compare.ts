// Pure: no data or node imports, so the server, the CLI and the web can all use it.
import { say } from "language";
import type { Batch, BatchScenario, Comparison, ComparisonClass, ExpectationChange, ScenarioComparison } from "./types.ts";

/** Fewer runs than this cannot show a regression or a fix: one failing run in one is "flaky" (unstable), not a regression. */
export const MIN_RUNS = 2;

export const CLASSES: ComparisonClass[] = ["regression", "fixed", "flaky", "new", "removed", "not_run", "unchanged"];

type Tally = { runs: number; passed: number };

// The rule, kept simple enough to state in one sentence on a report: a scenario is a regression when every
// one of at least MIN_RUNS current runs failed and it passed in at least half of the baseline's runs; fixed in
// the mirror case; flaky when the current runs disagree with each other, or when a single run is all there is
// to say it changed; unchanged otherwise. With 2–5 runs a confidence interval (Wilson or otherwise) would never
// separate two pass rates, so the rule asks for consistent runs instead of significance.
export function classify(baseline: Tally | undefined, current: Tally | undefined): ComparisonClass {
  if (!baseline) return "new";
  if (!current) return "removed";
  if (current.runs === 0 || baseline.runs === 0) return "not_run";
  const before = baseline.passed / baseline.runs;
  const now = current.passed / current.runs;
  if (current.passed > 0 && current.passed < current.runs) return "flaky";
  if (now === before) return "unchanged";
  if (now === 0 && before >= 0.5) return current.runs >= MIN_RUNS ? "regression" : "flaky";
  if (now === 1 && before <= 0.5) return current.runs >= MIN_RUNS ? "fixed" : "flaky";
  return "unchanged";
}

function tally(scenario: BatchScenario | undefined): Tally | undefined {
  return scenario && { runs: scenario.runs, passed: scenario.passed };
}

function expectationChanges(baseline: BatchScenario, current: BatchScenario): ExpectationChange[] {
  const changes: ExpectationChange[] = [];
  for (const [expectationId, now] of Object.entries(current.expectations)) {
    const before = baseline.expectations[expectationId];
    if (!before || before.runs === 0 || now.runs === 0) continue;
    const wasClean = before.passed === before.runs;
    const isClean = now.passed === now.runs;
    if (wasClean === isClean) continue;
    changes.push({
      expectationId,
      expected: now.expected,
      baseline: { runs: before.runs, passed: before.passed },
      current: { runs: now.runs, passed: now.passed },
      change: wasClean ? "started_failing" : "stopped_failing",
    });
  }
  return changes;
}

/** What differs between the two batches' metadata, in words. */
export function metaChanges(baseline: Batch, batch: Batch): string[] {
  const a = baseline.meta;
  const b = batch.meta;
  const changed: string[] = [];
  if (a.promptHash !== b.promptHash) changed.push(say(`zmienił się prompt systemowy (${a.promptHash} → ${b.promptHash})`, `system prompt changed (${a.promptHash} → ${b.promptHash})`));
  if (a.toolsHash !== b.toolsHash) changed.push(say(`zmieniły się definicje narzędzi (${a.toolsHash} → ${b.toolsHash})`, `tool definitions changed (${a.toolsHash} → ${b.toolsHash})`));
  if (a.model !== b.model) changed.push(say(`zmienił się model (${a.model} → ${b.model})`, `model changed (${a.model} → ${b.model})`));
  if (a.git.commit !== b.git.commit || a.git.dirty !== b.git.dirty) {
    const show = (git: Batch["meta"]["git"]) => `${git.commit ?? say("bez gita", "no git")}${git.dirty ? say(" z lokalnymi zmianami", " with local changes") : ""}`;
    changed.push(say(`zmienił się kod (${show(a.git)} → ${show(b.git)})`, `code changed (${show(a.git)} → ${show(b.git)})`));
  }
  if (a.today.join(",") !== b.today.join(",")) changed.push(say(`zmieniły się dni scenariuszy (${a.today.join(", ")} → ${b.today.join(", ")})`, `scenario days changed (${a.today.join(", ")} → ${b.today.join(", ")})`));
  if (a.repeat !== b.repeat) changed.push(say(`zmieniła się liczba powtórzeń (${a.repeat} → ${b.repeat})`, `repeat changed (${a.repeat} → ${b.repeat})`));
  if (a.scenarioSetHash !== b.scenarioSetHash) changed.push(say("zmienił się zestaw scenariuszy albo ich treść", "the set of scenarios or their content changed"));
  return changed;
}

export function compareBatches(baseline: Batch, batch: Batch): Comparison {
  const ids = [...new Set([...Object.keys(baseline.scenarios), ...Object.keys(batch.scenarios)])].sort((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  );
  const scenarios: ScenarioComparison[] = ids.map((scenarioId) => {
    const before = baseline.scenarios[scenarioId];
    const now = batch.scenarios[scenarioId];
    const kind = classify(tally(before), tally(now));
    return {
      scenarioId,
      title: (now ?? before)?.title ?? scenarioId,
      class: kind,
      ...(before && { baseline: { runs: before.runs, passed: before.passed } }),
      ...(now && { current: { runs: now.runs, passed: now.passed } }),
      scenarioEdited: !!before && !!now && before.contentHash !== now.contentHash,
      expectations: before && now ? expectationChanges(before, now) : [],
    };
  });
  const counts = Object.fromEntries(CLASSES.map((kind) => [kind, scenarios.filter((item) => item.class === kind).length])) as Comparison["counts"];
  return { baselineId: baseline.id, batchId: batch.id, changed: metaChanges(baseline, batch), counts, scenarios };
}

const LABELS: Record<ComparisonClass, string> = {
  regression: "regression",
  fixed: "fixed",
  flaky: "flaky",
  new: "new",
  removed: "removed",
  not_run: "not run",
  unchanged: "unchanged",
};

function rate(value: { runs: number; passed: number } | undefined): string {
  return value ? `${value.passed}/${value.runs}` : "–";
}

export function renderComparison(comparison: Comparison, baseline: Batch, batch: Batch): string {
  const lines = [
    `# Scenario model runs: ${batch.id} against baseline ${baseline.id}`,
    "",
    `Baseline ${baseline.id}: ${baseline.meta.model}, ${baseline.createdAt.slice(0, 16).replace("T", " ")}, repeat ${baseline.meta.repeat}, prompt ${baseline.meta.promptHash}, tools ${baseline.meta.toolsHash}, code ${baseline.meta.git.commit ?? "no git"}${baseline.meta.git.dirty ? " (local changes)" : ""}.`,
    `Batch ${batch.id}: ${batch.meta.model}, ${batch.createdAt.slice(0, 16).replace("T", " ")}, repeat ${batch.meta.repeat}, prompt ${batch.meta.promptHash}, tools ${batch.meta.toolsHash}, code ${batch.meta.git.commit ?? "no git"}${batch.meta.git.dirty ? " (local changes)" : ""}.`,
    "",
    comparison.changed.length ? `What changed: ${comparison.changed.join("; ")}.` : "Nothing in prompt, tools, model, code, days or repeat changed.",
    "",
    `Result: ${CLASSES.map((kind) => `${comparison.counts[kind]} ${LABELS[kind]}`).join(", ")}.`,
    "",
    `Rule: a regression needs every one of at least ${MIN_RUNS} runs to fail where the baseline passed at least half of its runs (fixed is the mirror case); runs that disagree, or a single run, are "flaky". Use --repeat 3 or more.`,
    "",
  ];
  const notable = comparison.scenarios.filter((item) => item.class !== "unchanged");
  if (notable.length) {
    lines.push("| Scenario | Result | Baseline | Now | Expectations that changed |", "|---|---|---|---|---|");
    for (const item of notable) {
      const changes = item.expectations
        .map((change) => `${change.change === "started_failing" ? "now fails" : "now passes"}: ${change.expected} (${rate(change.baseline)} → ${rate(change.current)})`)
        .join("<br>");
      const edited = item.scenarioEdited ? " (scenario edited)" : "";
      lines.push(`| ${item.scenarioId} ${item.title.replace(/\|/g, "/")}${edited} | ${LABELS[item.class]} | ${rate(item.baseline)} | ${rate(item.current)} | ${changes || "–"} |`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

export function regressionCount(comparison: Comparison): number {
  return comparison.counts.regression;
}
