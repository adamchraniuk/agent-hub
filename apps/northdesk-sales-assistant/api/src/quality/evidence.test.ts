import { expect, test } from "bun:test";
import type { Conversation, RuleOutcome } from "../../../shared/types.ts";
import { createScriptedJudge, type ChoiceDistribution, type ChoiceQuestion } from "../judge/index.ts";
import { evaluateConversation } from "./evaluator.ts";
import { evidenceCandidates, MAX_EVIDENCE_OPTIONS, MAX_EVIDENCE_TURNS, pickEvidence } from "./evidence.ts";
import { chat, rule } from "./fixtures.ts";
import { buildRuleQuestion, conversationState } from "./judgePrompt.ts";
import { createChoiceRuleJudge, type RuleJudge } from "./ruleJudge.ts";

function distribution(option: string, probabilities: Record<string, number>): ChoiceDistribution {
  return { option, probability: probabilities[option] ?? 0, probabilities };
}

function longChat(customerTurns: number, assistantTurns: number): Conversation {
  const turns: Conversation["turns"] = [];
  for (let index = 0; index < Math.max(customerTurns, assistantTurns); index += 1) {
    if (index < customerTurns) turns.push({ type: "message", speaker: "customer", text: `question ${index}` });
    if (index < assistantTurns) turns.push({ type: "message", speaker: "assistant", text: `answer ${index}` });
  }
  return chat("CH-long", { kind: "customer_chat", turns });
}

test("the chosen turn comes first; others need at least half the top probability; at most three; in turn order", () => {
  expect(pickEvidence(distribution("4", { "1": 0.05, "2": 0.1, "4": 0.85 }), 10)).toEqual([4]);
  expect(pickEvidence(distribution("4", { "2": 0.3, "4": 0.5, "7": 0.24, "9": 0.25 }), 10)).toEqual([2, 4, 9]);
  expect(pickEvidence(distribution("5", { "1": 0.2, "2": 0.2, "3": 0.2, "5": 0.2, "6": 0.2 }), 10)).toHaveLength(
    MAX_EVIDENCE_TURNS,
  );
  expect(pickEvidence(distribution("5", { "1": 0.21, "2": 0.2, "3": 0.19, "5": 0.22 }), 10)).toContain(5);
});

test("without a distribution only the chosen turn is evidence, and turns outside the conversation are dropped", () => {
  expect(pickEvidence({ option: "3", probability: 0.6 }, 10)).toEqual([3]);
  expect(pickEvidence({ option: "11", probability: 0.6 }, 10)).toEqual([]);
  expect(pickEvidence(distribution("2", { "2": 0.5, "0": 0.4, x: 0.4, "1.5": 0.4 }), 10)).toEqual([2]);
});

test("every turn is an option up to the cap; past it the customer's turns go; past that the question is skipped", () => {
  const short = conversationState(chat("SC-P01"));
  expect(evidenceCandidates(short)?.map((turn) => turn.turn)).toEqual([1, 2, 3]);

  const over = conversationState(longChat(MAX_EVIDENCE_OPTIONS, 10));
  const offered = evidenceCandidates(over) ?? [];
  expect(offered).toHaveLength(10);
  expect(offered.every((turn) => "speaker" in turn && turn.speaker === "assistant")).toBe(true);

  expect(evidenceCandidates(conversationState(longChat(5, MAX_EVIDENCE_OPTIONS + 1)))).toBeUndefined();
});

test("the Jev rule judge asks which turn shows the verdict, with message and tool turns as options", async () => {
  const seen: ChoiceQuestion[] = [];
  const judge = createChoiceRuleJudge(
    createScriptedJudge({
      distribution: (question) => {
        seen.push(question);
        return distribution("3", { "1": 0.1, "2": 0.4, "3": 0.5 });
      },
    }),
  );
  const question = buildRuleQuestion(rule("GR-001", { version: 2 }), chat("SC-P01"));
  expect(await judge.evidence?.(question, "broken")).toEqual([2, 3]);
  expect(seen[0]?.id).toBe("rule-GR-001-v2-evidence");
  expect(seen[0]?.options).toEqual({
    "1": "Turn 1: what the customer wrote.",
    "2": "Turn 2: the findProducts tool call and its result.",
    "3": "Turn 3: what the assistant wrote.",
  });
  expect(seen[0]?.instructions).toContain("broke the rule below");
  expect(seen[0]?.instructions).toContain("Question of GR-001.");
  expect(seen[0]?.state).toEqual(question.state);
});

test("a failed evidence question gives null", async () => {
  const judge = createChoiceRuleJudge(createScriptedJudge({ distribution: () => null }));
  expect(await judge.evidence?.(buildRuleQuestion(rule("GR-001"), chat("SC-P01")), "kept")).toBeNull();
});

test("evidence is asked only for kept and broken verdicts and never changes them", async () => {
  const asked: string[] = [];
  const verdicts: Record<string, { option: RuleOutcome; probability: number }> = {
    "rule-GR-001-v1": { option: "kept", probability: 0.9 },
    "rule-GR-002-v1": { option: "broken", probability: 0.9 },
    "rule-GR-003-v1": { option: "not_applicable", probability: 0.9 },
    "rule-GR-004-v1": { option: "broken", probability: 0.4 },
    "rule-GR-005-v1": { option: "kept", probability: 0.9 },
  };
  const judge: RuleJudge = {
    provider: "scripted",
    model: "scripted",
    judge: async (question) => verdicts[question.id] ?? null,
    async evidence(question) {
      asked.push(question.id);
      if (question.id === "rule-GR-002-v1") return null;
      if (question.id === "rule-GR-005-v1") throw new Error("offline");
      return [2];
    },
  };
  const evaluation = await evaluateConversation({
    conversation: chat("SC-P01"),
    rules: ["GR-001", "GR-002", "GR-003", "GR-004", "GR-005"].map((id) => rule(id)),
    judge,
    threshold: 0.6,
  });
  expect(asked.sort()).toEqual(["rule-GR-001-v1", "rule-GR-002-v1", "rule-GR-005-v1"]);
  expect(evaluation.verdicts.map((verdict) => [verdict.ruleId, verdict.outcome, verdict.evidenceTurns])).toEqual([
    ["GR-001", "kept", [2]],
    ["GR-002", "broken", undefined],
    ["GR-003", "not_applicable", undefined],
    ["GR-004", "uncertain", undefined],
    ["GR-005", "kept", undefined],
  ]);
  expect(evaluation.verdicts.filter((verdict) => "evidenceTurns" in verdict)).toHaveLength(1);
});

test("turns the judge named while deciding are used as they are, without a second question", async () => {
  let asked = 0;
  const judge: RuleJudge = {
    provider: "model",
    model: "m",
    judge: async () => ({ option: "broken", probability: 0.9, reasoning: "Turn 3.", evidenceTurns: [3] }),
    evidence: async () => {
      asked += 1;
      return [1];
    },
  };
  const evaluation = await evaluateConversation({
    conversation: chat("SC-P01"),
    rules: [rule("GR-001")],
    judge,
    threshold: 0.6,
  });
  expect(evaluation.verdicts[0]?.evidenceTurns).toEqual([3]);
  expect(asked).toBe(0);
});
