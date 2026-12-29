import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { say } from "language";
import type { AgreementRow, Conversation, ConversationDetail, ConversationSummary, Evaluation, GoldenRule, QualityConfig, RuleLabel } from "../../../shared/types.ts";
import { CHAT_MODEL, CLOCK, type Clock, ENV, type Env } from "../core/tokens.ts";
import type { ResolvedModel } from "../llm.ts";
import { computeAgreement } from "./agreement.ts";
import { evaluateConversation, rulesFor } from "./evaluator.ts";
import { judgeRunsView } from "./judgeRuns.ts";
import { pickRuleJudge, type RuleJudge, ruleThreshold } from "./ruleJudge.ts";
import type { CreateBody, LabelBody, MarkBody, UpdateBody } from "./schema.ts";
import type { QualityStore } from "./store.ts";
import { suggestRules } from "./suggester.ts";
import { JUDGE_RUNS_DIR, QUALITY_STORE, RULE_JUDGES } from "./tokens.ts";

@Injectable()
export class QualityService {
  constructor(
    @Inject(QUALITY_STORE) private readonly store: QualityStore,
    @Inject(RULE_JUDGES) private readonly judges: RuleJudge[],
    @Inject(CHAT_MODEL) private readonly model: ResolvedModel,
    @Inject(JUDGE_RUNS_DIR) private readonly judgeRunsDir: string,
    @Inject(ENV) private readonly env: Env,
    @Inject(CLOCK) private readonly now: Clock,
  ) {}

  config(): QualityConfig {
    return {
      judges: this.judges.map(({ provider, model }) => ({ provider, model })),
      suggestionsAvailable: this.model.ok,
    };
  }

  rules() {
    return this.store.listRules();
  }

  createRule({ examples, ...rule }: CreateBody) {
    return this.store.createRule({ ...rule, examples: toExamples(examples) ?? undefined });
  }

  async updateRule(id: string, { examples, ...patch }: UpdateBody) {
    const updated = await this.store.updateRule(id, { ...patch, examples: toExamples(examples) });
    if (!updated) throw new NotFoundException(say(`Nie znaleziono: reguła ${id}`, `Not found: rule ${id}`));
    return updated;
  }

  async discardRule(id: string) {
    const result = await this.store.discardRule(id);
    if (result === "not_found") throw new NotFoundException(say(`Nie znaleziono: reguła ${id}`, `Not found: rule ${id}`));
    if (result === "not_draft") throw new ConflictException(say("Odrzucić można tylko szkic. Aktywną regułę wyłącz.", "Only a draft can be discarded. Disable an active rule instead."));
    return { ok: true };
  }

  async conversations(): Promise<ConversationSummary[]> {
    const [conversations, evaluations, labels] = await Promise.all([this.store.listConversations(), this.store.listEvaluations(), this.store.listLabels()]);
    const evaluationsOf = byConversation(evaluations);
    const labelsOf = byConversation(labels);
    return conversations.map((item) => summarize(item, evaluationsOf.get(item.id), labelsOf.get(item.id)));
  }

  async conversation(id: string): Promise<ConversationDetail> {
    const conversation = await this.require(id);
    const [evaluations, labels] = await Promise.all([this.store.listEvaluations(id), this.store.listLabels(id)]);
    return { conversation, evaluations, labels };
  }

  async evaluate(id: string, provider?: string) {
    const conversation = await this.require(id);
    if (this.judges.length === 0) {
      throw new ServiceUnavailableException(
        say(
          "Brak sędziego dla reguł. Ustaw w .env JEV_API_KEY albo JUDGE_MODEL z kluczem dostawcy.",
          "No judge is available for rules. Set JEV_API_KEY, or JUDGE_MODEL with its provider key, in .env.",
        ),
      );
    }
    const judge = pickRuleJudge(this.judges, provider, this.env.JUDGE_PROVIDER);
    if (!judge) {
      const available = this.judges.map((item) => item.provider).join(", ");
      throw new BadRequestException(
        say(`Sędzia „${provider}” jest niedostępny. Dostępni: ${available}.`, `Judge "${provider}" is not available. Available: ${available}.`),
      );
    }
    const rules = await this.store.listRules();
    if (rulesFor(conversation, rules).length === 0) throw new ConflictException(say("Nie ma aktywnych złotych reguł.", "There are no active golden rules."));
    const threshold = ruleThreshold(judge.provider);
    return this.store.addEvaluation(await evaluateConversation({ conversation, rules, judge, threshold, today: this.now }));
  }

  async label(id: string, { ruleId, label }: LabelBody) {
    const conversation = await this.require(id);
    if (label !== null) {
      const rule = await this.store.getRule(ruleId);
      if (!rule) throw new NotFoundException(say(`Nie znaleziono: reguła ${ruleId}`, `Not found: rule ${ruleId}`));
      if (rule.kind !== conversation.kind) throw new BadRequestException(say(`Reguła ${ruleId} nie dotyczy tej rozmowy.`, `Rule ${ruleId} is not a rule for this conversation.`));
    }
    return { label: await this.store.setLabel(id, ruleId, label) };
  }

  async mark(id: string, { value, note }: MarkBody): Promise<ConversationSummary> {
    const conversation = await this.require(id);
    const marked = await this.store.setMark(id, value ? { value, ...(note ? { note } : {}) } : undefined);
    const [evaluations, labels] = await Promise.all([this.store.listEvaluations(id), this.store.listLabels(id)]);
    return summarize(marked ?? conversation, evaluations, labels);
  }

  async suggestRules() {
    if (!this.model.ok) {
      throw new ServiceUnavailableException(
        say(
          "Podpowiadanie reguł wymaga modelu. Ustaw w .env CHAT_MODEL i klucz dostawcy.",
          "Rule suggestions need a chat model. Set CHAT_MODEL and its provider key in .env.",
        ),
      );
    }
    const marked = (await this.store.listConversations()).filter((item) => item.mark !== undefined);
    if (marked.length === 0) throw new ConflictException(
        say(
          "Żadna rozmowa nie jest oznaczona. Najpierw oznacz co najmniej jedną jako dobrą lub złą.",
          "No conversation is marked. Mark at least one as good or bad first.",
        ),
      );
    try {
      const drafts = await suggestRules({ model: this.model.model, conversations: marked, rules: await this.store.listRules() });
      const created: GoldenRule[] = [];
      for (const draft of drafts) created.push(await this.store.createRule(draft));
      return created;
    } catch (error) {
      console.warn(`rule suggestion failed: ${error instanceof Error ? error.name : "unknown error"}`);
      throw new BadGatewayException(say("Model nie podpowiedział reguł. Spróbuj ponownie za chwilę.", "The model could not suggest rules. Try again in a moment."));
    }
  }

  judgeRuns() {
    return judgeRunsView(this.judgeRunsDir);
  }

  /** Agreement on a wording that no longer exists would describe a rule nobody can read any more. */
  async agreement(): Promise<AgreementRow[]> {
    const [rules, evaluations, labels] = await Promise.all([this.store.listRules(), this.store.listEvaluations(), this.store.listLabels()]);
    const versions = new Map(rules.map((rule) => [rule.id, rule.version]));
    return computeAgreement(evaluations, labels).filter(
      (row) => versions.get(row.ruleId) === row.ruleVersion,
    );
  }

  private async require(id: string): Promise<Conversation> {
    const conversation = await this.store.getConversation(id);
    if (!conversation) throw new NotFoundException(say(`Nie znaleziono: rozmowa ${id}`, `Not found: conversation ${id}`));
    return conversation;
  }
}

function byConversation<Item extends { conversationId: string }>(items: Item[]): Map<string, Item[]> {
  const found = new Map<string, Item[]>();
  for (const item of items) found.set(item.conversationId, [...(found.get(item.conversationId) ?? []), item]);
  return found;
}

function summarize({ id, kind, title, startedAt, source, mark, turns }: Conversation, evaluations: Evaluation[] = [], labels: RuleLabel[] = []): ConversationSummary {
  const latest = evaluations.at(-1);
  return {
    id,
    kind,
    title,
    startedAt,
    source,
    ...(mark ? { mark } : {}),
    turns: turns.length,
    labels: labels.length,
    ...(latest && {
      latestEvaluation: {
        id: latest.id,
        judge: latest.judge,
        judgedAt: latest.judgedAt,
        score: latest.score,
        broken: latest.verdicts.filter((verdict) => verdict.outcome === "broken").length,
      },
    }),
  };
}

function toExamples(value: { kept: string; broken: string } | null | undefined) {
  if (value === undefined) return undefined;
  return value === null || value.kept === "" ? null : value;
}
