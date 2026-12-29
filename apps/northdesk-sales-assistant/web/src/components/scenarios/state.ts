import { reactive } from "vue";
import type { Names } from "../../../../api/src/scenarios/describe.ts";
import type {
  RunMode,
  RunStatus,
  ScenarioStatus,
  ScenariosConfig,
  ScenarioSummary,
} from "../../../../api/src/scenarios/types.ts";
import { api } from "../../api.ts";

export const scenarios = reactive({
  config: undefined as ScenariosConfig | undefined,
  summaries: [] as ScenarioSummary[],
  error: undefined as string | undefined,
  busy: false,
});

export async function attempt(action: () => Promise<void>): Promise<boolean> {
  scenarios.error = undefined;
  try {
    await action();
    return true;
  } catch (cause) {
    scenarios.error = cause instanceof Error ? cause.message : String(cause);
    return false;
  }
}

export async function refreshList() {
  scenarios.summaries = await api.scenarios.list();
}

export function loadScenarios() {
  return attempt(async () => {
    const [config, summaries] = await Promise.all([api.scenarios.config(), api.scenarios.list()]);
    scenarios.config = config;
    scenarios.summaries = summaries;
  });
}

export function names(): Names {
  const products = new Map(scenarios.config?.products.map((item) => [item.sku.toUpperCase(), item.namePl]));
  const customers = new Map(scenarios.config?.customers.map((item) => [item.id.toUpperCase(), item.company]));
  return {
    product: (sku) => products.get(sku.trim().toUpperCase()),
    customer: (id) => customers.get(id.trim().toUpperCase()),
  };
}

export const STATUS_LABELS: Record<ScenarioStatus, string> = {
  proposed: "Proposed",
  reviewed: "Reviewed",
  disputed: "Disputed",
};

export const MODE_LABELS: Record<RunMode, string> = {
  tools: "Tool checks",
  model: "Model",
  transcript: "Transcript",
};

export const RUN_LABELS: Record<RunStatus, string> = {
  pass: "pass",
  fail: "fail",
  "not run": "not run",
  "no checks": "nothing to check",
};

export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

export function when(iso: string): string {
  return iso.slice(0, 16).replace("T", " ");
}
