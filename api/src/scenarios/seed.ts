import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { firstIssue, seedScenario } from "./schema.ts";
import { normalizeExpectations } from "./store.ts";
import type { Scenario } from "./types.ts";
import { DEFAULT_TODAY } from "./world.ts";

export const DATA_DIR = fileURLToPath(new URL("../../../data", import.meta.url));
export const SEED_FILE = join(DATA_DIR, "agent-scenarios.json");
/** Scenarios exported from a workspace with `bun run scenarios:export`, committed so everyone gets them. */
export const ADDED_DIR = join(DATA_DIR, "scenarios");

const SEED_TIME = `${DEFAULT_TODAY}T00:00:00.000Z`;

export function parseSeed(raw: unknown, source: string): Scenario[] {
  if (!Array.isArray(raw)) throw new Error(`${source}: expected a JSON array of scenarios`);
  return raw.map((entry, index) => {
    const parsed = seedScenario.safeParse(entry);
    if (!parsed.success) throw new Error(`${source}, scenario ${index + 1}: ${firstIssue(parsed.error)}`);
    const { createdAt, updatedAt, hint, setup, ...scenario } = parsed.data;
    return {
      ...scenario,
      expectations: normalizeExpectations(scenario.expectations as Scenario["expectations"]),
      note: scenario.note ?? "",
      today: scenario.today ?? DEFAULT_TODAY,
      ...(hint && { hint }),
      ...(setup && { setup }),
      origin: "seed",
      createdAt: createdAt ?? SEED_TIME,
      updatedAt: updatedAt ?? createdAt ?? SEED_TIME,
    } satisfies Scenario;
  });
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

/** data/agent-scenarios.json and every data/scenarios/*.json; a duplicate id is an error, not a silent override. */
export function loadSeedScenarios(seedFile = SEED_FILE, addedDir = ADDED_DIR, skip?: string): Scenario[] {
  const added = existsSync(addedDir) ? readdirSync(addedDir).filter((name) => name.endsWith(".json")).sort().map((name) => join(addedDir, name)) : [];
  const files = [seedFile, ...added].filter((file) => file !== skip);
  const all: Scenario[] = [];
  const seen = new Map<string, string>();
  for (const file of files) {
    for (const scenario of parseSeed(readJson(file), file)) {
      const earlier = seen.get(scenario.id);
      if (earlier) throw new Error(`${scenario.id} is in both ${earlier} and ${file}`);
      seen.set(scenario.id, file);
      all.push(scenario);
    }
  }
  return all;
}

/** The JSON form of scenarios for the repo: definitions only, no runs. */
export function toSeedJson(scenarios: Scenario[]): string {
  const entries = scenarios.map(({ origin: _origin, ...scenario }) => scenario);
  return `${JSON.stringify(entries, null, 2)}\n`;
}
