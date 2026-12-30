import { evalUsage } from "model-usage";
import { resolveModel } from "../server/src/llm.ts";

export const CONCURRENCY = 4;

function flag(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index > 0 ? process.argv[index + 1] : undefined;
}

const spec = flag("--model") ?? process.env.TRANSLATE_MODEL;
/** Requests per minute; free API tiers (e.g. Gemini, 15/min) fail the run without it. */
const rpm = Number(flag("--rpm") ?? 0);
evalUsage();
const model = resolveModel(spec, "TRANSLATE_MODEL", process.env);
if (!model.ok) {
  console.error(model.reason.en);
  process.exit(1);
}
export const { model: languageModel, spec: modelSpec } = model;

/** Runs every case, a few at a time, and prints a dot or an F for each. */
export async function runAll<C, O extends { problems: string[] }>(all: C[], runCase: (testCase: C) => Promise<O>): Promise<O[]> {
  const outcomes: O[] = new Array(all.length);
  let next = 0;
  let nextStart = performance.now();
  const interval = rpm > 0 ? 60_000 / rpm : 0;
  async function worker() {
    while (next < all.length) {
      const index = next++;
      const wait = nextStart - performance.now();
      nextStart = Math.max(nextStart, performance.now()) + interval;
      if (wait > 0) await Bun.sleep(wait);
      const outcome = await runCase(all[index]!);
      outcomes[index] = outcome;
      process.stdout.write(outcome.problems.length === 0 ? "." : "F");
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  process.stdout.write("\n");
  return outcomes;
}

/** Quoted words of the text itself do not count. */
export function wrongLanguage(texts: string[], expected: "pl" | "en"): string[] {
  const other = expected === "en" ? /[ąćęłńóśźż]|\b(?:brak|przecinek|liczba|forma|zapis)\b/i : /\b(?:the|typo|missing|spelling|agreement|wrong|means|should|word)\b/i;
  return texts.filter((text) => other.test(text.replace(/["„“”‘'«»][^"„“”‘’'«»]*["”“’'»]/g, ""))).map((text) => `not in ${expected}: ${text}`);
}

export const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\n/g, "⏎");

export function latency(outcomes: { ms: number }[]): string {
  const sorted = outcomes.map((outcome) => outcome.ms).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  return `median ${Math.round(median)} ms, slowest ${Math.round(sorted.at(-1) ?? 0)} ms (${CONCURRENCY} calls at a time)`;
}
