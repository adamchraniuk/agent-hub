import { createHash } from "node:crypto";
import { isoDay } from "../backoffice/availability.ts";
import type { Stored } from "../core/stored.ts";
import { describeConversationExpectation } from "./describe.ts";
import type { NewRun } from "./run.ts";
import type {
  BaselineMark,
  Batch,
  BatchMeta,
  ConversationExpectation,
  RunSummary,
  Scenario,
  ScenarioDraft,
  ScenarioPatch,
  ScenarioRun,
  ScenarioSummary,
  ToolExpectation,
  WithoutId,
} from "./types.ts";
import { DEFAULT_TODAY } from "./world.ts";

/**
 * Older runs of the same scenario and mode are dropped beyond this; the latest is what the list and the page show.
 * Model runs keep more because a batch with --repeat adds several at once; batch tallies do not depend on them.
 */
export const RUNS_KEPT_PER_MODE = 10;
export const MODEL_RUNS_KEPT = 30;

export type ScenarioSnapshot = {
  scenarios: Scenario[];
  runs: ScenarioRun[];
  lastScenarioNumber: number;
  lastRunNumber: number;
  /** Per seed id, the hash of the seed content last written into this workspace. Absent in workspaces saved before it existed. */
  seedApplied?: Record<string, string>;
  batches?: Batch[];
  /** Every baseline ever set, oldest first; the last one is in force. */
  baselines?: BaselineMark[];
  lastBatchNumber?: number;
};

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, item]) => [name, stable(item)]),
    );
  }
  return value;
}

function hash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(stable(value))).digest("hex").slice(0, 16);
}

/** What a person can change about a scenario; timestamps, origin and runs are not part of it. */
export function contentHash(scenario: Scenario): string {
  const { title, category, turns, expectations, status, note, today, hint, setup } = scenario;
  return hash({ title, category, turns, expectations, status, note, today, hint, setup });
}

function definitionHash(scenario: Scenario): string {
  const { title, category, turns, expectations, today, hint, setup } = scenario;
  const confirmed = {
    tools: expectations.tools.map(({ suggested: _suggested, ...item }) => item),
    conversation: expectations.conversation.map(({ suggested: _suggested, ...item }) => item),
  };
  return hash({ title, category, turns, expectations: confirmed, today, hint, setup });
}

export interface ScenarioWorkspace {
  list(): Scenario[];
  get(id: string): Scenario | undefined;
  create(draft: ScenarioDraft): Scenario;
  /** Setting the status to `reviewed` confirms every suggested expectation. */
  update(id: string, patch: ScenarioPatch): Scenario | undefined;
  /** Seed scenarios ship with the repo and come back on the next start, so only added ones can be deleted. */
  remove(id: string): "removed" | "not_found" | "seed";
  addRun(run: NewRun): ScenarioRun;
  /** Newest first. */
  runs(scenarioId: string): ScenarioRun[];
  summaries(): ScenarioSummary[];
  /** Starts a batch for these scenarios; runs added with its id are tallied into it. */
  createBatch(meta: BatchMeta, scenarios: Scenario[]): Batch;
  finishBatch(id: string, finishedAt: string): Batch | undefined;
  /** Newest first. */
  listBatches(): Batch[];
  getBatch(id: string): Batch | undefined;
  /** Undefined when there is no such batch. */
  setBaseline(id: string, setAt: string): BaselineMark | undefined;
  /** Oldest first; the last is the baseline in force. */
  baselines(): BaselineMark[];
}

export type ScenarioStore = Stored<ScenarioWorkspace>;

function key(id: string): string {
  return id.trim().toUpperCase();
}

function numbered(prefix: string, number: number, width: number): string {
  return `${prefix}-${String(number).padStart(width, "0")}`;
}

function withIds<Expectation extends { id?: string }>(items: Expectation[], prefix: string): (Expectation & { id: string })[] {
  const taken = new Set(items.flatMap((item) => (item.id ? [item.id] : [])));
  let next = 1;
  const seen = new Set<string>();
  return items.map((item) => {
    if (item.id && !seen.has(item.id)) {
      seen.add(item.id);
      return { ...item, id: item.id };
    }
    while (taken.has(`${prefix}${next}`) || seen.has(`${prefix}${next}`)) next += 1;
    const id = `${prefix}${next}`;
    seen.add(id);
    return { ...item, id };
  });
}

export function normalizeExpectations(expectations: ScenarioDraft["expectations"]): Scenario["expectations"] {
  return {
    tools: withIds(expectations.tools as WithoutId<ToolExpectation>[], "t") as ToolExpectation[],
    conversation: withIds(expectations.conversation as WithoutId<ConversationExpectation>[], "c") as ConversationExpectation[],
  };
}

function confirmAll(expectations: Scenario["expectations"]): Scenario["expectations"] {
  const confirm = <Item extends { suggested?: boolean }>(item: Item): Item => {
    const { suggested: _suggested, ...rest } = item;
    return rest as Item;
  };
  return { tools: expectations.tools.map(confirm), conversation: expectations.conversation.map(confirm) };
}

export function summarizeRun(run: ScenarioRun): RunSummary {
  return {
    id: run.id,
    mode: run.mode,
    playedBy: run.playedBy,
    ranAt: run.ranAt,
    status: run.status,
    passed: run.results.filter((result) => result.pass).length,
    failed: run.results.filter((result) => !result.pass).length,
  };
}

export function createMemoryScenarioStore(
  seed: Scenario[] = [],
  now = () => new Date(),
  snapshot?: ScenarioSnapshot,
): ScenarioWorkspace & { snapshot(): ScenarioSnapshot } {
  const scenarios = new Map<string, Scenario>();
  for (const scenario of structuredClone(snapshot?.scenarios ?? [])) scenarios.set(key(scenario.id), scenario);
  let runs: ScenarioRun[] = structuredClone(snapshot?.runs ?? []);

  const number = (id: string) => Number(/^SCN-(\d+)$/.exec(id)?.[1] ?? 0);
  // Never reused: a deleted scenario's id must not come back as a different scenario with its old runs' meaning.
  let lastScenarioNumber = Math.max(
    snapshot?.lastScenarioNumber ?? 0,
    ...[...scenarios.values(), ...seed].map((scenario) => number(scenario.id)),
  );
  const batches: Batch[] = structuredClone(snapshot?.batches ?? []);
  const baselineMarks: BaselineMark[] = structuredClone(snapshot?.baselines ?? []);
  let lastBatchNumber = Math.max(snapshot?.lastBatchNumber ?? 0, ...batches.map((batch) => Number(/^B-(\d+)$/.exec(batch.id)?.[1] ?? 0)));
  let lastRunNumber = Math.max(snapshot?.lastRunNumber ?? 0, ...runs.map((run) => Number(/^RUN-(\d+)$/.exec(run.id)?.[1] ?? 0)));

  const seedApplied: Record<string, string> = { ...(snapshot?.seedApplied ?? {}) };
  /** Seed scenarios the repo changed after this workspace edited its copy; the copy is kept and the list says so. */
  const seedChanged = new Set<string>();

  // A seed scenario follows the repo while nobody here has touched it. "Touched" means its content differs
  // from the seed content last written in (status and note included); in a workspace saved before that was
  // recorded, it means the store ever updated it (updatedAt moved past createdAt), since every edit,
  // review or note goes through update(). Runs are not edits. When a seed copy is replaced, its tool runs
  // are dropped, since they checked expectations that no longer exist and rerun instantly; model and
  // transcript runs are kept with a note, because they cannot be repeated for free.
  // A scenario this workspace added under an id the repo now uses is either the same one, exported and
  // committed, which becomes a seed scenario, or another person's, which moves to a new id with its runs.
  for (const scenario of structuredClone(seed)) {
    const id = key(scenario.id);
    const incoming = contentHash(scenario);
    let existing = scenarios.get(id);
    if (existing?.origin === "added") {
      const same = existing.title === scenario.title && JSON.stringify(existing.turns) === JSON.stringify(scenario.turns);
      if (same) {
        existing.origin = "seed";
        seedApplied[id] = contentHash(existing);
      } else {
        lastScenarioNumber += 1;
        const moved = { ...existing, id: numbered("SCN", lastScenarioNumber, 3) };
        moved.note = `${moved.note ? `${moved.note}\n` : ""}Renumbered from ${existing.id}: the repo's scenarios now use that id.`;
        const oldId = existing.id;
        runs = runs.map((run) => (key(run.scenarioId) === key(oldId) ? { ...run, scenarioId: moved.id } : run));
        scenarios.set(key(moved.id), moved);
        scenarios.delete(id);
        existing = undefined;
      }
    }
    if (!existing) {
      scenarios.set(id, { ...scenario, origin: "seed" });
      seedApplied[id] = incoming;
      continue;
    }
    const current = contentHash(existing);
    if (current === incoming) {
      seedApplied[id] = incoming;
      continue;
    }
    const applied = seedApplied[id];
    const untouched = applied !== undefined ? current === applied : existing.updatedAt === existing.createdAt;
    if (!untouched) {
      // Without a record of what was applied, a copy that differs from the seed only in its review (status,
      // note) is the reviewer's work on an unchanged seed, not a seed that moved on.
      const movedOn = applied !== undefined ? applied !== incoming : definitionHash(existing) !== definitionHash(scenario);
      if (movedOn) seedChanged.add(id);
      continue;
    }
    scenarios.set(id, { ...scenario, origin: "seed" });
    seedApplied[id] = incoming;
    const replacedAt = isoDay(now());
    runs = runs.flatMap((run) => {
      if (key(run.scenarioId) !== id) return [run];
      if (run.mode === "tools") return [];
      return [{ ...run, notes: [...run.notes, `Checked against an earlier version of this scenario; the repo's version replaced it on ${replacedAt}.`] }];
    });
  }

  function tallyRun(run: ScenarioRun) {
    const scenario = batches.find((item) => item.id === run.batchId)?.scenarios[run.scenarioId];
    if (!scenario) return;
    if (run.status === "not run") {
      scenario.notRun += 1;
      return;
    }
    scenario.runs += 1;
    if (run.status === "pass" || run.status === "no checks") scenario.passed += 1;
    for (const result of run.results) {
      const entry = (scenario.expectations[result.expectationId] ??= { expected: result.expected, runs: 0, passed: 0 });
      entry.runs += 1;
      if (result.pass) entry.passed += 1;
    }
  }

  function sorted(): Scenario[] {
    return [...scenarios.values()].sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
  }

  function runsOf(scenarioId: string): ScenarioRun[] {
    return runs.filter((run) => key(run.scenarioId) === key(scenarioId)).sort((a, b) => b.ranAt.localeCompare(a.ranAt) || b.id.localeCompare(a.id));
  }

  function latest(scenarioId: string): ScenarioSummary["latest"] {
    const found: ScenarioSummary["latest"] = {};
    for (const run of runsOf(scenarioId)) found[run.mode] ??= summarizeRun(run);
    return found;
  }

  return {
    snapshot: () =>
      structuredClone({ scenarios: sorted(), runs, lastScenarioNumber, lastRunNumber, seedApplied, batches, baselines: baselineMarks, lastBatchNumber }),
    list: () => structuredClone(sorted()),
    get: (id) => structuredClone(scenarios.get(key(id))),
    create(draft) {
      lastScenarioNumber += 1;
      const at = now().toISOString();
      const scenario: Scenario = {
        id: numbered("SCN", lastScenarioNumber, 3),
        title: draft.title,
        category: draft.category,
        turns: structuredClone(draft.turns),
        expectations: normalizeExpectations(structuredClone(draft.expectations)),
        status: draft.status ?? "proposed",
        origin: "added",
        note: draft.note ?? "",
        today: draft.today ?? DEFAULT_TODAY,
        ...(draft.hint && { hint: structuredClone(draft.hint) }),
        ...(draft.setup && { setup: structuredClone(draft.setup) }),
        createdAt: at,
        updatedAt: at,
      };
      if (scenario.status === "reviewed") scenario.expectations = confirmAll(scenario.expectations);
      scenarios.set(key(scenario.id), scenario);
      return structuredClone(scenario);
    },
    update(id, patch) {
      const scenario = scenarios.get(key(id));
      if (!scenario) return undefined;
      if (patch.title !== undefined) scenario.title = patch.title;
      if (patch.category !== undefined) scenario.category = patch.category;
      if (patch.turns !== undefined) scenario.turns = structuredClone(patch.turns);
      if (patch.expectations !== undefined) scenario.expectations = normalizeExpectations(structuredClone(patch.expectations));
      if (patch.note !== undefined) scenario.note = patch.note;
      if (patch.hint === null) delete scenario.hint;
      else if (patch.hint !== undefined) scenario.hint = structuredClone(patch.hint);
      if (patch.setup === null) delete scenario.setup;
      else if (patch.setup !== undefined) scenario.setup = structuredClone(patch.setup);
      if (patch.status !== undefined) scenario.status = patch.status;
      if (scenario.status === "reviewed") scenario.expectations = confirmAll(scenario.expectations);
      scenario.updatedAt = now().toISOString();
      return structuredClone(scenario);
    },
    remove(id) {
      const scenario = scenarios.get(key(id));
      if (!scenario) return "not_found";
      if (scenario.origin === "seed") return "seed";
      scenarios.delete(key(id));
      runs = runs.filter((run) => key(run.scenarioId) !== key(id));
      return "removed";
    },
    addRun(input) {
      lastRunNumber += 1;
      const run: ScenarioRun = { id: numbered("RUN", lastRunNumber, 4), ...structuredClone(input) };
      runs.push(run);
      if (run.batchId) tallyRun(run);
      const sameKind = runsOf(run.scenarioId).filter((item) => item.mode === run.mode);
      const dropped = new Set(sameKind.slice(run.mode === "tools" ? RUNS_KEPT_PER_MODE : MODEL_RUNS_KEPT).map((item) => item.id));
      if (dropped.size) runs = runs.filter((item) => !dropped.has(item.id));
      return structuredClone(run);
    },
    runs: (scenarioId) => structuredClone(runsOf(scenarioId)),
    createBatch(meta, chosen) {
      lastBatchNumber += 1;
      const batch: Batch = {
        id: numbered("B", lastBatchNumber, 4),
        createdAt: meta.startedAt,
        status: "running",
        meta: structuredClone(meta),
        scenarios: Object.fromEntries(
          chosen.map((scenario) => [
            scenario.id,
            {
              title: scenario.title,
              category: scenario.category,
              contentHash: contentHash(scenario),
              runs: 0,
              passed: 0,
              notRun: 0,
              expectations: Object.fromEntries(
                scenario.expectations.conversation.map((expectation) => [
                  expectation.id,
                  { expected: describeConversationExpectation(expectation), runs: 0, passed: 0 },
                ]),
              ),
            },
          ]),
        ),
      };
      batches.push(batch);
      return structuredClone(batch);
    },
    finishBatch(id, finishedAt) {
      const batch = batches.find((item) => key(item.id) === key(id));
      if (!batch) return undefined;
      batch.status = "finished";
      batch.finishedAt = finishedAt;
      batch.meta.finishedAt = finishedAt;
      return structuredClone(batch);
    },
    listBatches: () => structuredClone([...batches].reverse()),
    getBatch: (id) => structuredClone(batches.find((item) => key(item.id) === key(id))),
    setBaseline(id, setAt) {
      const batch = batches.find((item) => key(item.id) === key(id));
      if (!batch) return undefined;
      const mark = { batchId: batch.id, setAt };
      baselineMarks.push(mark);
      return structuredClone(mark);
    },
    baselines: () => structuredClone(baselineMarks),
    summaries: () =>
      sorted().map((scenario) => ({
        id: scenario.id,
        title: scenario.title,
        category: scenario.category,
        status: scenario.status,
        origin: scenario.origin,
        updatedAt: scenario.updatedAt,
        turns: scenario.turns.length,
        toolExpectations: scenario.expectations.tools.length,
        conversationExpectations: scenario.expectations.conversation.length,
        suggested: [...scenario.expectations.tools, ...scenario.expectations.conversation].filter((item) => item.suggested).length,
        latest: latest(scenario.id),
        ...(seedChanged.has(key(scenario.id)) && { seedChanged: true }),
      })),
  };
}

