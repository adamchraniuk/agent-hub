import type { GoldenRule } from "../../../shared/types.ts";
import type { SampleConversation } from "../quality/store.ts";
import { mapLimit, rulesFor } from "../quality/evaluator.ts";
import { buildRuleQuestion } from "../quality/judgePrompt.ts";
import type { RuleJudge } from "../quality/ruleJudge.ts";
import { chooseThreshold, splitOf, tally, type RuleRecord } from "./rulesScore.ts";
import type { RulesRunMeta } from "./rulesTypes.ts";

export type { RulesRunMeta } from "./rulesTypes.ts";

export const SWEEP = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
const BACKOFF_MS = [5_000, 15_000, 30_000];
const RETRYABLE = /^(rate_limited|provider_unavailable|http_429|http_503)$/;


export type RulesRun = { meta: RulesRunMeta; records: RuleRecord[] };

export type Hash = (value: unknown) => string;

export function ruleHashes(rules: GoldenRule[], hash: Hash): RulesRunMeta["ruleHashes"] {
  return Object.fromEntries(
    rules.map((rule) => [rule.id, { version: rule.version, hash: hash({ question: rule.question, examples: rule.examples ?? null }) }]),
  );
}

class PassStopped extends Error {}

export type PassOptions = {
  judge: RuleJudge;
  rules: GoldenRule[];
  samples: SampleConversation[];
  /** Filled by the judge's `onFailure`; read to tell a retryable failure from a final one. */
  failures: Map<string, string>;
  examples: boolean;
  repeat: number;
  concurrency: number;
  paceMs: number;
  log?: (line: string) => void;
  sleep?: (ms: number) => Promise<void>;
};

/** Asks every active rule about every sample conversation `repeat` times. */
export async function runPass(options: PassOptions): Promise<{ records: RuleRecord[]; planned: number; stoppedBecause?: string }> {
  const log = options.log ?? (() => {});
  const sleep = options.sleep ?? ((ms: number) => Bun.sleep(ms));
  const plan = [...options.samples]
    .sort((a, b) => a.conversation.id.localeCompare(b.conversation.id))
    .map((sample) => ({
      sample,
      rules: rulesFor(sample.conversation, options.rules).filter((rule) =>
        sample.labels.some((label) => label.ruleId === rule.id),
      ),
    }));
  const planned = plan.reduce((sum, item) => sum + item.rules.length, 0);
  const records: RuleRecord[] = [];

  async function askOnce(sample: SampleConversation, rule: GoldenRule) {
    const question = buildRuleQuestion(rule, sample.conversation, { examples: options.examples });
    for (let attempt = 0; ; attempt += 1) {
      options.failures.delete(question.id);
      const startedAt = performance.now();
      const answer = await options.judge.judge(question);
      const latencyMs = Math.round(performance.now() - startedAt);
      if (options.paceMs > 0) await sleep(options.paceMs);
      const failure = options.failures.get(question.id);
      if (answer !== null || !failure || !RETRYABLE.test(failure)) {
        return { answer, failure: answer === null ? (failure ?? "no_answer") : null, latencyMs };
      }
      const wait = BACKOFF_MS[attempt];
      if (wait === undefined) throw new PassStopped(`${failure} after ${BACKOFF_MS.length} retries`);
      log(`  ${sample.conversation.id} ${rule.id}: ${failure}, retrying in ${wait / 1000} s`);
      await sleep(wait);
    }
  }

  let stoppedBecause: string | undefined;
  try {
    for (const { sample, rules } of plan) {
      const batch = await mapLimit(rules, options.concurrency, async (rule): Promise<RuleRecord> => {
        const asked = [];
        for (let round = 0; round < options.repeat; round += 1) asked.push(await askOnce(sample, rule));
        const failures = asked.map((item) => item.failure);
        return {
          conversationId: sample.conversation.id,
          ruleId: rule.id,
          ruleVersion: rule.version,
          label: sample.labels.find((label) => label.ruleId === rule.id)!.label,
          answers: asked.map((item) => item.answer),
          ...(failures.some((failure) => failure !== null) ? { failures } : {}),
          latencyMs: asked.map((item) => item.latencyMs),
        };
      });
      records.push(...batch);
      const notJudged = batch.filter((record) => record.answers.every((answer) => answer === null)).length;
      log(`  ${sample.conversation.id}: ${batch.length} rules${notJudged ? `, ${notJudged} not judged` : ""}`);
    }
  } catch (error) {
    if (!(error instanceof PassStopped)) throw error;
    // A rate limit or an outage says nothing about the judge, so the pass stops and is reported as partial instead of filling up with "not judged".
    stoppedBecause = error.message;
    log(`  stopped: ${error.message}`);
  }
  return { records, planned, ...(stoppedBecause ? { stoppedBecause } : {}) };
}

export function sweepOf(records: RuleRecord[]) {
  const dev = records.filter((record) => splitOf(record.conversationId) === "dev");
  return {
    sweep: SWEEP.map((threshold) => ({ threshold, dev: tally(dev, threshold) })),
    chosenThreshold: chooseThreshold(dev, SWEEP),
  };
}
