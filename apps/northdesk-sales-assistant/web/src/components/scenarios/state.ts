import { say } from "language";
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
import { productName } from "../../localFormat.ts";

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

/** Saved results name products in Polish, whatever language they were written in. */
export const savedNames = () => names((item) => item.namePl);

export function names(nameOf: (item: ScenariosConfig["products"][number]) => string = productName): Names {
  const products = new Map(scenarios.config?.products.map((item) => [item.sku.toUpperCase(), nameOf(item)]));
  const customers = new Map(scenarios.config?.customers.map((item) => [item.id.toUpperCase(), item.company]));
  return {
    product: (sku) => products.get(sku.trim().toUpperCase()),
    customer: (id) => customers.get(id.trim().toUpperCase()),
  };
}

export const STATUS_LABELS: Record<ScenarioStatus, string> = {
  proposed: say("Proponowany", "Proposed"),
  reviewed: say("Zatwierdzony", "Reviewed"),
  disputed: say("Zakwestionowany", "Disputed"),
};

export const MODE_LABELS: Record<RunMode, string> = {
  tools: say("Sprawdzenia narzędzi", "Tool checks"),
  model: "Model",
  transcript: say("Zapis rozmowy", "Transcript"),
};

export const playedByName = (playedBy: string) => (playedBy === "deterministic tools" ? say("same narzędzia", playedBy) : playedBy);

export const RUN_LABELS: Record<RunStatus, string> = {
  pass: say("zaliczone", "pass"),
  fail: say("niezaliczone", "fail"),
  "not run": say("nie uruchomiono", "not run"),
  "no checks": say("brak sprawdzeń", "nothing to check"),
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
