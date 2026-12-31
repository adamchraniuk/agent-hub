import { say } from "language";
import { reactive } from "vue";
import type { Names } from "../../../../api/src/scenarios/describe.ts";
import type {
  RunMode,
  RunStatus,
  RunSummary,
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
  proposed: say("do przejrzenia", "to review"),
  reviewed: say("zatwierdzony", "reviewed"),
  disputed: say("zakwestionowany", "disputed"),
};
export const STATUS_TONES: Record<ScenarioStatus, string> = { proposed: "", reviewed: "ok", disputed: "bad" };

export const MODE_LABELS: Record<RunMode, string> = {
  tools: say("Sprawdzenie narzędzi", "Tool check"),
  model: say("Rozmowa z modelem", "Talk with the model"),
  transcript: say("Wczytana rozmowa", "Imported talk"),
};

const CATEGORIES: Record<string, string> = {
  "add-ons": "dodatki",
  ambiguous: "niejasne pytania",
  availability: "dostępność",
  compatibility: "zgodność z drukarką",
  delivery: "dostawa",
  devices: "urządzenia",
  formats: "formaty",
  identification: "rozpoznanie klienta",
  language: "język",
  "multi-product": "kilka produktów",
  "no-quantity": "bez ilości",
  "not-sold": "czego nie ma w ofercie",
  "order-request": "prośba o zamówienie",
  "past-orders": "wcześniejsze zamówienia",
  "post-order": "po zamówieniu",
  prices: "ceny",
  security: "bezpieczeństwo",
  synonyms: "potoczne nazwy",
  "top-up": "dopisanie do prośby",
  units: "jednostki",
  unknown: "nieznane produkty",
  variants: "odmiany produktu",
};
export const categoryName = (category: string) => say(CATEGORIES[category] ?? category, category.replaceAll("-", " "));

export const playedByName = (playedBy: string) => (playedBy === "deterministic tools" ? say("same narzędzia", playedBy) : playedBy);

export const RUN_LABELS: Record<RunStatus, string> = {
  pass: say("zaliczone", "passed"),
  fail: say("niezaliczone", "failed"),
  "not run": say("nie uruchomiono", "not run"),
  "no checks": say("brak sprawdzeń", "nothing to check"),
};

export const RUN_TONES: Record<RunStatus, string> = { pass: "ok", fail: "bad", "not run": "warn", "no checks": "" };

const SHORT: Record<RunMode, string> = { tools: say("narzędzia", "tools"), model: say("rozmowa z modelem", "talk with the model"), transcript: say("wczytana rozmowa", "imported talk") };

/** What the last run of each kind gave, in words; a kind that never ran is left out. */
export function resultsOf(latest: Partial<Record<RunMode, RunSummary>>): { id: RunMode; text: string; tone: string }[] {
  return (["tools", "model", "transcript"] as const).flatMap((id) => {
    const run = latest[id];
    if (!run || run.status === "no checks") return [];
    const count = run.status === "fail" ? say(` ${run.failed} z ${run.passed + run.failed}`, ` ${run.failed} of ${run.passed + run.failed}`) : "";
    return [{ id, text: `${SHORT[id]}: ${RUN_LABELS[run.status]}${count}`, tone: RUN_TONES[run.status] }];
  });
}

export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}
