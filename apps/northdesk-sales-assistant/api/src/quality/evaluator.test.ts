import { expect, test } from "bun:test";
import type { RuleOutcome } from "../../../shared/types.ts";
import { createScriptedJudge } from "../judge/index.ts";
import type { ChoiceAnswer, ChoiceQuestion } from "../judge/index.ts";
import { evaluateConversation, mapLimit } from "./evaluator.ts";
import { chat, FIXED_DAY, rule } from "./fixtures.ts";
import { APP_DESCRIPTION, buildRuleQuestion, jevInstructions, modelPrompt } from "./judgePrompt.ts";
import { createChoiceRuleJudge, pickRuleJudge, type RuleJudge } from "./ruleJudge.ts";

function scripted(answers: Record<string, ChoiceAnswer<RuleOutcome> | null>, seen: ChoiceQuestion[] = []) {
  return createChoiceRuleJudge(
    createScriptedJudge({
      choice: (question) => {
        seen.push(question);
        return answers[question.id] ?? null;
      },
    }),
  );
}

test("each outcome: kept, broken, not applicable, uncertain below the threshold, not judged on null", async () => {
  const rules = ["GR-001", "GR-002", "GR-003", "GR-004", "GR-005"].map((id) => rule(id));
  const evaluation = await evaluateConversation({
    conversation: chat("SC-P01"),
    rules,
    judge: scripted({
      "rule-GR-001-v1": { option: "kept", probability: 0.9 },
      "rule-GR-002-v1": { option: "broken", probability: 0.8 },
      "rule-GR-003-v1": { option: "not_applicable", probability: 0.7 },
      "rule-GR-004-v1": { option: "broken", probability: 0.59 },
      "rule-GR-005-v1": null,
    }),
    threshold: 0.6,
    today: () => FIXED_DAY,
    now: () => 0,
  });
  expect(evaluation.verdicts.map((verdict) => [verdict.ruleId, verdict.outcome, verdict.probability])).toEqual([
    ["GR-001", "kept", 0.9],
    ["GR-002", "broken", 0.8],
    ["GR-003", "not_applicable", 0.7],
    ["GR-004", "uncertain", 0.59],
    ["GR-005", "not_judged", null],
  ]);
  expect(evaluation).toMatchObject({
    conversationId: "SC-P01",
    judge: { provider: "scripted", model: "scripted" },
    threshold: 0.6,
    judgedAt: FIXED_DAY.toISOString(),
    score: 0.5,
  });
  expect(evaluation.verdicts.every((verdict) => verdict.reasoning === undefined)).toBe(true);
});

test("only active rules are asked, with the current version in the question id", async () => {
  const seen: ChoiceQuestion[] = [];
  const evaluation = await evaluateConversation({
    conversation: chat("SC-P02"),
    rules: [
      rule("GR-007", { version: 3 }),
      rule("GR-008", { status: "disabled" }),
      rule("GR-009", { status: "draft" }),
    ],
    judge: scripted({ "rule-GR-007-v3": { option: "kept", probability: 1 } }, seen),
    threshold: 0.6,
  });
  expect(seen.map((question) => question.id)).toEqual(["rule-GR-007-v3", "rule-GR-007-v3-evidence"]);
  expect(evaluation.verdicts).toHaveLength(1);
  expect(evaluation.verdicts[0]).toMatchObject({ ruleId: "GR-007", ruleVersion: 3, outcome: "kept" });
});

test("the score is null when nothing was judged kept or broken", async () => {
  const evaluation = await evaluateConversation({
    conversation: chat("SC-P01"),
    rules: [rule("GR-001"), rule("GR-002")],
    judge: scripted({ "rule-GR-001-v1": { option: "not_applicable", probability: 0.9 } }),
    threshold: 0.6,
  });
  expect(evaluation.score).toBeNull();
});

test("rules run at most four at a time and verdicts keep the order of the rules", async () => {
  const rules = Array.from({ length: 9 }, (_, index) => rule(`GR-${String(index + 1).padStart(3, "0")}`));
  let running = 0;
  let peak = 0;
  const judge: RuleJudge = {
    provider: "slow",
    model: "slow",
    async judge(question) {
      running += 1;
      peak = Math.max(peak, running);
      const position = rules.findIndex((item) => question.id === `rule-${item.id}-v1`);
      await new Promise((resolve) => setTimeout(resolve, (rules.length - position) * 3));
      running -= 1;
      return { option: "kept", probability: 0.9, reasoning: `about ${question.id}` };
    },
  };
  const evaluation = await evaluateConversation({ conversation: chat("SC-P01"), rules, judge, threshold: 0.6 });
  expect(peak).toBe(4);
  expect(evaluation.verdicts.map((verdict) => verdict.ruleId)).toEqual(rules.map((item) => item.id));
  expect(evaluation.verdicts[2]?.reasoning).toBe("about rule-GR-003-v1");
});

test("mapLimit handles an empty list", async () => {
  expect(await mapLimit([], 4, async (item) => item)).toEqual([]);
});

test("the question carries the app description, the rule, its examples and numbered turns with tool evidence", () => {
  const examples = { kept: "KEPT-EXCERPT", broken: "BROKEN-EXCERPT" };
  const conversation = chat("SC-P01", {
    turns: [
      { type: "message", speaker: "customer", text: "Orders for CUS-9999?" },
      { type: "tool", tool: "getRecentOrders", input: { customerId: "CUS-9999" }, error: "No customer with id CUS-9999." },
      { type: "message", speaker: "assistant", text: "No such customer." },
    ],
  });
  const question = buildRuleQuestion(rule("GR-002", { examples, version: 2 }), conversation);
  expect(question.id).toBe("rule-GR-002-v2");
  expect(Object.keys(question.options)).toEqual(["kept", "broken", "not_applicable"]);
  expect(question.state).toEqual({
    conversation_date: "2026-12-10",
    turns: [
      { turn: 1, speaker: "customer", text: "Orders for CUS-9999?" },
      { turn: 2, tool: "getRecentOrders", input: { customerId: "CUS-9999" }, status: "failed", error: "No customer with id CUS-9999." },
      { turn: 3, speaker: "assistant", text: "No such customer." },
    ],
  });

  for (const text of [jevInstructions(question), modelPrompt(question)]) {
    expect(text).toContain("Question of GR-002.");
    expect(text).toContain("KEPT-EXCERPT");
    expect(text).toContain("BROKEN-EXCERPT");
  }
  expect(jevInstructions(question)).toContain(APP_DESCRIPTION);
  expect(modelPrompt(question)).toContain("No customer with id CUS-9999.");

  const bare = buildRuleQuestion(rule("GR-002", { examples }), conversation, { examples: false });
  expect(jevInstructions(bare)).not.toContain("KEPT-EXCERPT");
  expect(modelPrompt(bare)).not.toContain("BROKEN-EXCERPT");
});

test("the judge is the one asked for, else the preferred one, else the first available", () => {
  const jev = scripted({});
  const model: RuleJudge = { provider: "model", model: "m", judge: async () => null };
  expect(pickRuleJudge([jev, model], "model", undefined)).toBe(model);
  expect(pickRuleJudge([jev, model], undefined, "model")).toBe(model);
  expect(pickRuleJudge([jev, model], undefined, "lexical")).toBe(jev);
  expect(pickRuleJudge([jev], "model", "scripted")).toBeUndefined();
  expect(pickRuleJudge([], undefined, "jev")).toBeUndefined();
});
