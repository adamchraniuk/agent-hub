import { expect, test } from "bun:test";
import type { Evaluation, RuleLabel } from "../../../shared/types.ts";
import { customerChat, FIXED_DAY, rule } from "./fixtures.ts";
import { CUSTOMER_CHATS_ONLY, toCustomerChatsOnly } from "./migrate.ts";
import { createMemoryQualityStore, type QualitySnapshot } from "./store.ts";

const label = (conversationId: string, ruleId: string, source: RuleLabel["source"]): RuleLabel => ({
  conversationId,
  ruleId,
  ruleVersion: 1,
  label: "kept",
  source,
  labelledAt: FIXED_DAY.toISOString(),
});

const evaluation = (id: string, conversationId: string, ruleIds: string[]): Evaluation => ({
  id,
  conversationId,
  judge: { provider: "jev", model: "jev-1.14.0" },
  threshold: 0.5,
  judgedAt: FIXED_DAY.toISOString(),
  verdicts: ruleIds.map((ruleId, index) => ({
    ruleId,
    ruleVersion: 1,
    outcome: index === 0 ? "broken" : "kept",
    probability: 0.9,
    latencyMs: 1,
  })),
  score: 0,
});

/** A workspace as Quality saved it while it also held phone calls and chats with the rep-facing assistant. */
function savedBeforeCustomerChatsOnly(): QualitySnapshot {
  // The kinds no longer exist in the types; a saved workspace still has them.
  const old = { kind: "agent_chat" } as unknown as { kind: "customer_chat" };
  const call = { kind: "customer_call" } as unknown as { kind: "customer_chat" };
  return {
    rules: [
      rule("GR-001", old),
      rule("GR-007", call),
      rule("GR-019"),
      rule("GR-036", { ...old, title: "Made in the app", status: "active" }),
    ],
    conversations: [
      customerChat("SC-A01", { ...old }),
      customerChat("SC-C01", { ...call }),
      customerChat("LC-1", { ...call, source: "live_call" as never }),
      customerChat("SC-P01"),
      customerChat("CH-new", { source: "chat" }),
      customerChat("CH-old", {
        ...old,
        source: "chat",
        turns: [
          { type: "message", speaker: "rep" as never, text: "Do we have A4 paper?" },
          { type: "tool", tool: "checkStock", input: { query: "A4" }, output: { matches: [] } },
          { type: "message", speaker: "assistant", text: "None." },
        ],
      }),
    ],
    evaluations: [
      evaluation("EV-0001", "SC-A01", ["GR-001"]),
      evaluation("EV-0002", "CH-old", ["GR-001"]),
      evaluation("EV-0003", "CH-old", ["GR-001", "GR-036"]),
      evaluation("EV-0004", "CH-new", ["GR-019"]),
    ],
    sampleLabels: [label("SC-A01", "GR-001", "by_construction"), label("SC-P01", "GR-019", "by_construction")],
    reviewerLabels: [
      label("CH-old", "GR-001", "reviewer"),
      label("CH-old", "GR-036", "reviewer"),
      label("LC-1", "GR-007", "reviewer"),
      label("CH-new", "GR-019", "reviewer"),
    ],
    lastRuleNumber: 36,
    seedApplied: { "GR-001": { version: 1, updatedAt: "2026-12-01T00:00:00.000Z" } },
  };
}

test("only customer chats stay: recorded chats are converted, the rest and what refers to it goes", () => {
  const { snapshot, report } = toCustomerChatsOnly(savedBeforeCustomerChatsOnly());
  expect(report).toEqual({
    removedRules: ["GR-001", "GR-007"],
    convertedRules: ["GR-036"],
    convertedChats: ["CH-old"],
    removedConversations: ["SC-A01", "SC-C01", "LC-1"],
    removedEvaluations: 2,
    trimmedEvaluations: 1,
    removedSampleLabels: 1,
    removedReviewerLabels: 2,
    removedLabelsOnConvertedChats: 1,
  });
  expect(snapshot.rules.map((item) => [item.id, item.kind, item.status])).toEqual([
    ["GR-019", "customer_chat", "active"],
    ["GR-036", "customer_chat", "disabled"],
  ]);
  expect(snapshot.conversations.map((item) => [item.id, item.kind])).toEqual([
    ["SC-P01", "customer_chat"],
    ["CH-new", "customer_chat"],
    ["CH-old", "customer_chat"],
  ]);
  expect(snapshot.conversations[2]?.turns[0]).toEqual({ type: "message", speaker: "customer", text: "Do we have A4 paper?" });
  expect(snapshot.conversations[2]?.turns[1]).toMatchObject({ tool: "checkStock" });
  expect(snapshot.evaluations.map((item) => [item.id, item.verdicts.map((verdict) => verdict.ruleId), item.score])).toEqual([
    ["EV-0003", ["GR-036"], 1],
    ["EV-0004", ["GR-019"], 0],
  ]);
  expect(snapshot.reviewerLabels.map((item) => `${item.conversationId} ${item.ruleId}`)).toEqual(["CH-old GR-036", "CH-new GR-019"]);
  expect(snapshot.seedApplied).toEqual({});
  expect(snapshot.migrations).toEqual([CUSTOMER_CHATS_ONLY]);
});

test("the store migrates a saved workspace once, and numbers new evaluations past the ones kept", () => {
  const store = createMemoryQualityStore({ rules: [], samples: [] }, () => FIXED_DAY, savedBeforeCustomerChatsOnly());
  const migrated = store.snapshot();
  expect(migrated.migrations).toEqual([CUSTOMER_CHATS_ONLY]);
  expect(store.conversationPage({ limit: 10 }).items.map((item) => item.id).sort()).toEqual(["CH-new", "CH-old", "SC-P01"]);

  // A rule created later in the app may carry an id of a removed rule's range; a second pass must not touch it.
  const again = createMemoryQualityStore({ rules: [], samples: [] }, () => FIXED_DAY, {
    ...migrated,
    rules: [...migrated.rules, rule("GR-002")],
  });
  expect(again.getRule("GR-002")).toBeDefined();
  expect(again.snapshot().migrations).toEqual([CUSTOMER_CHATS_ONLY]);

  const added = store.addEvaluation({ ...evaluation("x", "CH-new", ["GR-019"]) });
  expect(added.id).toBe("EV-0005");
});

test("a marked workspace is cleaned again when a server with the earlier seed put removed rules and samples back", () => {
  const { snapshot } = toCustomerChatsOnly(savedBeforeCustomerChatsOnly());
  const before = savedBeforeCustomerChatsOnly();
  const refilled: QualitySnapshot = {
    ...snapshot,
    rules: [...snapshot.rules, before.rules[0]!],
    conversations: [...snapshot.conversations, before.conversations[0]!],
    sampleLabels: [...snapshot.sampleLabels, before.sampleLabels[0]!],
  };
  const store = createMemoryQualityStore({ rules: [], samples: [] }, () => FIXED_DAY, refilled);
  expect(store.getRule("GR-001")).toBeUndefined();
  expect(store.getConversation("SC-A01")).toBeUndefined();
  expect(store.listLabels("SC-A01")).toEqual([]);
  expect(store.snapshot().migrations).toEqual([CUSTOMER_CHATS_ONLY]);
});
