import { inLanguage } from "language/server";
import { compareBatches, regressionCount, renderComparison } from "./compare";
import { filesOf } from "./files";
import { gitState, hashText, setHash, stableJson } from "./meta";
import { tally } from "./tally";
import type { Batch, BatchScenario, Check, RunMeta } from "./types";

export interface EvalCase {
  id: string;
  group: string;
  title: string;
  /** What is asked and expected. A change of it is reported as an edit of the case. */
  content: unknown;
  /** Not used while the agent is improved. Left out unless `--held-out` asks for these alone. */
  heldOut?: boolean;
}

export interface Played {
  /** Whether the run is good as a whole. It decides about a regression. */
  passed: boolean;
  checks: Check[];
  /** Anything worth a look later, such as the answers. It is written only to `.local`. */
  detail?: unknown;
}

/** The provider did not answer, so this run says nothing about the agent. */
export class NotRun extends Error {
  override name = "NotRun";
}

export interface Opened<Case> {
  /** As provider:model, or "none". */
  model: string;
  play(one: Case, attempt: number): Promise<Played>;
  close?(): Promise<void>;
}

export interface Evaluation<Case extends EvalCase = EvalCase> {
  /** The folder of its results. */
  name: string;
  title: string;
  /** How a person starts it, for the hints. */
  command: string;
  today: string[];
  cases: Case[];
  /** The most model calls that one run of the case makes. */
  calls(one: Case): number;
  promptHash?: string;
  /** Nothing in it is random, so one run is enough to show a regression. */
  deterministic?: true;
  /** Cases at once, 1 unless given. */
  atOnce?: number;
  /** Gets ready what the cases need. Not called when only a baseline is set. */
  open(): Promise<Opened<Case>>;
  /** The numbers of a batch as Markdown. The baseline holds the same cases, and is there when one was set. */
  summary(batch: Batch, baseline?: Batch): string;
}

/** For `parseArgs`, together with options of the measurement itself. */
export const EVAL_OPTIONS = {
  repeat: { type: "string" },
  group: { type: "string" },
  case: { type: "string" },
  "held-out": { type: "boolean" },
  "set-baseline": { type: "string" },
} as const;
export interface EvalOptions {
  repeat?: string;
  group?: string;
  case?: string;
  "held-out"?: boolean;
  "set-baseline"?: string;
}

export interface Place {
  /** The folder of the app. Baselines go to `evals`, runs to `.local/evals/runs`. */
  root: string;
  log?: (line: string) => void;
  now?: () => Date;
  git?: () => RunMeta["git"];
}

const listed = (value: string | undefined) => value?.split(",").map((one) => one.trim()).filter(Boolean);
const idOf = (at: Date) => at.toISOString().replace(/[:.]/g, "-");

function only(batch: Batch, ids: string[]): Batch {
  const scenarios = Object.fromEntries(Object.entries(batch.scenarios).filter(([id]) => ids.includes(id)));
  const chosen = Object.entries(scenarios).map(([id, { contentHash }]) => ({ id, contentHash }));
  return { ...batch, scenarios, meta: { ...batch.meta, scenarioIds: chosen.map(({ id }) => id), scenarioSetHash: setHash(chosen) } };
}

function headOf(evaluation: Pick<Evaluation, "title" | "command">, { id, meta, scenarios }: Batch): string {
  const all = Object.values(scenarios);
  const sum = (part: "runs" | "passed" | "notRun") => all.reduce((total, one) => total + one[part], 0);
  return [
    `# ${evaluation.title}: ${id}`,
    "",
    `Made by \`${evaluation.command}\`. Model ${meta.model}, ${all.length} cases, repeat ${meta.repeat}, day ${meta.today.join(", ")}, ${meta.promptHash ? `prompt ${meta.promptHash}, ` : ""}code ${meta.git.commit ?? "no git"}${meta.git.dirty ? " with local changes" : ""}.`,
    "",
    `${sum("passed")} of ${sum("runs")} runs passed.${sum("notRun") ? ` ${sum("notRun")} not run, because the model did not answer.` : ""}`,
  ].join("\n");
}

async function measure<Case extends EvalCase>(evaluation: Evaluation<Case>, chosen: Case[], repeat: number, narrowed: boolean, { play, model }: Opened<Case>, place: Required<Place>, addDetail: (id: string, detail: object) => Promise<void>): Promise<{ batch: Batch; broken: number }> {
  const { now, log } = place;
  const began = now();
  const scenarios: Record<string, BatchScenario> = Object.fromEntries(chosen.map(({ id, title, group, content }) => [id, { title, category: group, contentHash: hashText(stableJson(content)), runs: 0, passed: 0, notRun: 0, expectations: {} }]));
  const batch: Batch = {
    id: idOf(began), createdAt: began.toISOString(), status: "running", scenarios,
    meta: {
      git: place.git(), model, startedAt: began.toISOString(), repeat, today: evaluation.today,
      ...(evaluation.promptHash && { promptHash: evaluation.promptHash }),
      scenarioSetHash: setHash(Object.entries(scenarios).map(([id, { contentHash }]) => ({ id, contentHash }))),
      scenarioIds: chosen.map(({ id }) => id),
      ...(evaluation.deterministic && { deterministic: true }),
      ...(narrowed && { narrowed: true }),
    },
  };
  let broken = 0;
  const waiting = chosen.flatMap((one) => Array.from({ length: repeat }, (_, attempt) => ({ one, attempt })));
  const worker = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const { one, attempt } = next;
      const name = `${one.id}${repeat > 1 ? ` (${attempt + 1}/${repeat})` : ""}`;
      try {
        const { passed, checks, detail } = await play(one, attempt);
        tally(scenarios[one.id]!, { passed, checks });
        const bad = checks.filter(({ pass }) => !pass).map(({ expected, mark }) => (mark ? `${expected} (${mark})` : expected));
        log(`${passed ? "pass   " : "fail   "} ${name}${bad.length ? `  ${bad.join(", ")}` : ""}`);
        await addDetail(batch.id, { id: one.id, attempt, passed, checks, detail });
      } catch (error) {
        tally(scenarios[one.id]!, null);
        if (!(error instanceof NotRun)) broken += 1;
        log(`${error instanceof NotRun ? "not run" : "broken "} ${name}  ${error instanceof Error ? error.message : String(error)}`);
        await addDetail(batch.id, { id: one.id, attempt, error: String(error) });
      }
    }
  };
  await Promise.all(Array.from({ length: evaluation.atOnce ?? 1 }, worker));
  const finishedAt = now().toISOString();
  return { batch: { ...batch, status: "finished", finishedAt, meta: { ...batch.meta, finishedAt } }, broken };
}

/** One whole command. Gives the exit code: 1 after a regression, 2 when it could not measure. Its reports are in English, like the baselines. */
export const runEvaluation = <Case extends EvalCase>(evaluation: Evaluation<Case>, options: EvalOptions, place: Place): Promise<number> =>
  inLanguage("en", () => run(evaluation, options, { log: console.log, now: () => new Date(), git: gitState, ...place }));

async function run<Case extends EvalCase>(evaluation: Evaluation<Case>, options: EvalOptions, place: Required<Place>): Promise<number> {
  const { log } = place;
  const files = filesOf(place.root, evaluation.name);
  const refuse = (why: string) => { log(why); return 2; };

  const chosenRun = options["set-baseline"];
  if (chosenRun !== undefined) {
    const batch = await files.run(chosenRun);
    if (!batch) return refuse(`No run ${chosenRun}.`);
    if (batch.meta.narrowed) return refuse(`Run ${batch.id} has only some of the cases, so it cannot be the baseline.`);
    const missing = Object.values(batch.scenarios).filter(({ runs }) => !runs).length;
    log(`Baseline is now ${batch.id}, in ${await files.keepBaseline(batch, `${headOf(evaluation, batch)}\n\n${evaluation.summary(batch)}\n`)}.${missing ? ` ${missing} cases in it were not run, so nothing can be compared with them.` : ""}`);
    return 0;
  }

  const repeat = Number(options.repeat ?? 1);
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 20) return refuse("--repeat needs a whole number from 1 to 20.");
  const [groups, ids] = [listed(options.group), listed(options.case)];
  const known = { group: new Set(evaluation.cases.map(({ group }) => group)), case: new Set(evaluation.cases.map(({ id }) => id)) };
  const strange = [...(groups ?? []).filter((one) => !known.group.has(one)), ...(ids ?? []).filter((one) => !known.case.has(one))];
  if (strange.length) return refuse(`There is no ${strange.join(", ")}. Groups: ${[...known.group].join(", ")}. Cases: ${[...known.case].join(", ")}.`);
  const chosen = evaluation.cases.filter(({ id, group, heldOut = false }) => heldOut === !!options["held-out"] && (!groups || groups.includes(group)) && (!ids || ids.includes(id)));
  if (!chosen.length) return refuse("No case fits. A case that is held out needs --held-out, and the others are left out with it.");
  const narrowed = !!groups || !!ids || !!options["held-out"];

  const calls = repeat * chosen.reduce((sum, one) => sum + evaluation.calls(one), 0);
  log(`${evaluation.title}: ${chosen.length} of ${evaluation.cases.length} cases, repeat ${repeat}. ${calls ? `At most ${calls} calls of a model.` : "No model is called."}`);
  const opened = await evaluation.open();
  const { batch, broken } = await measure(evaluation, chosen, repeat, narrowed, opened, place, files.addDetail).finally(() => opened.close?.());

  const whole = await files.baseline();
  const baseline = whole && narrowed ? only(whole, batch.meta.scenarioIds) : whole;
  const comparison = baseline && compareBatches(baseline, batch);
  const report = [
    headOf(evaluation, batch),
    evaluation.summary(batch, baseline),
    ...(baseline && comparison ? [renderComparison(comparison, baseline, batch, "Comparison").replace(/^#/, "##")] : []),
  ].join("\n\n");
  const path = await files.saveRun(batch, `${report.trimEnd()}\n`);
  log(`\n${report.trimEnd()}\n\nSaved as ${path}.md and .json, each answer in .jsonl.`);
  if (!whole) log(`No baseline yet. ${narrowed ? "It needs a run of all cases." : `If this run is the reference: ${evaluation.command} --set-baseline ${batch.id}`}`);
  if (broken) return refuse(`${broken} runs broke in the program itself, not in the model. See the lines "broken" above.`);
  const regressions = comparison ? regressionCount(comparison) : 0;
  if (regressions) log(`${regressions} regression${regressions === 1 ? "" : "s"}.`);
  return regressions ? 1 : 0;
}
