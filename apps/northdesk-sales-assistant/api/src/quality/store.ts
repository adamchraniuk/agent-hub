import { headOf } from "./summary.ts";
import { newestFirst, type PageQuery } from "../core/page.ts";
import type { Stored } from "../core/stored.ts";
import { CUSTOMER_CHATS_ONLY, needsCustomerChatsOnly, toCustomerChatsOnly } from "./migrate.ts";
import type {
  Conversation,
  ConversationHead,
  ConversationMark,
  Evaluation,
  GoldenRule,
  Page,
  RuleLabel,
  RuleOutcome,
} from "../../../shared/types.ts";

export type RuleExamples = NonNullable<GoldenRule["examples"]>;

export type NewRule = Pick<GoldenRule, "kind" | "title" | "statement" | "question"> & {
  examples?: RuleExamples;
  status?: GoldenRule["status"];
  origin?: GoldenRule["origin"];
  suggestion?: GoldenRule["suggestion"];
};

/** `examples: null` removes the examples. */
export type RulePatch = Partial<Pick<GoldenRule, "title" | "statement" | "question" | "status">> & {
  examples?: RuleExamples | null;
};

export type SampleConversation = {
  conversation: Conversation;
  labels: { ruleId: string; label: RuleOutcome }[];
};

export type QualitySeed = { rules: GoldenRule[]; samples: SampleConversation[] };

export type QualitySnapshot = {
  rules: GoldenRule[];
  conversations: Conversation[];
  evaluations: Evaluation[];
  sampleLabels: RuleLabel[];
  reviewerLabels: RuleLabel[];
  lastRuleNumber: number;
  /**
   * The version and `updatedAt` of each seed rule as the seed last wrote it. A rule that still has
   * both was not edited here, so a newer seed version may replace it. Absent in older databases.
   */
  seedApplied?: Record<string, { version: number; updatedAt: string }>;
  /** One-time changes already applied to this workspace (see migrate.ts). */
  migrations?: string[];
};

// Seed files carry hand-written timestamps on the minute; an edit in the app stamps the moment it happened.
const SEED_STAMP = /T\d{2}:\d{2}:00\.000Z$/;

export type ConversationQuery = PageQuery & { source?: Conversation["source"] };

export interface QualityWorkspace {
  listRules(): GoldenRule[];
  getRule(ruleId: string): GoldenRule | undefined;
  createRule(rule: NewRule): GoldenRule;
  updateRule(ruleId: string, patch: RulePatch): GoldenRule | undefined;
  /** Only a draft can be discarded; an active or disabled rule may already have verdicts and labels. */
  discardRule(ruleId: string): "discarded" | "not_found" | "not_draft";

  conversationPage(query: ConversationQuery): Page<ConversationHead>;
  /** Newest first, whole. */
  markedConversations(): Conversation[];
  getConversation(conversationId: string): Conversation | undefined;
  /**
   * Replaces the owner's conversation with the same id and keeps its mark and start time. Does nothing and returns
   * undefined when that one is not theirs. `guests`: who the owner was before signing in.
   */
  saveConversation(conversation: Conversation, guests?: string[]): Conversation | undefined;
  setMark(conversationId: string, mark: ConversationMark | undefined): Conversation | undefined;

  addEvaluation(evaluation: Omit<Evaluation, "id">): Evaluation;
  /** Oldest first. */
  listEvaluations(conversationId?: string): Evaluation[];

  /**
   * Sets or, with `null`, removes the reviewer's label and returns the label then in effect:
   * the reviewer's, else the by-construction label of a sample conversation, else `null`.
   */
  setLabel(conversationId: string, ruleId: string, label: RuleOutcome | null): RuleLabel | null;
  /** Labels in effect, at most one per conversation and rule. */
  listLabels(conversationId?: string): RuleLabel[];
}

export type QualityStore = Stored<QualityWorkspace>;

export const byStart = ({ startedAt, id }: Pick<Conversation, "startedAt" | "id">) => ({ at: startedAt, id });

const labelKey = (conversationId: string, ruleId: string) => `${conversationId}\u0000${ruleId}`;

export function createMemoryQualityStore(
  seed: QualitySeed = { rules: [], samples: [] },
  today = () => new Date(),
  snapshot?: QualitySnapshot,
): QualityWorkspace & { snapshot(): QualitySnapshot } {
  if (snapshot && needsCustomerChatsOnly(snapshot)) snapshot = toCustomerChatsOnly(snapshot).snapshot;
  const migrations = snapshot?.migrations ?? [CUSTOMER_CHATS_ONLY];
  const rules = new Map<string, GoldenRule>();
  const conversations = new Map<string, Conversation>();
  const evaluations = structuredClone(snapshot?.evaluations ?? []);
  const byConstruction = new Map<string, RuleLabel>();
  const byReviewer = new Map<string, RuleLabel>();

  for (const rule of structuredClone(snapshot?.rules ?? [])) rules.set(rule.id, rule);
  for (const conversation of structuredClone(snapshot?.conversations ?? [])) {
    conversations.set(conversation.id, conversation);
  }
  for (const label of structuredClone(snapshot?.sampleLabels ?? [])) {
    byConstruction.set(labelKey(label.conversationId, label.ruleId), label);
  }
  for (const label of structuredClone(snapshot?.reviewerLabels ?? [])) {
    byReviewer.set(labelKey(label.conversationId, label.ruleId), label);
  }

  // A saved workspace predates whatever the repo has changed in the seed since. Missing rules and
  // samples are added; a seed rule at a newer version replaces the saved one only if nobody edited
  // that rule here; a sample whose text changed is replaced (keeping the reviewer's mark), because
  // nobody can edit a sample's text in the app. Recorded conversations and reviewer labels stay.
  const applied = new Map(Object.entries(structuredClone(snapshot?.seedApplied ?? {})));
  if (snapshot && !snapshot.seedApplied) {
    // A database from before edits were tracked: a seed-style timestamp means the rule was never edited.
    for (const rule of rules.values()) {
      if (SEED_STAMP.test(rule.updatedAt)) applied.set(rule.id, { version: rule.version, updatedAt: rule.updatedAt });
    }
  }
  // Rules whose by-construction labels come from the seed, at the version the labels were written for.
  const seedVersions = new Map<string, number>();
  const upgraded = new Set<string>();
  for (const rule of structuredClone(seed.rules)) {
    const existing = rules.get(rule.id);
    const record = applied.get(rule.id);
    const untouched =
      existing !== undefined &&
      record?.version === existing.version &&
      record.updatedAt === existing.updatedAt &&
      existing.kind === rule.kind;
    if (!existing || (untouched && rule.version > existing.version)) {
      rules.set(rule.id, rule);
      applied.set(rule.id, { version: rule.version, updatedAt: rule.updatedAt });
      seedVersions.set(rule.id, rule.version);
      if (existing) upgraded.add(rule.id);
      continue;
    }
    // The same id on a different rule means the workspace created its own rule under that id first;
    // the seed's labels would then describe a rule they were not written for.
    const same =
      existing.kind === rule.kind &&
      existing.version === rule.version &&
      (existing.title === rule.title || existing.statement === rule.statement);
    if (same) seedVersions.set(rule.id, rule.version);
  }
  for (const [key, label] of byConstruction) {
    if (upgraded.has(label.ruleId)) byConstruction.delete(key);
  }
  for (const sample of structuredClone(seed.samples)) {
    const conversation = sample.conversation;
    const existing = conversations.get(conversation.id);
    if (existing && existing.source !== "sample") continue;
    const changed =
      existing !== undefined &&
      (existing.kind !== conversation.kind ||
        existing.title !== conversation.title ||
        JSON.stringify(existing.turns) !== JSON.stringify(conversation.turns));
    if (!existing || changed) {
      conversations.set(conversation.id, existing?.mark ? { ...conversation, mark: existing.mark } : conversation);
    }
    if (changed) {
      for (const [key, label] of byConstruction) {
        if (label.conversationId === conversation.id) byConstruction.delete(key);
      }
    }
    for (const { ruleId, label } of sample.labels) {
      const ruleVersion = seedVersions.get(ruleId);
      const key = labelKey(conversation.id, ruleId);
      if (ruleVersion === undefined || byConstruction.has(key)) continue;
      byConstruction.set(key, {
        conversationId: conversation.id,
        ruleId,
        ruleVersion,
        label,
        source: "by_construction",
        labelledAt: conversation.startedAt,
      });
    }
  }

  // Never reused: a discarded draft's id must not come back as a different rule.
  let lastRuleNumber = Math.max(
    snapshot?.lastRuleNumber ?? 0,
    ...[...rules.keys()].map((id) => Number(/^GR-(\d+)$/.exec(id)?.[1] ?? 0)),
  );
  function nextRuleId(): string {
    lastRuleNumber += 1;
    return `GR-${String(lastRuleNumber).padStart(3, "0")}`;
  }

  function sameExamples(a: GoldenRule["examples"], b: GoldenRule["examples"]): boolean {
    return a?.kept === b?.kept && a?.broken === b?.broken;
  }

  return {
    snapshot: () => structuredClone({
      rules: [...rules.values()],
      conversations: [...conversations.values()],
      evaluations,
      sampleLabels: [...byConstruction.values()],
      reviewerLabels: [...byReviewer.values()],
      lastRuleNumber,
      seedApplied: Object.fromEntries(applied),
      migrations,
    }),
    listRules: () => structuredClone([...rules.values()]),
    getRule: (ruleId) => structuredClone(rules.get(ruleId)),
    createRule(input) {
      const { status = "active", origin = "manual", ...rest } = input;
      const rule: GoldenRule = {
        ...structuredClone(rest),
        id: nextRuleId(),
        status,
        version: 1,
        origin,
        updatedAt: today().toISOString(),
      };
      rules.set(rule.id, rule);
      return structuredClone(rule);
    },
    updateRule(ruleId, patch) {
      const rule = rules.get(ruleId);
      if (!rule) return undefined;
      const examples = patch.examples === undefined ? rule.examples : (patch.examples ?? undefined);
      const statement = patch.statement ?? rule.statement;
      const question = patch.question ?? rule.question;
      // Everything the judge sees belongs to a version: verdicts and labels given for the old wording say nothing about the new one.
      const judged =
        statement !== rule.statement || question !== rule.question || !sameExamples(examples, rule.examples);
      rule.title = patch.title ?? rule.title;
      rule.status = patch.status ?? rule.status;
      rule.statement = statement;
      rule.question = question;
      if (examples) rule.examples = { ...examples };
      else delete rule.examples;
      if (judged) rule.version += 1;
      rule.updatedAt = today().toISOString();
      return structuredClone(rule);
    },
    discardRule(ruleId) {
      const rule = rules.get(ruleId);
      if (!rule) return "not_found";
      if (rule.status !== "draft") return "not_draft";
      rules.delete(ruleId);
      return "discarded";
    },

    conversationPage({ source, ...page }) {
      const found = [...conversations.values()].filter((item) => !source || item.source === source);
      return structuredClone(newestFirst(found.map(headOf), byStart, page));
    },
    markedConversations() {
      const marked = [...conversations.values()].filter((item) => item.mark);
      return structuredClone(newestFirst(marked, byStart, { limit: marked.length }).items);
    },
    getConversation: (conversationId) => structuredClone(conversations.get(conversationId)),
    saveConversation(conversation, guests = []) {
      const existing = conversations.get(conversation.id);
      if (existing && (!existing.owner || ![conversation.owner, ...guests].includes(existing.owner))) return undefined;
      const saved: Conversation = structuredClone(conversation);
      if (existing) {
        saved.startedAt = existing.startedAt;
        if (existing.mark) saved.mark = existing.mark;
      }
      conversations.set(saved.id, saved);
      return structuredClone(saved);
    },
    setMark(conversationId, mark) {
      const conversation = conversations.get(conversationId);
      if (!conversation) return undefined;
      if (mark) conversation.mark = { ...mark };
      else delete conversation.mark;
      return structuredClone(conversation);
    },

    addEvaluation(evaluation) {
      const stored: Evaluation = {
        ...structuredClone(evaluation),
        // After a migration removed evaluations, the count is no longer the highest number in use.
        id: `EV-${String(Math.max(0, ...evaluations.map((item) => Number(item.id.slice(3)) || 0)) + 1).padStart(4, "0")}`,
      };
      evaluations.push(stored);
      return structuredClone(stored);
    },
    listEvaluations: (conversationId) =>
      structuredClone(
        conversationId === undefined
          ? evaluations
          : evaluations.filter((evaluation) => evaluation.conversationId === conversationId),
      ),

    setLabel(conversationId, ruleId, label) {
      const key = labelKey(conversationId, ruleId);
      if (label === null) {
        byReviewer.delete(key);
      } else {
        const rule = rules.get(ruleId);
        if (!rule || !conversations.has(conversationId)) return null;
        byReviewer.set(key, {
          conversationId,
          ruleId,
          ruleVersion: rule.version,
          label,
          source: "reviewer",
          labelledAt: today().toISOString(),
        });
      }
      return structuredClone(byReviewer.get(key) ?? byConstruction.get(key) ?? null);
    },
    listLabels(conversationId) {
      const inEffect = new Map([...byConstruction, ...byReviewer]);
      return structuredClone(
        [...inEffect.values()].filter(
          (label) => conversationId === undefined || label.conversationId === conversationId,
        ),
      );
    },
  };
}
