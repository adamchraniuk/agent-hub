import type { Conversation, ConversationTurn, Evaluation, GoldenRule, RuleLabel } from "../../../shared/types.ts";
import { scoreOf } from "./evaluator.ts";
import type { QualitySnapshot } from "./store.ts";

/** Names the migrations a saved workspace has been through, so each runs once. */
export const CUSTOMER_CHATS_ONLY = "customer-chats-only";

// The rules that shipped for the two kinds of conversation Quality no longer has. The seed does not
// list them any more, so they are named here; any other rule of those kinds was created in the app.
const REMOVED_SEED_RULES = new Set(Array.from({ length: 18 }, (_, index) => `GR-${String(index + 1).padStart(3, "0")}`));

export type MigrationReport = {
  removedRules: string[];
  /** Rules created in the app for a removed kind: kept as disabled customer-chat rules. */
  convertedRules: string[];
  convertedChats: string[];
  removedConversations: string[];
  removedEvaluations: number;
  /** Evaluations of kept conversations that lost the verdicts on removed rules but kept others. */
  trimmedEvaluations: number;
  removedSampleLabels: number;
  removedReviewerLabels: number;
  /** Of the removed reviewer labels, those on chats that were kept: they were given for removed rules. */
  removedLabelsOnConvertedChats: number;
};

type Stored<Item> = Omit<Item, "kind"> & { kind: string };

/**
 * Runs once, and again if anything of another kind is still there: a server started with the earlier
 * seed after the first run puts the removed rules and samples back.
 */
export function needsCustomerChatsOnly(snapshot: QualitySnapshot): boolean {
  if (!snapshot.migrations?.includes(CUSTOMER_CHATS_ONLY)) return true;
  const kinds = [...snapshot.rules, ...snapshot.conversations].map((item) => item.kind as string);
  return kinds.some((kind) => kind !== "customer_chat");
}

/**
 * Quality used to hold phone calls and chats with an earlier, rep-facing assistant next to customer
 * chats. A workspace saved then keeps the chats recorded in the app, as customer chats, and loses
 * everything else of those kinds together with what refers to it.
 */
export function toCustomerChatsOnly(snapshot: QualitySnapshot): { snapshot: QualitySnapshot; report: MigrationReport } {
  const report: MigrationReport = {
    removedRules: [],
    convertedRules: [],
    convertedChats: [],
    removedConversations: [],
    removedEvaluations: 0,
    trimmedEvaluations: 0,
    removedSampleLabels: 0,
    removedReviewerLabels: 0,
    removedLabelsOnConvertedChats: 0,
  };

  const rules: GoldenRule[] = [];
  for (const rule of snapshot.rules as Stored<GoldenRule>[]) {
    if (rule.kind === "customer_chat") rules.push(rule as GoldenRule);
    else if (REMOVED_SEED_RULES.has(rule.id)) report.removedRules.push(rule.id);
    else {
      rules.push({ ...rule, kind: "customer_chat", status: "disabled" });
      report.convertedRules.push(rule.id);
    }
  }
  const removedRules = new Set(report.removedRules);

  const conversations: Conversation[] = [];
  for (const conversation of snapshot.conversations as Stored<Conversation>[]) {
    if (conversation.kind === "customer_chat") {
      conversations.push(conversation as Conversation);
    } else if (conversation.source === "chat") {
      conversations.push({
        ...conversation,
        kind: "customer_chat",
        turns: conversation.turns.map((turn) =>
          turn.type === "message" && (turn.speaker as string) === "rep" ? { ...turn, speaker: "customer" } : turn,
        ) as ConversationTurn[],
      });
      report.convertedChats.push(conversation.id);
    } else {
      report.removedConversations.push(conversation.id);
    }
  }
  const removedConversations = new Set(report.removedConversations);

  const evaluations: Evaluation[] = [];
  for (const evaluation of snapshot.evaluations) {
    if (removedConversations.has(evaluation.conversationId)) {
      report.removedEvaluations += 1;
      continue;
    }
    const verdicts = evaluation.verdicts.filter((verdict) => !removedRules.has(verdict.ruleId));
    if (verdicts.length === 0) {
      report.removedEvaluations += 1;
      continue;
    }
    if (verdicts.length < evaluation.verdicts.length) report.trimmedEvaluations += 1;
    evaluations.push({ ...evaluation, verdicts, score: scoreOf(verdicts) });
  }

  const keep = (label: RuleLabel) => !removedRules.has(label.ruleId) && !removedConversations.has(label.conversationId);
  const sampleLabels = snapshot.sampleLabels.filter(keep);
  const reviewerLabels = snapshot.reviewerLabels.filter(keep);
  report.removedSampleLabels = snapshot.sampleLabels.length - sampleLabels.length;
  report.removedReviewerLabels = snapshot.reviewerLabels.length - reviewerLabels.length;
  const converted = new Set(report.convertedChats);
  report.removedLabelsOnConvertedChats = [...snapshot.sampleLabels, ...snapshot.reviewerLabels].filter(
    (label) => converted.has(label.conversationId) && !keep(label),
  ).length;

  const seedApplied = snapshot.seedApplied
    ? Object.fromEntries(Object.entries(snapshot.seedApplied).filter(([ruleId]) => !removedRules.has(ruleId)))
    : undefined;

  return {
    snapshot: {
      ...snapshot,
      rules,
      conversations,
      evaluations,
      sampleLabels,
      reviewerLabels,
      ...(seedApplied ? { seedApplied } : {}),
      migrations: [...new Set([...(snapshot.migrations ?? []), CUSTOMER_CHATS_ONLY])],
    },
    report,
  };
}
