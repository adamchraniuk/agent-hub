import { say } from "language";
import type {
  AgreementRow,
  AppConfig,
  ConversationDetail,
  ConversationSummary,
  Evaluation,
  FlowGraph,
  FlowReplay,
  GoldenRule,
  Me,
  OrderRequest,
  Page,
  QualityConfig,
  RuleLabel,
  RuleOutcome,
  StockItem,
  StockRequest,
} from "../../shared/types.ts";
import type { JudgeRunsView } from "../../api/src/eval/rulesTypes.ts";
import type {
  BaselineMark,
  BatchDetail,
  BatchSummary,
  RunAllSummary,
  Scenario,
  ScenarioDetail,
  ScenarioDraft,
  ScenarioPatch,
  ScenarioRun,
  ScenariosConfig,
  ScenarioSummary,
  Suggestion,
  TranscriptImport,
} from "../../api/src/scenarios/types.ts";

export type RulePatch = Partial<
  Pick<GoldenRule, "title" | "statement" | "question" | "examples" | "status">
>;

async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new Error(data?.error ?? say(`Żądanie do /api${path} nie powiodło się (${response.status})`, `Request to /api${path} failed (${response.status})`));
  }
  return data as T;
}

const query = (values: Record<string, string | undefined>) => {
  const given = Object.entries(values).filter((entry): entry is [string, string] => entry[1] !== undefined);
  return given.length ? `?${new URLSearchParams(given)}` : "";
};

export const api = {
  me: () => request<Me>("/me"),
  config: () => request<AppConfig>("/config"),
  flow: {
    graph: () => request<FlowGraph>("/flow"),
    replay: (conversationId: string) => request<FlowReplay>(`/flow/conversations/${conversationId}`),
  },
  stock: () => request<StockItem[]>("/stock"),
  stockRequests: () => request<StockRequest[]>("/stock-requests"),
  resolveStockRequest: (requestId: string, countedOnHand: number) =>
    request<StockRequest>(`/stock-requests/${requestId}/resolve`, { countedOnHand }),
  createStockRequest: (sku: string, reason: string) =>
    request<StockRequest>("/stock-requests", { sku, reason }),
  openOrderRequests: () => request<OrderRequest[]>("/order-requests"),
  decidedOrderRequests: (after?: string) => request<Page<OrderRequest>>(`/order-requests/decided${query({ after })}`),
  decideOrderRequest: ({ id, version = 0 }: OrderRequest, decision: "accepted" | "rejected") =>
    request<OrderRequest>(`/order-requests/${id}/decide`, { decision, version }),
  quality: {
    config: () => request<QualityConfig>("/quality/config"),
    rules: () => request<GoldenRule[]>("/quality/rules"),
    createRule: (
      rule: Pick<GoldenRule, "title" | "statement" | "question" | "examples">,
    ) =>
      request<GoldenRule>("/quality/rules", rule),
    updateRule: (ruleId: string, patch: RulePatch) =>
      request<GoldenRule>(`/quality/rules/${ruleId}`, patch),
    discardRule: (ruleId: string) => request<{ ok: true }>(`/quality/rules/${ruleId}/discard`, {}),
    conversations: (asked: { after?: string; source?: ConversationSummary["source"] } = {}) =>
      request<Page<ConversationSummary>>(`/quality/conversations${query(asked)}`),
    conversation: (id: string) => request<ConversationDetail>(`/quality/conversations/${id}`),
    evaluate: (id: string, provider?: string) =>
      request<Evaluation>(`/quality/conversations/${id}/evaluate`, { provider }),
    label: (id: string, ruleId: string, label: RuleOutcome | null) =>
      request<{ label: RuleLabel | null }>(`/quality/conversations/${id}/labels`, { ruleId, label }),
    mark: (id: string, value: "good" | "bad" | null, note?: string) =>
      request<ConversationSummary>(`/quality/conversations/${id}/mark`, { value, note }),
    suggest: () => request<GoldenRule[]>("/quality/suggestions", {}),
    agreement: () => request<AgreementRow[]>("/quality/agreement"),
    runs: () => request<JudgeRunsView>("/quality/runs"),
  },
  scenarios: {
    config: () => request<ScenariosConfig>("/scenarios/config"),
    list: () => request<ScenarioSummary[]>("/scenarios"),
    get: (id: string) => request<ScenarioDetail>(`/scenarios/${encodeURIComponent(id)}`),
    create: (draft: ScenarioDraft) => request<Scenario>("/scenarios", draft),
    update: (id: string, patch: ScenarioPatch) => request<Scenario>(`/scenarios/${encodeURIComponent(id)}`, patch),
    async remove(id: string): Promise<void> {
      const response = await fetch(`/api/scenarios/${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = await response.json().catch(() => undefined);
      if (!response.ok) throw new Error(data?.error ?? say(`Nie udało się usunąć ${id} (${response.status})`, `Deleting ${id} failed (${response.status})`));
    },
    run: (id: string, mode: "tools" | "model") =>
      request<ScenarioRun>(`/scenarios/${encodeURIComponent(id)}/run`, { mode }),
    importTranscript: (id: string, transcript: TranscriptImport) =>
      request<ScenarioRun>(`/scenarios/${encodeURIComponent(id)}/runs`, transcript),
    runAll: () => request<RunAllSummary>("/scenarios/run-all", { mode: "tools" }),
    suggest: (turns: { text: string }[]) => request<Suggestion>("/scenarios/suggest-expectations", { turns }),
    batches: () => request<BatchSummary[]>("/scenarios/batches"),
    batch: (id: string) => request<BatchDetail>(`/scenarios/batches/${encodeURIComponent(id)}`),
    setBaseline: (id: string) => request<BaselineMark>(`/scenarios/batches/${encodeURIComponent(id)}/baseline`, {}),
  },
};
