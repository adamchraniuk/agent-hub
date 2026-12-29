import type { RulesRun } from "./rulesRun.ts";
import type { Baselines } from "./rulesStore.ts";
import {
  confusion,
  LABELS,
  outcomeOf,
  percentile,
  splitOf,
  tally,
  VERDICTS,
  type RuleRecord,
  type Split,
  type Tally,
} from "./rulesScore.ts";

const percent = (part: number, whole: number) => (whole === 0 ? "n/a" : `${Math.round((part / whole) * 100)}%`);
const of = (records: RuleRecord[], split: Split) => records.filter((record) => splitOf(record.conversationId) === split);
const latencies = (records: RuleRecord[]) => records.flatMap((record) => record.latencyMs);

function tallyCells(t: Tally): string {
  return `${t.compared} | ${t.agreed} | ${percent(t.agreed, t.compared)} | ${t.wrong} | ${t.undecided}`;
}

export function runTitle(run: RulesRun): string {
  const { judge, examples } = run.meta;
  return `${judge.provider} (${judge.model})${examples ? "" : ", without examples"}`;
}

function commitOf(run: RulesRun): string {
  return run.meta.commit ? `${run.meta.commit}${run.meta.dirty ? " (dirty)" : ""}` : "–";
}

function section(run: RulesRun, titles: Map<string, string>): string[] {
  const { meta } = run;
  const test = of(run.records, "test");
  const dev = of(run.records, "dev");
  const lines = [`## ${runTitle(run)}: \`${meta.id}\``, ""];
  lines.push(
    `Questions ${meta.questionsVersion}, commit ${commitOf(run)}, ${meta.repeat} ${meta.repeat === 1 ? "answer" : "answers"} per question. ${run.records.length} of ${meta.planned} questions asked${
      meta.stoppedBecause ? ` - PARTIAL RUN, stopped: ${meta.stoppedBecause}` : ""
    }.`,
    "",
  );
  if (meta.sweep.length > 0) {
    lines.push(
      "Threshold sweep on dev (agreed minus wrong decides; ties go to more agreed, then to the lower threshold):",
      "",
      "| Threshold | Compared | Agreed | Agreement | Wrong | Undecided |",
      "|---|---|---|---|---|---|",
      ...meta.sweep.map((row) => `| ${row.threshold}${row.threshold === meta.chosenThreshold ? " (chosen)" : ""} | ${tallyCells(row.dev)} |`),
      "",
    );
  }
  lines.push(
    `Threshold used below: ${meta.threshold}, the one the app uses for this judge${
      meta.chosenThreshold !== null && meta.chosenThreshold !== meta.threshold
        ? `; the dev sweep would choose ${meta.chosenThreshold} (update \`RULE_THRESHOLDS\` in api/src/quality/ruleJudge.ts to use it)`
        : ""
    }.`,
    "",
  );
  if (test.length === 0) {
    lines.push("No test question was asked.", "");
    return lines;
  }
  lines.push(
    "| Rule | Split | Compared | Agreed | Agreement | Wrong | Undecided | Latency p50 / p95 (ms) |",
    "|---|---|---|---|---|---|---|---|",
  );
  for (const ruleId of [...new Set(run.records.map((record) => record.ruleId))].sort()) {
    const rows = test.filter((record) => record.ruleId === ruleId);
    const latency = latencies(rows);
    lines.push(
      `| ${ruleId} ${titles.get(ruleId) ?? ""} | test | ${tallyCells(tally(rows, meta.threshold))} | ${percentile(latency, 0.5)} / ${percentile(latency, 0.95)} |`,
    );
  }
  lines.push(
    `| **All rules** | test | ${tallyCells(tally(test, meta.threshold))} | ${percentile(latencies(test), 0.5)} / ${percentile(latencies(test), 0.95)} |`,
  );
  if (dev.length > 0) {
    lines.push(
      `| All rules | dev (tuned on) | ${tallyCells(tally(dev, meta.threshold))} | ${percentile(latencies(dev), 0.5)} / ${percentile(latencies(dev), 0.95)} |`,
    );
  }
  const table = confusion(test, meta.threshold);
  lines.push(
    "",
    "Confusion on test (rows: label, columns: verdict):",
    "",
    `| Label | ${VERDICTS.join(" | ")} |`,
    `|---|${VERDICTS.map(() => "---").join("|")}|`,
    ...LABELS.map((label) => `| ${label} | ${VERDICTS.map((verdict) => table[label][verdict]).join(" | ")} |`),
    "",
  );
  for (const [split, records] of [["test", test], ["dev", dev]] as const) {
    const disagreements = records.filter((record) => outcomeOf(record, meta.threshold) !== record.label);
    lines.push(`Disagreements and undecided verdicts on ${split}: ${disagreements.length}`, "");
    for (const record of disagreements) {
      const answers = record.answers
        .map((answer, index) => (answer ? `${answer.option} at ${answer.probability.toFixed(2)}` : `no answer (${record.failures?.[index] ?? "no_answer"})`))
        .join("; ");
      const reasoning = record.answers.find((answer) => answer?.reasoning)?.reasoning;
      lines.push(
        `- ${record.conversationId} ${record.ruleId}: label ${record.label}, verdict ${outcomeOf(record, meta.threshold)} (${answers}).${
          reasoning ? ` Reasoning: ${reasoning.replace(/\s+/g, " ")}` : ""
        }`,
      );
    }
    if (disagreements.length > 0) lines.push("");
  }
  return lines;
}

export function resultsMarkdown(runs: RulesRun[], baselines: Baselines, titles: Map<string, string>): string {
  const baselineIds = new Set(Object.values(baselines).map((item) => item.runId));
  const lines = [
    "# Golden-rule judge results",
    "",
    "Generated by `bun run eval:rules`. Each judge answers one question per rule and sample conversation, `--repeat` times; the outcome that most repeats gave is compared with the label the conversation was written to have. Sample conversations with an odd number are `dev` and with an even number `test`. Evidence turns are not part of this run: a judge that writes its reasoning names them in the same answer, and Jev's separate evidence question is asked only in the app.",
    "",
    "Agreed: the verdict equals the label. Wrong: a decided verdict that differs. Undecided: below the threshold (`uncertain`), a tie between repeats, or no answer (`not_judged`); counted as compared, never as agreed.",
    "",
  ];
  if (runs.length === 0) {
    lines.push("No run is stored yet.", "");
    return `${lines.join("\n")}`;
  }
  lines.push(
    "| Run | Judge | Questions | Commit | Threshold | Repeat | Rules | Samples | Test agreement | Baseline |",
    "|---|---|---|---|---|---|---|---|---|---|",
  );
  for (const run of [...runs].reverse()) {
    const test = tally(of(run.records, "test"), run.meta.threshold);
    lines.push(
      `| \`${run.meta.id}\` | ${runTitle(run)}${run.meta.stoppedBecause ? " - partial" : ""} | ${run.meta.questionsVersion} | ${commitOf(run)} | ${run.meta.threshold} | ${run.meta.repeat} | ${run.meta.rulesHash} | ${run.meta.samplesHash} | ${percent(test.agreed, test.compared)} (${test.agreed}/${test.compared}) | ${baselineIds.has(run.meta.id) ? "yes" : ""} |`,
    );
  }
  lines.push("");
  const latestPerJudge = [...new Map(runs.map((run) => [`${run.meta.judge.provider} ${run.meta.examples}`, run])).values()];
  for (const run of latestPerJudge) lines.push(...section(run, titles));
  return `${lines.join("\n").trimEnd()}\n`;
}
