import type { LanguageModel } from "ai";
import type { z } from "zod";
import { checkTranscript, runToolChecks, runWithModel } from "./run.ts";
import {
  firstIssue,
  runAllBody,
  runBody,
  scenarioDraft,
  scenarioPatch,
  suggestBody,
  transcriptImport,
} from "./schema.ts";
import type { ScenarioStore } from "./store.ts";
import { suggestExpectations } from "./suggest.ts";
import { buildRunMeta } from "../eval/runMeta.ts";
import { classify, compareBatches } from "./compare.ts";
import type {
  BatchDetail,
  BatchSummary,
  RunAllSummary,
  ScenarioDetail,
  ScenarioDraft,
  ScenarioHistoryEntry,
  ScenarioPatch,
  ScenariosConfig,
} from "./types.ts";
import { CUSTOMERS, PRODUCTS } from "../data.ts";
import { DEFAULT_TODAY, TOOL_NAMES } from "./world.ts";

export type ScenarioDeps = {
  store: ScenarioStore;
  /** The chat model (CHAT_MODEL) and its spec; absent when none is configured. */
  model?: { model: LanguageModel; spec: string };
  now?: () => Date;
};

function fail(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

async function parse<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<{ data: z.infer<Schema> } | { response: Response }> {
  const raw = await request.json().catch(() => undefined);
  if (raw === undefined) return { response: fail(400, "Invalid request: the body must be JSON") };
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { data: parsed.data };
  return { response: fail(400, `Invalid request: ${firstIssue(parsed.error)}`) };
}

/** The scenario's results in every batch it was part of, newest first, classified against the baseline in force. */
export function scenarioHistory(store: ScenarioStore, scenarioId: string): ScenarioHistoryEntry[] {
  const baselineId = store.baselines().at(-1)?.batchId;
  const reference = baselineId ? store.getBatch(baselineId)?.scenarios[scenarioId] : undefined;
  return store.listBatches().flatMap((batch) => {
    const entry = batch.scenarios[scenarioId];
    if (!entry) return [];
    const isBaseline = batch.id === baselineId;
    return [
      {
        batchId: batch.id,
        createdAt: batch.createdAt,
        model: batch.meta.model,
        promptHash: batch.meta.promptHash,
        runs: entry.runs,
        passed: entry.passed,
        notRun: entry.notRun,
        isBaseline,
        ...(reference && !isBaseline && { class: classify(reference, entry) }),
      },
    ];
  });
}

function categories(store: ScenarioStore): string[] {
  return [...new Set(store.list().map((scenario) => scenario.category))].sort();
}

/** `path` is what follows `/api/scenarios`. Returns `undefined` for a route it does not know. */
export async function handleScenarios(request: Request, path: string[], deps: ScenarioDeps): Promise<Response | undefined> {
  const { store } = deps;
  const now = deps.now ?? (() => new Date());
  const [first, action] = path;
  const id = first === undefined ? undefined : decodeURIComponent(first);
  const method = request.method;

  if (!id && method === "GET") return Response.json(store.summaries());
  if (!id && method === "POST") {
    const body = await parse(request, scenarioDraft);
    if ("response" in body) return body.response;
    return Response.json(store.create(body.data as ScenarioDraft), { status: 201 });
  }

  if (id === "config" && !action && method === "GET") {
    const config: ScenariosConfig = {
      ...(deps.model && { model: deps.model.spec }),
      defaultToday: DEFAULT_TODAY,
      categories: categories(store),
      tools: TOOL_NAMES,
      products: PRODUCTS.map(({ sku, namePl, name, category }) => ({ sku, namePl, name, category })),
      customers: CUSTOMERS.map(({ id, company, city }) => ({ id, company, city })),
    };
    return Response.json(config);
  }

  if (id === "suggest-expectations" && !action && method === "POST") {
    const body = await parse(request, suggestBody);
    if ("response" in body) return body.response;
    const turns = body.data.turns.filter((turn) => turn.text.trim());
    if (turns.length === 0) return fail(400, "Invalid request: write at least one customer message first");
    return Response.json(await suggestExpectations(body.data.turns, body.data.today ?? DEFAULT_TODAY));
  }

  if (id === "batches") {
    const [, batchId, batchAction] = path;
    const baselineId = store.baselines().at(-1)?.batchId;
    const baseline = baselineId ? store.getBatch(baselineId) : undefined;
    if (!batchId && method === "GET") {
      const list: BatchSummary[] = store.listBatches().map((batch) => {
        const tallies = Object.values(batch.scenarios);
        const comparison = baseline && baseline.id !== batch.id ? compareBatches(baseline, batch) : undefined;
        return {
          id: batch.id,
          createdAt: batch.createdAt,
          ...(batch.finishedAt && { finishedAt: batch.finishedAt }),
          status: batch.status,
          meta: batch.meta,
          scenarioCount: tallies.length,
          runs: tallies.reduce((sum, item) => sum + item.runs, 0),
          passed: tallies.reduce((sum, item) => sum + item.passed, 0),
          isBaseline: batch.id === baselineId,
          ...(comparison && { comparison: { baselineId: comparison.baselineId, changed: comparison.changed, counts: comparison.counts } }),
        };
      });
      return Response.json(list);
    }
    const batch = batchId ? store.getBatch(decodeURIComponent(batchId)) : undefined;
    if (!batch) return fail(404, `Not found: batch ${batchId}`);
    if (!batchAction && method === "GET") {
      const detail: BatchDetail = {
        batch,
        isBaseline: batch.id === baselineId,
        baselines: store.baselines(),
        ...(baseline && baseline.id !== batch.id && { comparison: compareBatches(baseline, batch) }),
      };
      return Response.json(detail);
    }
    if (batchAction === "baseline" && method === "POST") {
      return Response.json(store.setBaseline(batch.id, now().toISOString()));
    }
    return undefined;
  }

  if (id === "run-all" && !action && method === "POST") {
    const body = await parse(request, runAllBody);
    if ("response" in body) return body.response;
    let passed = 0;
    let failed = 0;
    let noChecks = 0;
    const scenarios = store.list();
    for (const scenario of scenarios) {
      const run = store.addRun(await runToolChecks(scenario, now()));
      if (run.status === "pass") passed += 1;
      else if (run.status === "fail") failed += 1;
      else noChecks += 1;
    }
    const summary: RunAllSummary = { mode: "tools", ran: scenarios.length, passed, failed, noChecks, summaries: store.summaries() };
    return Response.json(summary);
  }

  if (!id) return undefined;
  const scenario = store.get(id);
  if (!scenario) return fail(404, `Not found: scenario ${id}`);

  if (!action && method === "GET") {
    const detail: ScenarioDetail = { scenario, runs: store.runs(scenario.id), history: scenarioHistory(store, scenario.id) };
    return Response.json(detail);
  }
  if (!action && (method === "POST" || method === "PATCH")) {
    const body = await parse(request, scenarioPatch);
    if ("response" in body) return body.response;
    return Response.json(store.update(scenario.id, body.data as ScenarioPatch));
  }
  if (!action && method === "DELETE") {
    const result = store.remove(scenario.id);
    if (result === "seed") {
      return fail(409, "Seed scenarios ship with the repo and cannot be deleted here. Mark it disputed with a note instead.");
    }
    return Response.json({ ok: true });
  }

  if (action === "run" && method === "POST") {
    const body = await parse(request, runBody);
    if ("response" in body) return body.response;
    if (body.data.mode === "tools") return Response.json(store.addRun(await runToolChecks(scenario, now())));
    if (!deps.model) return fail(503, "No chat model is configured. Set CHAT_MODEL and its provider key in .env.");
    const meta = buildRunMeta(deps.model.spec, { now: now() });
    const run = await runWithModel(scenario, deps.model.model, deps.model.spec, now);
    return Response.json(store.addRun({ ...run, meta: { ...meta, finishedAt: now().toISOString() } }));
  }

  if (action === "runs" && method === "POST") {
    const body = await parse(request, transcriptImport);
    if ("response" in body) return body.response;
    if (body.data.scenarioId && body.data.scenarioId.trim().toUpperCase() !== scenario.id) {
      return fail(400, `Invalid request: the transcript is for ${body.data.scenarioId}, not ${scenario.id}`);
    }
    const meta = buildRunMeta(`transcript: ${body.data.playedBy}`, { now: now() });
    return Response.json(store.addRun({ ...(await checkTranscript(scenario, body.data.turns, body.data.playedBy, now())), meta }));
  }

  return undefined;
}
