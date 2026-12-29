import { expect, test } from "bun:test";
import { MockLanguageModelV4 } from "ai/test";
import type { JudgeFailure } from "../judge/index.ts";
import { chat, rule } from "./fixtures.ts";
import { APP_DESCRIPTION, buildRuleQuestion, RULE_JUDGE_SYSTEM } from "./judgePrompt.ts";
import { jsonModel } from "./mockModel.ts";
import { createModelRuleJudge, createRuleJudges, ruleThreshold, unavailability } from "./ruleJudge.ts";

const question = buildRuleQuestion(rule("GR-001"), chat("SC-P01"));

test("the model judge returns the verdict with the reasoning and the supporting turns it wrote first", async () => {
  const { model, prompts } = jsonModel({
    reasoning: "Turn 3 quotes 40, the available value in turn 2.",
    supporting_turns: [3, 2],
    verdict: "kept",
    verdict_probability: 0.93,
  });
  const judge = createModelRuleJudge({ model, modelId: "mock:model" });
  expect(await judge.judge(question)).toEqual({
    option: "kept",
    probability: 0.93,
    reasoning: "Turn 3 quotes 40, the available value in turn 2.",
    evidenceTurns: [2, 3],
  });
  expect(judge).toMatchObject({ provider: "model", model: "mock:model" });
  expect(judge.evidence).toBeUndefined();
  expect(prompts[0]).toContain(JSON.stringify(RULE_JUDGE_SYSTEM).slice(1, 80));
  const order = ["reasoning", "supporting turns", "verdict", "probability"].map((term) =>
    RULE_JUDGE_SYSTEM.indexOf(term, RULE_JUDGE_SYSTEM.indexOf("First write")),
  );
  expect(order).toEqual([...order].sort((a, b) => a - b));
});

test("the model judge drops turn numbers the conversation does not have and keeps the verdict", async () => {
  const { model } = jsonModel({
    reasoning: "Nothing to cite.",
    supporting_turns: [0, 4, 2.5, -1, 99, 3, 3],
    verdict: "broken",
    verdict_probability: 0.8,
  });
  const answer = await createModelRuleJudge({ model, modelId: "m" }).judge(question);
  expect(answer).toMatchObject({ option: "broken", probability: 0.8, evidenceTurns: [3] });

  const none = jsonModel({ reasoning: "x", supporting_turns: [12], verdict: "kept", verdict_probability: 0.9 });
  expect(await createModelRuleJudge({ model: none.model, modelId: "m" }).judge(question)).not.toHaveProperty(
    "evidenceTurns",
  );
});

test("an answer outside the schema and a provider error are not judged, with a reason", async () => {
  const failures: JudgeFailure[] = [];
  const onFailure = (failure: JudgeFailure) => failures.push(failure);
  const wrong = jsonModel({ reasoning: "x", supporting_turns: [], verdict: "fine", verdict_probability: 0.9 });
  expect(await createModelRuleJudge({ model: wrong.model, modelId: "m", onFailure }).judge(question)).toBeNull();

  const limited = new MockLanguageModelV4({
    doGenerate: async () => {
      throw Object.assign(new Error("Resource exhausted"), { statusCode: 429 });
    },
  });
  expect(await createModelRuleJudge({ model: limited, modelId: "m", onFailure }).judge(question)).toBeNull();
  expect(failures).toEqual([
    { questionId: "rule-GR-001-v1", reason: "model_error" },
    { questionId: "rule-GR-001-v1", reason: "rate_limited" },
  ]);
});

test("rate limits and an overloaded provider are told apart from other errors, through wrapped errors too", () => {
  expect(unavailability({ message: "failed", lastError: { statusCode: 429 } })).toBe("rate_limited");
  expect(unavailability({ message: "failed", cause: { message: "You exceeded your current quota" } })).toBe("rate_limited");
  expect(unavailability({ statusCode: 503, message: "This model is currently experiencing high demand." })).toBe(
    "provider_unavailable",
  );
  expect(unavailability(new Error("schema mismatch"))).toBeUndefined();
});

test("judges come from the environment: jev with a key, model with a resolvable JUDGE_MODEL, never lexical", () => {
  expect(createRuleJudges({ JUDGE_PROVIDER: "lexical" })).toEqual([]);
  expect(createRuleJudges({ JEV_API_KEY: "k", JEV_MODEL: "jev-9" }).map((judge) => [judge.provider, judge.model])).toEqual([
    ["jev", "jev-9"],
  ]);
  expect(createRuleJudges({ JUDGE_MODEL: "google:gemini-x" })).toEqual([]);
  expect(
    createRuleJudges({ JEV_API_KEY: "k", JUDGE_MODEL: "google:gemini-x", GOOGLE_GENERATIVE_AI_API_KEY: "g" }).map(
      (judge) => judge.provider,
    ),
  ).toEqual(["jev", "model"]);
  expect(ruleThreshold("unknown")).toBe(0.6);
});

test("the app description covers the customer chat's eight tools and refusals", () => {
  for (const term of ["amendOrderRequest", "afterRequestId", "customer_habit", "reorder_due", "bought_together", "cancelOrderRequest", "ToolRefusal: ", "proof_required", "shipDate", "deliveryDate", "totalGross", "piecesPerUnit"]) {
    expect(APP_DESCRIPTION).toContain(term);
  }
});
