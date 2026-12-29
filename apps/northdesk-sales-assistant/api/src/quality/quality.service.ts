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
import type { AgreementRow, Conversation, ConversationDetail, ConversationSummary, QualityConfig } from "../../../shared/types.ts";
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

  updateRule(id: string, { examples, ...patch }: UpdateBody) {
    const updated = this.store.updateRule(id, { ...patch, examples: toExamples(examples) });
    if (!updated) throw new NotFoundException(say(`Nie znaleziono: reguła ${id}`, `Not found: rule ${id}`));
    return updated;
  }

  discardRule(id: string) {
    const result = this.store.discardRule(id);
    if (result === "not_found") throw new NotFoundException(say(`Nie znaleziono: reguła ${id}`, `Not found: rule ${id}`));
    if (result === "not_draft") throw new ConflictException(say("Odrzucić można tylko szkic. Aktywną regułę wyłącz.", "Only a draft can be discarded. Disable an active rule instead."));
    return { ok: true };
  }

  conversations(): ConversationSummary[] {
    return this.store.listConversations().map((item) => this.summarize(item));
  }

  conversation(id: string): ConversationDetail {
    return { conversation: this.require(id), evaluations: this.store.listEvaluations(id), labels: this.store.listLabels(id) };
  }

  async evaluate(id: string, provider?: string) {
    const conversation = this.require(id);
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
    const rules = this.store.listRules();
    if (rulesFor(conversation, rules).length === 0) throw new ConflictException(say("Nie ma aktywnych złotych reguł.", "There are no active golden rules."));
    const threshold = ruleThreshold(judge.provider);
    return this.store.addEvaluation(await evaluateConversation({ conversation, rules, judge, threshold, today: this.now }));
  }

  label(id: string, { ruleId, label }: LabelBody) {
    const conversation = this.require(id);
    if (label !== null) {
      const rule = this.store.getRule(ruleId);
      if (!rule) throw new NotFoundException(say(`Nie znaleziono: reguła ${ruleId}`, `Not found: rule ${ruleId}`));
      if (rule.kind !== conversation.kind) throw new BadRequestException(say(`Reguła ${ruleId} nie dotyczy tej rozmowy.`, `Rule ${ruleId} is not a rule for this conversation.`));
    }
    return { label: this.store.setLabel(id, ruleId, label) };
  }

  mark(id: string, { value, note }: MarkBody): ConversationSummary {
    const conversation = this.require(id);
    const marked = this.store.setMark(id, value ? { value, ...(note ? { note } : {}) } : undefined);
    return this.summarize(marked ?? conversation);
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
    const marked = this.store.listConversations().filter((item) => item.mark !== undefined);
    if (marked.length === 0) throw new ConflictException(
        say(
          "Żadna rozmowa nie jest oznaczona. Najpierw oznacz co najmniej jedną jako dobrą lub złą.",
          "No conversation is marked. Mark at least one as good or bad first.",
        ),
      );
    try {
      const drafts = await suggestRules({ model: this.model.model, conversations: marked, rules: this.store.listRules() });
      return drafts.map((draft) => this.store.createRule(draft));
    } catch (error) {
      console.warn(`rule suggestion failed: ${error instanceof Error ? error.name : "unknown error"}`);
      throw new BadGatewayException(say("Model nie podpowiedział reguł. Spróbuj ponownie za chwilę.", "The model could not suggest rules. Try again in a moment."));
    }
  }

  judgeRuns() {
    return judgeRunsView(this.judgeRunsDir);
  }

  /** Agreement on a wording that no longer exists would describe a rule nobody can read any more. */
  agreement(): AgreementRow[] {
    const versions = new Map(this.store.listRules().map((rule) => [rule.id, rule.version]));
    return computeAgreement(this.store.listEvaluations(), this.store.listLabels()).filter(
      (row) => versions.get(row.ruleId) === row.ruleVersion,
    );
  }

  private require(id: string): Conversation {
    const conversation = this.store.getConversation(id);
    if (!conversation) throw new NotFoundException(say(`Nie znaleziono: rozmowa ${id}`, `Not found: conversation ${id}`));
    return conversation;
  }

  private summarize(conversation: Conversation): ConversationSummary {
    const { id, kind, title, startedAt, source, mark, turns } = conversation;
    const latest = this.store.listEvaluations(id).at(-1);
    return {
      id,
      kind,
      title,
      startedAt,
      source,
      ...(mark ? { mark } : {}),
      turns: turns.length,
      labels: this.store.listLabels(id).length,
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
}

function toExamples(value: { kept: string; broken: string } | null | undefined) {
  if (value === undefined) return undefined;
  return value === null || value.kept === "" ? null : value;
}
