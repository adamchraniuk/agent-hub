import type { LanguageModel } from "ai";
import { z } from "zod";
import type {
  AgreementRow,
  Conversation,
  ConversationDetail,
  ConversationSummary,
  QualityConfig,
} from "../../../shared/types.ts";
import { computeAgreement } from "./agreement.ts";
import { judgeRunsView } from "./judgeRuns.ts";
import { evaluateConversation, rulesFor } from "./evaluator.ts";
import { pickRuleJudge, ruleThreshold, type RuleJudge } from "./ruleJudge.ts";
import type { QualityStore } from "./store.ts";
import { suggestRules } from "./suggester.ts";

export type QualityDeps = {
  store: QualityStore;
  judges: RuleJudge[];
  /** `JUDGE_PROVIDER`; used when a request names no judge. */
  preferredProvider?: string;
  /** The chat model, for rule suggestions. */
  suggestionModel?: LanguageModel;
  today?: () => Date;
  onError?: (error: unknown) => void;
  /** Where `bun run eval:rules` stores its runs; the repo's `evals/results/rules` by default. */
  judgeRunsDir?: string;
};

// Only one kind exists; a client may still name it.
const kind = z.literal("customer_chat").default("customer_chat");
const outcome = z.enum(["kept", "broken", "not_applicable"]);
const text = (max: number) => z.string().trim().min(1).max(max);
// The panel clears a rule's examples by sending both as empty strings.
const examples = z
  .object({ kept: z.string().trim().max(2000), broken: z.string().trim().max(2000) })
  .refine((value) => (value.kept === "") === (value.broken === ""), {
    message: "Give both examples or neither",
  });

const createBody = z.object({
  kind,
  title: text(120),
  statement: text(1000),
  question: text(3000),
  examples: examples.optional(),
});
const updateBody = z
  .object({
    title: text(120),
    statement: text(1000),
    question: text(3000),
    examples: examples.nullable(),
    status: z.enum(["draft", "active", "disabled"]),
  })
  .partial();
const evaluateBody = z.object({ provider: z.string().trim().min(1).optional() });
const labelBody = z.object({ ruleId: z.string().min(1), label: outcome.nullable() });
const markBody = z.object({
  value: z.enum(["good", "bad"]).nullable(),
  note: z.string().trim().max(1000).optional(),
});
const suggestBody = z.object({ kind: kind.optional() });


function fail(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

async function parse<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<{ data: z.infer<Schema> } | { response: Response }> {
  const raw = await request.json().catch(() => undefined);
  const parsed = schema.safeParse(raw ?? {});
  if (parsed.success) return { data: parsed.data };
  const issue = parsed.error.issues[0];
  const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
  return { response: fail(400, `Invalid request: ${where}${issue?.message ?? "bad body"}`) };
}

function summarize(store: QualityStore, conversation: Conversation): ConversationSummary {
  const latest = store.listEvaluations(conversation.id).at(-1);
  return {
    id: conversation.id,
    kind: conversation.kind,
    title: conversation.title,
    startedAt: conversation.startedAt,
    source: conversation.source,
    ...(conversation.mark ? { mark: conversation.mark } : {}),
    turns: conversation.turns.length,
    labels: store.listLabels(conversation.id).length,
    ...(latest
      ? {
          latestEvaluation: {
            id: latest.id,
            judge: latest.judge,
            judgedAt: latest.judgedAt,
            score: latest.score,
            broken: latest.verdicts.filter((verdict) => verdict.outcome === "broken").length,
          },
        }
      : {}),
  };
}

/** Agreement on a wording that no longer exists would describe a rule nobody can read any more. */
export function currentAgreement(store: QualityStore): AgreementRow[] {
  const versions = new Map(store.listRules().map((rule) => [rule.id, rule.version]));
  return computeAgreement(store.listEvaluations(), store.listLabels()).filter(
    (row) => versions.get(row.ruleId) === row.ruleVersion,
  );
}

function toExamples(value: { kept: string; broken: string } | null | undefined) {
  if (value === undefined) return undefined;
  return value === null || value.kept === "" ? null : value;
}

/** `path` is what follows `/api/quality`. Returns `undefined` for a route it does not know. */
export async function handleQuality(
  request: Request,
  path: string[],
  deps: QualityDeps,
): Promise<Response | undefined> {
  const { store } = deps;
  const [resource, rawId, action] = path;
  const id = rawId === undefined ? undefined : decodeURIComponent(rawId);
  const method = request.method;
  const today = deps.today ?? (() => new Date());

  if (resource === "config" && !id && method === "GET") {
    const config: QualityConfig = {
      judges: deps.judges.map((judge) => ({ provider: judge.provider, model: judge.model })),
      suggestionsAvailable: deps.suggestionModel !== undefined,
    };
    return Response.json(config);
  }

  if (resource === "rules" && !id && method === "GET") return Response.json(store.listRules());
  if (resource === "rules" && !id && method === "POST") {
    const body = await parse(request, createBody);
    if ("response" in body) return body.response;
    const { examples: given, ...rule } = body.data;
    return Response.json(store.createRule({ ...rule, examples: toExamples(given) ?? undefined }));
  }
  if (resource === "rules" && id && !action && method === "POST") {
    const body = await parse(request, updateBody);
    if ("response" in body) return body.response;
    const { examples: given, ...patch } = body.data;
    const updated = store.updateRule(id, { ...patch, examples: toExamples(given) });
    return updated ? Response.json(updated) : fail(404, `Not found: rule ${id}`);
  }
  if (resource === "rules" && id && action === "discard" && method === "POST") {
    const result = store.discardRule(id);
    if (result === "not_found") return fail(404, `Not found: rule ${id}`);
    if (result === "not_draft") {
      return fail(409, "Only a draft can be discarded. Disable an active rule instead.");
    }
    return Response.json({ ok: true });
  }

  if (resource === "conversations" && !id && method === "GET") {
    return Response.json(store.listConversations().map((item) => summarize(store, item)));
  }
  if (resource === "conversations" && id) {
    const conversation = store.getConversation(id);
    if (!conversation) return fail(404, `Not found: conversation ${id}`);

    if (!action && method === "GET") {
      const detail: ConversationDetail = {
        conversation,
        evaluations: store.listEvaluations(id),
        labels: store.listLabels(id),
      };
      return Response.json(detail);
    }
    if (action === "evaluate" && method === "POST") {
      const body = await parse(request, evaluateBody);
      if ("response" in body) return body.response;
      if (deps.judges.length === 0) {
        return fail(
          503,
          "No judge is available for rules. Set JEV_API_KEY, or JUDGE_MODEL with its provider key, in .env.",
        );
      }
      const judge = pickRuleJudge(deps.judges, body.data.provider, deps.preferredProvider);
      if (!judge) {
        const available = deps.judges.map((item) => item.provider).join(", ");
        return fail(400, `Judge "${body.data.provider}" is not available. Available: ${available}.`);
      }
      const rules = store.listRules();
      if (rulesFor(conversation, rules).length === 0) {
        return fail(409, "There are no active golden rules.");
      }
      const evaluation = await evaluateConversation({
        conversation,
        rules,
        judge,
        threshold: ruleThreshold(judge.provider),
        today,
      });
      return Response.json(store.addEvaluation(evaluation));
    }
    if (action === "labels" && method === "POST") {
      const body = await parse(request, labelBody);
      if ("response" in body) return body.response;
      const { ruleId, label } = body.data;
      if (label !== null) {
        const rule = store.getRule(ruleId);
        if (!rule) return fail(404, `Not found: rule ${ruleId}`);
        if (rule.kind !== conversation.kind) {
          return fail(400, `Rule ${ruleId} is not a rule for this conversation.`);
        }
      }
      return Response.json({ label: store.setLabel(id, ruleId, label) });
    }
    if (action === "mark" && method === "POST") {
      const body = await parse(request, markBody);
      if ("response" in body) return body.response;
      const { value, note } = body.data;
      const marked = store.setMark(id, value ? { value, ...(note ? { note } : {}) } : undefined);
      return Response.json(summarize(store, marked ?? conversation));
    }
  }

  if (resource === "suggestions" && !id && method === "POST") {
    const body = await parse(request, suggestBody);
    if ("response" in body) return body.response;
    if (!deps.suggestionModel) {
      return fail(503, "Rule suggestions need a chat model. Set CHAT_MODEL and its provider key in .env.");
    }
    const marked = store.listConversations().filter((item) => item.mark !== undefined);
    if (marked.length === 0) {
      return fail(409, "No conversation is marked. Mark at least one as good or bad first.");
    }
    try {
      const drafts = await suggestRules({
        model: deps.suggestionModel,
        conversations: marked,
        rules: store.listRules(),
      });
      return Response.json(drafts.map((draft) => store.createRule(draft)));
    } catch (error) {
      deps.onError?.(error);
      return fail(502, "The model could not suggest rules. Try again in a moment.");
    }
  }

  if (resource === "runs" && !id && method === "GET") {
    return Response.json(await judgeRunsView(deps.judgeRunsDir));
  }

  if (resource === "agreement" && !id && method === "GET") {
    return Response.json(currentAgreement(store));
  }

  return undefined;
}
