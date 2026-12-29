import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { inLanguage } from "language/server";
import { openNorthdeskDatabase } from "../core/database.ts";
import { stored } from "../core/stored.ts";
import { openScenarioStore } from "./databaseStore.ts";
import { checkTranscript, runToolChecks } from "./run.ts";
import { firstIssue, transcriptImport } from "./schema.ts";
import { ADDED_DIR, loadSeedScenarios, SEED_FILE, toSeedJson } from "./seed.ts";
import { createMemoryScenarioStore, type ScenarioStore } from "./store.ts";
import type { Scenario, ScenarioRun } from "./types.ts";
import { addOnVariety, renderVariety } from "./variety.ts";

const USAGE = `Usage:
  bun run scenarios [--id SCN-012] [--category <name>]   run the tool-level checks; exits 1 when one fails
  bun run scenarios --no-save                          the same checks on the repo's scenarios, without a database
  bun run scenarios --variety                          how post-order add-ons vary by customer, basket and exclusion
  bun run scenarios:import <file> [--id SCN-012]         check a transcript played elsewhere (JSON, see README)
  bun run scenarios:export [--out <file>]                write the scenarios added in this workspace to JSON

The workspace is in the shared Postgres; DATABASE_URL points to another one.`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function flag(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith("--")) fail(`${name} needs a value\n\n${USAGE}`);
  return value;
}

function pad(text: string, width: number): string {
  return text.length > width ? `${text.slice(0, width - 1)}…` : text.padEnd(width);
}

function printRun(scenario: Scenario, run: ScenarioRun) {
  const passed = run.results.filter((result) => result.pass).length;
  console.log(
    `${pad(scenario.id, 8)} ${pad(run.status, 9)} ${pad(`${passed}/${run.results.length}`, 6)} ${pad(scenario.category, 20)} ${pad(scenario.status, 9)} ${scenario.title}`,
  );
  for (const result of run.results.filter((item) => !item.pass)) {
    console.log(`         expected: ${result.expected}\n         actual:   ${result.actual}`);
  }
  for (const note of run.notes) console.log(`         note: ${note}`);
}

async function runChecks(store: ScenarioStore, args: string[]) {
  const only = flag(args, "--id")?.toUpperCase();
  const category = flag(args, "--category");
  const scenarios = (await store.list()).filter((scenario) => (!only || scenario.id === only) && (!category || scenario.category === category));
  if (scenarios.length === 0) fail(only ? `No scenario ${only}` : `No scenario in category "${category}"`);
  console.log(`${pad("ID", 8)} ${pad("RESULT", 9)} ${pad("PASS", 6)} ${pad("CATEGORY", 20)} ${pad("REVIEW", 9)} TITLE`);
  const counts = { pass: 0, fail: 0, "no checks": 0, "not run": 0 };
  for (const scenario of scenarios) {
    const run = await store.addRun(await runToolChecks(scenario));
    counts[run.status] += 1;
    printRun(scenario, run);
  }
  console.log(`\n${scenarios.length} scenarios: ${counts.pass} passed, ${counts.fail} failed, ${counts["no checks"]} with no tool-level expectations.`);
  if (counts.fail > 0) process.exit(1);
}

async function importTranscript(store: ScenarioStore, args: string[]) {
  const file = args.find((arg, index) => !arg.startsWith("--") && args[index - 1] !== "--id");
  if (!file) fail(`Give the transcript file.\n\n${USAGE}`);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(resolve(file), "utf8"));
  } catch (error) {
    fail(`Cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const entries = Array.isArray(raw) ? raw : [raw];
  let failed = false;
  for (const [index, entry] of entries.entries()) {
    const parsed = transcriptImport.safeParse(entry);
    if (!parsed.success) fail(`${file}, transcript ${index + 1}: ${firstIssue(parsed.error)}`);
    const scenarioId = flag(args, "--id") ?? parsed.data.scenarioId;
    if (!scenarioId) fail(`${file}, transcript ${index + 1}: name the scenario with "scenarioId" or --id`);
    const scenario = await store.get(scenarioId);
    if (!scenario) fail(`No scenario ${scenarioId}`);
    const run = await store.addRun(await checkTranscript(scenario, parsed.data.turns, parsed.data.playedBy));
    console.log(`${run.id} (played by ${run.playedBy})`);
    printRun(scenario, run);
    if (run.status === "fail") failed = true;
  }
  if (failed) process.exit(1);
}

async function exportAdded(store: ScenarioStore, args: string[]) {
  const out = resolve(flag(args, "--out") ?? join(ADDED_DIR, "added.json"));
  const added = (await store.list()).filter((scenario) => scenario.origin === "added");
  if (added.length === 0) {
    console.log("No scenario was added in this workspace; nothing to export.");
    return;
  }
  // A seed id in the export would make the seed loader refuse both files.
  const seedIds = new Set(loadSeedScenarios(SEED_FILE, ADDED_DIR, out).map((scenario) => scenario.id));
  const clashes = added.filter((scenario) => seedIds.has(scenario.id));
  if (clashes.length) fail(`These ids are already in the repo's scenario files: ${clashes.map((scenario) => scenario.id).join(", ")}`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, toSeedJson(added));
  console.log(`Wrote ${added.length} scenario${added.length === 1 ? "" : "s"} to ${out}. Commit it to share them; they load as seed scenarios.`);
}

const [command = "run", ...args] = process.argv.slice(2);
if (command === "--help" || args.includes("--help")) fail(USAGE);
if (!["run", "import", "export"].includes(command)) fail(USAGE);

if (command === "run" && args.includes("--variety")) {
  console.log(renderVariety(await addOnVariety()));
  process.exit(0);
}

const database = command === "run" && args.includes("--no-save") ? undefined : openNorthdeskDatabase();
try {
  const seed = loadSeedScenarios();
  const store = database ? await openScenarioStore(database, seed) : stored(createMemoryScenarioStore(seed));
  await inLanguage("en", async () => {
    if (command === "run") await runChecks(store, args);
    else if (command === "import") await importTranscript(store, args);
    else await exportAdded(store, args);
  });
} finally {
  await database?.close();
}
