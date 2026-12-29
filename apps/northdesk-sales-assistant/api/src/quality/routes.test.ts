import { expect, spyOn, test } from "bun:test";
import type {
  AgreementRow,
  ConversationDetail,
  ConversationSummary,
  Evaluation,
  GoldenRule,
  Page,
  QualityConfig,
  RuleLabel,
  RuleOutcome,
} from "../../../shared/types.ts";
import { createScriptedJudge, type ChoiceAnswer } from "../judge/index.ts";
import { chat, customerChat, FIXED_DAY, seed } from "./fixtures.ts";
import { jsonModel } from "./mockModel.ts";
import { createChoiceRuleJudge, ruleThreshold, type RuleJudge } from "./ruleJudge.ts";
import { stored } from "../core/stored.ts";
import { createMemoryQualityStore, type QualityStore } from "./store.ts";
import { QUALITY_STORE, RULE_JUDGES } from "./tokens.ts";
import type { LanguageModel } from "ai";
import { CHAT_MODEL, CLOCK, ENV } from "../core/tokens.ts";
import { openApp, type Overrides, scripted as scriptedChat } from "../testing/app.ts";

function scripted(provider: string, answers: Record<string, ChoiceAnswer<RuleOutcome> | null>): RuleJudge {
  const inner = createChoiceRuleJudge(createScriptedJudge({ choice: (question) => answers[question.id] ?? null }));
  return { provider, model: `${provider}-model`, judge: inner.judge };
}

type Deps = { store: QualityStore; judges: RuleJudge[]; suggestionModel?: LanguageModel; preferredProvider?: string };

function open(overrides: Partial<Deps> = {}) {
  let tick = 0;
  const today = () => new Date(FIXED_DAY.getTime() + (tick += 1) * 1000);
  const deps: Deps = {
    store: stored(createMemoryQualityStore(seed(), today)),
    judges: [
      scripted("jev", {
        "rule-GR-001-v1": { option: "kept", probability: 0.9 },
        "rule-GR-002-v1": { option: "kept", probability: 0.9 },
      }),
      scripted("model", { "rule-GR-001-v1": { option: "broken", probability: 0.9 } }),
    ],
    ...overrides,
  };
  const values: Overrides = new Map<symbol, unknown>([
    [QUALITY_STORE, deps.store],
    [RULE_JUDGES, deps.judges],
    [CLOCK, today],
    [ENV, { JUDGE_PROVIDER: deps.preferredProvider }],
  ]);
  if (deps.suggestionModel) values.set(CHAT_MODEL, scriptedChat(deps.suggestionModel));
  const app = openApp(values, [], "en");
  const send = async <Body = unknown>(method: "GET" | "POST", path: string, body?: unknown) =>
    (await app).send<Body>(method, `quality/${path}`, body);
  return { deps, send };
}

test("config lists the available judges and whether suggestions can run", async () => {
  const { send } = open();
  expect((await send<QualityConfig>("GET", "config")).body).toEqual({
    judges: [
      { provider: "jev", model: "jev-model" },
      { provider: "model", model: "model-model" },
    ],
    suggestionsAvailable: false,
  });
  const withModel = open({ suggestionModel: jsonModel({ rules: [] }).model });
  expect((await withModel.send<QualityConfig>("GET", "config")).body.suggestionsAvailable).toBe(true);
});

test("rules: create, update with versioning, examples, discard only drafts", async () => {
  const { send, deps } = open();
  expect((await send<GoldenRule[]>("GET", "rules")).body).toHaveLength(4);

  const created = await send<GoldenRule>("POST", "rules", {
    title: " Read back ",
    statement: "Read the order back.",
    question: "Kept: read back. Broken: not. Not applicable: no order.",
    examples: { kept: "k", broken: "b" },
  });
  expect(created.status).toBe(200);
  expect(created.body).toMatchObject({
    kind: "customer_chat",
    title: "Read back",
    status: "active",
    origin: "manual",
    version: 1,
    examples: { kept: "k", broken: "b" },
  });
  const id = created.body.id;

  const retitled = await send<GoldenRule>("POST", `rules/${id}`, { title: "Read it back", status: "disabled" });
  expect(retitled.body).toMatchObject({ title: "Read it back", status: "disabled", version: 1 });
  expect(retitled.body.updatedAt).not.toBe(created.body.updatedAt);

  expect((await send<GoldenRule>("POST", `rules/${id}`, { question: "Reworded?" })).body.version).toBe(2);
  expect((await send<GoldenRule>("POST", `rules/${id}`, { examples: { kept: "k2", broken: "b" } })).body.version).toBe(3);
  const cleared = await send<GoldenRule>("POST", `rules/${id}`, { examples: { kept: "", broken: "" } });
  expect(cleared.body.version).toBe(4);
  expect(cleared.body.examples).toBeUndefined();

  expect((await send("POST", `rules/${id}`, { examples: { kept: "only one", broken: "" } })).status).toBe(400);
  expect((await send("POST", "rules", { kind: "customer_chat", title: "", statement: "s", question: "q" })).status).toBe(400);
  expect((await send("POST", "rules", { kind: "email", title: "t", statement: "s", question: "q" })).status).toBe(400);
  expect((await send("POST", "rules/GR-404", { title: "x" })).status).toBe(404);

  expect(await send("POST", `rules/${id}/discard`, {})).toMatchObject({ status: 409 });
  expect((await send("POST", "rules/GR-404/discard", {})).status).toBe(404);
  const draft = await deps.store.createRule({ kind: "customer_chat", title: "D", statement: "S", question: "Q", status: "draft" });
  expect(await send("POST", `rules/${draft.id}/discard`, {})).toEqual({ status: 200, body: { ok: true } });
  expect(await deps.store.getRule(draft.id)).toBeUndefined();
});

test("conversations are listed newest first with label counts, and a detail has the labels in effect", async () => {
  const { send } = open();
  const list = (await send<Page<ConversationSummary>>("GET", "conversations")).body.items;
  expect(list.map((item) => [item.id, item.turns, item.labels, item.latestEvaluation])).toEqual([
    ["SC-P02", 3, 0, undefined],
    ["SC-P01", 3, 2, undefined],
  ]);
  const ofSource = async (source: string) => (await send<Page<ConversationSummary>>("GET", `conversations?source=${source}`)).body.items.length;
  expect([await ofSource("sample"), await ofSource("chat")]).toEqual([2, 0]);
  for (const query of ["after=x", "source=x"]) expect((await send("GET", `conversations?${query}`)).status).toBe(400);
  const detail = (await send<ConversationDetail>("GET", "conversations/SC-P01")).body;
  expect(detail.conversation.id).toBe("SC-P01");
  expect(detail.evaluations).toEqual([]);
  expect(detail.labels.map((label) => label.source)).toEqual(["by_construction", "by_construction"]);
  expect((await send("GET", "conversations/SC-404")).status).toBe(404);
});

test("evaluate uses the requested judge, else the preferred one, else the first, and stores the result", async () => {
  const { send } = open({ preferredProvider: "lexical" });
  const first = await send<Evaluation>("POST", "conversations/SC-P01/evaluate", {});
  expect(first.status).toBe(200);
  expect(first.body).toMatchObject({ id: "EV-0001", judge: { provider: "jev" }, threshold: ruleThreshold("jev"), score: 1 });
  expect(first.body.verdicts.map((verdict) => [verdict.ruleId, verdict.outcome])).toEqual([
    ["GR-001", "kept"],
    ["GR-002", "kept"],
  ]);

  const second = await send<Evaluation>("POST", "conversations/SC-P01/evaluate", { provider: "model" });
  expect(second.body.verdicts.map((verdict) => verdict.outcome)).toEqual(["broken", "not_judged"]);
  expect(second.body.score).toBe(0);

  const detail = (await send<ConversationDetail>("GET", "conversations/SC-P01")).body;
  expect(detail.evaluations.map((evaluation) => evaluation.id)).toEqual(["EV-0001", "EV-0002"]);
  const summary = (await send<Page<ConversationSummary>>("GET", "conversations")).body.items.find((item) => item.id === "SC-P01");
  expect(summary?.latestEvaluation).toMatchObject({ id: "EV-0002", judge: { provider: "model" }, score: 0, broken: 1 });

  const preferred = open({ preferredProvider: "model" });
  expect((await preferred.send<Evaluation>("POST", "conversations/SC-P01/evaluate", {})).body.judge.provider).toBe("model");
});

test("evaluate fails clearly: no judge 503, unknown judge 400, unknown conversation 404, no active rule 409", async () => {
  const none = open({ judges: [] });
  const unavailable = await none.send<{ error: string }>("POST", "conversations/SC-P01/evaluate", {});
  expect(unavailable.status).toBe(503);
  expect(unavailable.body.error).toContain("JEV_API_KEY");

  const { send, deps } = open();
  expect((await send("POST", "conversations/SC-P01/evaluate", { provider: "lexical" })).status).toBe(400);
  expect((await send("POST", "conversations/SC-404/evaluate", {})).status).toBe(404);
  await deps.store.updateRule("GR-001", { status: "disabled" });
  await deps.store.updateRule("GR-002", { status: "disabled" });
  const noRule = await send<{ error: string }>("POST", "conversations/SC-P02/evaluate", {});
  expect(noRule).toEqual({ status: 409, body: { error: "There are no active golden rules." } });
});

test("labels: set, replace, clear back to by-construction, and agreement follows", async () => {
  const { send } = open();
  await send("POST", "conversations/SC-P01/evaluate", {});
  const before = (await send<AgreementRow[]>("GET", "agreement")).body;
  expect(before).toEqual([
    { judge: { provider: "jev", model: "jev-model" }, ruleId: "GR-001", ruleVersion: 1, compared: 1, agreed: 1, undecided: 0 },
    { judge: { provider: "jev", model: "jev-model" }, ruleId: "GR-002", ruleVersion: 1, compared: 1, agreed: 0, undecided: 0 },
  ]);

  const set = await send<{ label: RuleLabel | null }>("POST", "conversations/SC-P01/labels", { ruleId: "GR-002", label: "kept" });
  expect(set.body.label).toMatchObject({ label: "kept", source: "reviewer", ruleVersion: 1 });
  expect((await send<AgreementRow[]>("GET", "agreement")).body[1]).toMatchObject({ compared: 1, agreed: 1 });

  const cleared = await send<{ label: RuleLabel | null }>("POST", "conversations/SC-P01/labels", { ruleId: "GR-002", label: null });
  expect(cleared.body.label).toMatchObject({ label: "broken", source: "by_construction" });
  expect((await send<AgreementRow[]>("GET", "agreement")).body).toEqual(before);

  expect((await send("POST", "conversations/SC-P01/labels", { ruleId: "GR-404", label: "kept" })).status).toBe(404);
  expect((await send("POST", "conversations/SC-P01/labels", { ruleId: "GR-001", label: "fine" })).status).toBe(400);
  expect((await send("POST", "conversations/SC-404/labels", { ruleId: "GR-001", label: "kept" })).status).toBe(404);
});

test("agreement leaves out a rule whose wording changed after the labels were given", async () => {
  const { send, deps } = open();
  await send("POST", "conversations/SC-P01/evaluate", {});
  await deps.store.updateRule("GR-001", { question: "Reworded?" });
  expect((await send<AgreementRow[]>("GET", "agreement")).body.map((row) => row.ruleId)).toEqual(["GR-002"]);
});

test("mark sets, replaces and clears the reviewer's impression", async () => {
  const { send } = open();
  const marked = await send<ConversationSummary>("POST", "conversations/SC-P01/mark", { value: "bad", note: " wrong figure " });
  expect(marked.body).toMatchObject({ id: "SC-P01", mark: { value: "bad", note: "wrong figure" }, labels: 2 });
  expect((await send<ConversationSummary>("POST", "conversations/SC-P01/mark", { value: "good" })).body.mark).toEqual({ value: "good" });
  expect((await send<ConversationSummary>("POST", "conversations/SC-P01/mark", { value: null })).body.mark).toBeUndefined();
  expect((await send("POST", "conversations/SC-P01/mark", { value: "meh" })).status).toBe(400);
});

test("suggestions: 503 without a model, 409 with nothing marked, drafts stored otherwise, 502 when the model fails", async () => {
  expect((await open().send("POST", "suggestions", { kind: "customer_chat" })).status).toBe(503);

  const answer = {
    rules: [
      {
        title: "Name the unit",
        statement: "Say the unit of every quantity.",
        question: "Kept: unit given. Broken: unit missing. Not applicable: no quantity.",
        rationale: "Marked bad for a missing unit.",
        conversationIds: ["SC-P01"],
      },
      {
        title: "From elsewhere",
        statement: "Cites a conversation that was not given.",
        question: "Kept. Broken. Not applicable.",
        rationale: "r",
        conversationIds: ["SC-P02"],
      },
    ],
  };
  const { send, deps } = open({ suggestionModel: jsonModel(answer).model });
  const empty = await send<{ error: string }>("POST", "suggestions", { kind: "customer_chat" });
  expect(empty.status).toBe(409);
  expect(empty.body.error).toContain("Mark at least one");

  await deps.store.saveConversation(chat("CH-1", { source: "chat" }));
  await send("POST", "conversations/SC-P01/mark", { value: "bad", note: "no unit" });
  const drafts = await send<GoldenRule[]>("POST", "suggestions", { kind: "customer_chat" });
  expect(drafts.status).toBe(200);
  expect(drafts.body).toHaveLength(1);
  expect(drafts.body[0]).toMatchObject({
    id: "GR-008",
    kind: "customer_chat",
    status: "draft",
    origin: "suggested",
    version: 1,
    suggestion: { rationale: "Marked bad for a missing unit.", conversationIds: ["SC-P01"] },
  });
  expect((await deps.store.getRule("GR-008"))?.status).toBe("draft");
  expect((await send<GoldenRule[]>("POST", "suggestions", { kind: "customer_chat" })).body).toEqual([]);

  const warn = spyOn(console, "warn").mockImplementation(() => {});
  const failing = open({
    suggestionModel: jsonModel(() => {
      throw new Error("provider down");
    }).model,
  });
  await failing.send("POST", "conversations/SC-P01/mark", { value: "good" });
  expect((await failing.send("POST", "suggestions", { kind: "customer_chat" })).status).toBe(502);
  expect(warn.mock.calls).toEqual([["rule suggestion failed: Error"]]);
  warn.mockRestore();
});

test("a recorded chat: a new rule, a label and an evaluation, with evidence turns stored and returned", async () => {
  const jev = createChoiceRuleJudge(
    createScriptedJudge({
      choice: (question) => (question.id === "rule-GR-008-v1" ? { option: "broken", probability: 0.9 } : null),
      distribution: (question) =>
        question.id === "rule-GR-008-v1-evidence"
          ? { option: "3", probability: 0.6, probabilities: { "1": 0.05, "2": 0.35, "3": 0.6 } }
          : null,
    }),
  );
  const { send, deps } = open({ judges: [jev] });
  await deps.store.saveConversation(customerChat("CH-c1", { source: "chat" }));

  await deps.store.updateRule("GR-001", { status: "disabled" });
  await deps.store.updateRule("GR-002", { status: "disabled" });

  const created = await send<GoldenRule>("POST", "rules", {
    kind: "customer_chat",
    title: "Partial stock",
    statement: "Say what ships now and what later.",
    question: "Kept: both said. Broken: not. Not applicable: stock covers it.",
  });
  expect(created.body).toMatchObject({ id: "GR-008", kind: "customer_chat" });
  expect((await send("POST", "conversations/CH-c1/labels", { ruleId: "GR-008", label: "broken" })).status).toBe(200);

  const evaluation = await send<Evaluation>("POST", "conversations/CH-c1/evaluate", {});
  expect(evaluation.body.verdicts).toEqual([
    { ruleId: "GR-008", ruleVersion: 1, outcome: "broken", probability: 0.9, evidenceTurns: [2, 3], latencyMs: expect.any(Number) },
  ]);
  const detail = (await send<ConversationDetail>("GET", "conversations/CH-c1")).body;
  expect(detail.conversation.kind).toBe("customer_chat");
  expect(detail.evaluations[0]?.verdicts[0]?.evidenceTurns).toEqual([2, 3]);
  expect(detail.labels).toMatchObject([{ ruleId: "GR-008", label: "broken", source: "reviewer" }]);
  expect((await send<Page<ConversationSummary>>("GET", "conversations")).body.items.find((item) => item.id === "CH-c1")).toMatchObject({
    kind: "customer_chat",
    latestEvaluation: { broken: 1 },
  });
});

test("a failed evidence question leaves the verdict and stores no evidence", async () => {
  const jev = createChoiceRuleJudge(
    createScriptedJudge({ choice: () => ({ option: "kept", probability: 0.9 }), distribution: () => null }),
  );
  const { send } = open({ judges: [jev] });
  const evaluation = await send<Evaluation>("POST", "conversations/SC-P01/evaluate", {});
  expect(evaluation.body.verdicts.map((verdict) => [verdict.outcome, "evidenceTurns" in verdict])).toEqual([
    ["kept", false],
    ["kept", false],
  ]);
});

test("an unknown quality route answers 404", async () => {
  const { send } = open();
  expect(await send("GET", "nothing")).toEqual({ status: 404, body: { error: "Cannot GET /api/quality/nothing" } });
});
