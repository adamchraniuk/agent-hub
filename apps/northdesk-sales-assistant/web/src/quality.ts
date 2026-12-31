import { say } from "language";
import { reactive } from "vue";
import type {
  AgreementRow,
  ConversationSummary,
  GoldenRule,
  QualityConfig,
  RuleOutcome,
  CatalogueItem,
  Conversation,
  Page,
  RuleVerdict,
} from "../../shared/types.ts";
import type { JudgeRunsView } from "../../api/src/eval/rulesTypes.ts";
import { api } from "./api.ts";
import { showFirst, showMore } from "./paging.ts";
import { hasToolView } from "./components/customer/ToolOutput.vue";

export const OUTCOMES: RuleOutcome[] = ["kept", "broken", "not_applicable"];

export const OUTCOME_LABELS: Record<RuleVerdict["outcome"], string> = {
  kept: say("dotrzymana", "kept"),
  broken: say("złamana", "broken"),
  not_applicable: say("nie dotyczy", "n/a"),
  uncertain: say("niepewne", "uncertain"),
  not_judged: say("nieocenione", "not judged"),
};

export const OUTCOME_TONES: Record<RuleVerdict["outcome"], string> = { kept: "ok", broken: "bad", not_applicable: "", uncertain: "warn", not_judged: "warn" };

export function judgeName(judge: { provider: string; model: string }): string {
  return `${judge.model} (${judge.provider})`;
}

export const quality = reactive({
  config: undefined as QualityConfig | undefined,
  rules: [] as GoldenRule[],
  conversations: { items: [], next: undefined } as Page<ConversationSummary>,
  agreement: [] as AgreementRow[],
  judgeRuns: undefined as JudgeRunsView | undefined,
  error: undefined as string | undefined,
});

export async function attempt(action: () => Promise<void>): Promise<void> {
  quality.error = undefined;
  try {
    await action();
  } catch (cause) {
    quality.error = cause instanceof Error ? cause.message : String(cause);
  }
}

export async function refreshConversations() {
  showFirst(quality.conversations, await api.quality.conversations());
}

export function showMoreConversations() {
  return attempt(() => showMore(quality.conversations, (after) => api.quality.conversations({ after })));
}

export function updateSummary(summary: ConversationSummary) {
  quality.conversations.items = quality.conversations.items.map((item) => (item.id === summary.id ? summary : item));
}

export async function refreshRules() {
  quality.rules = await api.quality.rules();
}

export async function refreshAgreement() {
  [quality.agreement, quality.judgeRuns] = await Promise.all([api.quality.agreement(), api.quality.runs()]);
}

export function loadQuality() {
  return attempt(async () => {
    const loads = await Promise.allSettled([
      api.quality.config().then((config) => {
        quality.config = config;
      }),
      refreshRules(),
      refreshConversations(),
      refreshAgreement(),
    ]);
    const failed = loads.find((load) => load.status === "rejected");
    if (failed) throw failed.reason;
  });
}

export type Field = { label: string; value: string };

/**
 * How the transcript shows a tool turn's input or output: the chat's own result card
 * (customer/ToolOutput.vue) when it recognises the output, otherwise a field list, which is how
 * tools the chat no longer has show up in older recordings.
 */
export type ToolView =
  | { type: "card" }
  | { type: "fields"; fields: Field[]; hidden: number }
  | { type: "empty" };

const MAX_FIELDS = 24;

export function toolView(tool: string, value: unknown, part: "input" | "output"): ToolView {
  if (value === undefined || value === null) return { type: "empty" };
  if (part === "output" && hasToolView(tool, value)) return { type: "card" };
  const fields = toFields(value);
  return fields.length === 0
    ? { type: "empty" }
    : { type: "fields", fields: fields.slice(0, MAX_FIELDS), hidden: Math.max(0, fields.length - MAX_FIELDS) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function words(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const valueLabel = say("Wartość", "Value");

function scalar(value: unknown): string | undefined {
  if (value === null || value === undefined) return "–";
  if (typeof value === "boolean") return value ? say("tak", "yes") : say("nie", "no");
  if (typeof value === "number" || typeof value === "string") return String(value);
  return undefined;
}

/** One line for an object inside a list: its plain values, nested ones left out. */
function line(value: unknown): string {
  const plain = scalar(value);
  if (plain !== undefined) return plain;
  if (Array.isArray(value)) return say(`pozycje: ${value.length}`, `${value.length} ${value.length === 1 ? "item" : "items"}`);
  const parts = Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => {
    const text = scalar(child);
    return text === undefined ? [] : [`${words(key).toLowerCase()} ${text}`];
  });
  return parts.join(" · ") || "…";
}

export function toFields(value: unknown, prefix = ""): Field[] {
  const plain = scalar(value);
  if (plain !== undefined) return [{ label: prefix || valueLabel, value: plain }];
  if (Array.isArray(value)) {
    if (value.length === 0) return [{ label: prefix || say("Lista", "List"), value: say("brak", "none") }];
    if (value.every((item) => scalar(item) !== undefined)) {
      return [{ label: prefix || say("Lista", "List"), value: value.map((item) => scalar(item)).join(", ") }];
    }
    return value.map((item, index) => ({ label: `${prefix || say("Pozycja", "Item")} ${index + 1}`, value: line(item) }));
  }
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => {
    const label = prefix ? `${prefix} › ${words(key).toLowerCase()}` : words(key);
    return isRecord(child) && prefix ? [{ label, value: line(child) }] : toFields(child, label);
  });
}

/** Products the conversation's tool results showed, so order request lines can carry their names in both languages. */
export function catalogueOf(turns: Conversation["turns"]): Map<string, CatalogueItem> {
  const catalogue = new Map<string, CatalogueItem>();
  const add = (item: unknown) => {
    // A basket entry has only names; a catalogue item also has its unit and price.
    if (isRecord(item) && typeof item.sku === "string" && typeof item.unitPl === "string") {
      catalogue.set(item.sku, item as CatalogueItem);
    }
  };
  for (const turn of turns) {
    if (turn.type !== "tool" || !isRecord(turn.output)) continue;
    const output = turn.output;
    for (const key of ["matches", "alternatives", "candidates"]) {
      if (Array.isArray(output[key])) (output[key] as unknown[]).forEach(add);
    }
    add(output.product);
    if (Array.isArray(output.suggestions)) {
      for (const suggestion of output.suggestions as unknown[]) add(isRecord(suggestion) ? suggestion.product : undefined);
    }
  }
  return catalogue;
}

function list(value: unknown): string | undefined {
  return Array.isArray(value) && value.every((item) => typeof item === "string") ? value.join(", ") : undefined;
}

function orderLines(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined;
  const lines = value.map((item) =>
    isRecord(item) && typeof item.sku === "string" ? `${scalar(item.quantity) ?? "?"} × ${item.sku}` : undefined,
  );
  return lines.every((item) => item !== undefined) ? lines.join(", ") : undefined;
}

// The proof is the customer's e-mail; the line only needs to say one was sent, the opened turn shows it.
const INPUT_PARTS: Record<string, (value: unknown) => string | undefined> = {
  skus: (value) => (list(value) ? say(`koszyk ${list(value)}`, `basket ${list(value)}`) : undefined),
  exclude: (value) => (list(value) ? say(`bez ${list(value)}`, `not ${list(value)}`) : undefined),
  afterRequestId: (value) => (typeof value === "string" ? say(`po ${value}`, `after ${value}`) : undefined),
  requestId: (value) => (typeof value === "string" ? say(`prośba ${value}`, `request ${value}`) : undefined),
  customerId: (value) => (typeof value === "string" ? say(`klient ${value}`, `customer ${value}`) : undefined),
  proof: (value) => (typeof value === "string" ? say("z dowodem", "with proof") : undefined),
  lines: (value) => orderLines(value),
};

/** The tool's input on one line, for the collapsed tool turn. */
export function inputSummary(input: unknown, length = 120): string {
  const parts = isRecord(input)
    ? Object.entries(input).flatMap(([key, value]) => {
        const special = INPUT_PARTS[key]?.(value);
        if (special !== undefined) return [special];
        return toFields(value, words(key)).map((field) => `${field.label.toLowerCase()} ${field.value}`);
      })
    : toFields(input).map((field) => (field.label === valueLabel ? field.value : `${field.label.toLowerCase()} ${field.value}`));
  const text = parts.join(" · ");
  return text.length <= length ? text : `${text.slice(0, length - 1).trimEnd()}…`;
}

type ToolTurn = Extract<Conversation["turns"][number], { type: "tool" }>;

// Conversations recorded before tool turns carried `notRun` say it only in the error text the server wrote.
export function notRunOf(turn: ToolTurn): ToolTurn["notRun"] {
  if (turn.notRun) return turn.notRun;
  if (turn.error?.startsWith("Not run: the app stopped")) return "app_stopped";
  if (turn.error === "Not run: the customer declined this request.") return "customer_declined";
  return undefined;
}
