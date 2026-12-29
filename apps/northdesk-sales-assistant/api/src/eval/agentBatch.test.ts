import { expect, test } from "bun:test";
import { MockLanguageModelV4 } from "ai/test";
import { z } from "zod";
import { classify } from "../scenarios/compare.ts";
import { CLOCK } from "../core/tokens.ts";
import { SCENARIO_STORE } from "../scenarios/tokens.ts";
import { openApp } from "../testing/app.ts";
import { callsTool, says, scriptedModel } from "../scenarios/scriptedModel.ts";
import { stored } from "../core/stored.ts";
import { createMemoryScenarioStore } from "../scenarios/store.ts";
import type { BatchDetail, BatchSummary, RunMeta, Scenario, ScenarioDetail } from "../scenarios/types.ts";
import { agentCli, type CliDeps } from "./agentBatch.ts";
import { gitState, promptHash, toolsHash } from "./runMeta.ts";

const AT = "2026-12-17T00:00:00.000Z";

function scenario(id: string, title: string): Scenario {
  return {
    id,
    title,
    category: "availability",
    turns: [{ text: "40 segregatorów 7,5 cm" }],
    expectations: {
      tools: [],
      conversation: [
        { id: "c1", kind: "calls", tool: "checkAvailability", args: { quantity: { equals: 40 } } },
        { id: "c2", kind: "language", language: "pl" },
      ],
    },
    status: "proposed",
    origin: "seed",
    note: "",
    today: "2026-12-17",
    createdAt: AT,
    updatedAt: AT,
  };
}

const good = () => scriptedModel([callsTool("checkAvailability", { product: "segregatory 7,5 cm", quantity: 40 }), says("Mamy 40 segregatorów od ręki.")]);
const bad = () => scriptedModel([says("Nie wiem, proszę zadzwonić.")]);

type Plan = Record<string, (round: number) => "good" | "bad">;

function harness(seed: Scenario[]) {
  const store = stored(createMemoryScenarioStore(seed, () => new Date(AT)));
  const files = new Map<string, string>();
  const lines: string[] = [];
  let clock = Date.parse("2026-12-17T10:00:00Z");
  let prompt = "prompt-a";
  const rounds = new Map<string, number>();
  let plan: Plan = {};
  const meta = (now: Date): RunMeta => ({
    git: { commit: "abc123", dirty: false },
    promptHash: prompt,
    toolsHash: "tools-a",
    model: "scripted:test",
    startedAt: now.toISOString(),
  });
  const deps: CliDeps = {
    store,
    model: () => ({
      ok: true,
      spec: "scripted:test",
      model: (item: Scenario) => {
        const round = rounds.get(item.id) ?? 0;
        rounds.set(item.id, round + 1);
        return (plan[item.id]?.(round) ?? "good") === "good" ? good() : bad();
      },
    }),
    write: async (path, text) => {
      files.set(path, text);
    },
    log: (line) => lines.push(line),
    now: () => new Date((clock += 60_000)),
    meta,
  };
  return {
    store,
    files,
    lines,
    run: (args: string[], nextPlan: Plan = {}) => {
      plan = nextPlan;
      rounds.clear();
      return agentCli(args, deps);
    },
    changePrompt: (hash: string) => {
      prompt = hash;
    },
  };
}

test("a broken scenario after a baseline is a regression, names the failing check and fails the command", async () => {
  const h = harness([scenario("SCN-001", "Segregatory"), scenario("SCN-002", "Inne")]);
  expect(await h.run(["--repeat", "2"])).toBe(0);
  expect(h.lines.at(-1)).toBe("No baseline yet. If this run is the reference, set it: bun run eval:agent --set-baseline B-0001");
  expect(await h.run(["--set-baseline", "latest"])).toBe(0);

  const code = await h.run(["--repeat", "2"], { "SCN-001": () => "bad" });

  expect(code).toBe(1);
  const report = h.files.get("evals/agent-comparison.md") ?? "";
  expect(report).toContain("| SCN-001 Segregatory | regression | 2/2 | 0/2 | now fails: Calls checkAvailability with quantity = 40 (2/2 → 0/2) |");
  expect(report).toContain("Result: 1 regression, 0 fixed, 0 flaky, 0 new, 0 removed, 0 not run, 1 unchanged.");
  expect(h.files.get("evals/results/agent/B-0002.json")).toContain('"passed": 0');
  expect(h.files.get("evals/agent-results.md")).toContain("| SCN-001 Segregatory | availability | 0/2 |");
  expect(await h.run(["--compare", "latest", "--max-regressions", "1"])).toBe(0);
});

test("runs that disagree are flaky; with one run a single failure is flaky, never a regression", async () => {
  const h = harness([scenario("SCN-001", "Segregatory")]);
  await h.run(["--repeat", "3"]);
  await h.run(["--set-baseline", "B-0001"]);

  expect(await h.run(["--repeat", "3"], { "SCN-001": (round) => (round === 1 ? "bad" : "good") })).toBe(0);
  expect(h.files.get("evals/agent-comparison.md")).toContain("| SCN-001 Segregatory | flaky | 3/3 | 2/3 |");

  expect(await h.run(["--repeat", "1"], { "SCN-001": () => "bad" })).toBe(0);
  expect(h.files.get("evals/agent-comparison.md")).toContain("| SCN-001 Segregatory | flaky | 3/3 | 0/1 |");
  expect(classify({ runs: 1, passed: 0 }, { runs: 2, passed: 2 })).toBe("fixed");
  expect(classify({ runs: 3, passed: 1 }, { runs: 3, passed: 0 })).toBe("unchanged");
});

test("a changed prompt hash is reported as what changed, next to the results", async () => {
  const h = harness([scenario("SCN-001", "Segregatory")]);
  await h.run([]);
  await h.run(["--set-baseline", "latest"]);
  h.changePrompt("prompt-b");
  await h.run([]);
  expect(h.files.get("evals/agent-comparison.md")).toContain("What changed: system prompt changed (prompt-a → prompt-b).");
});

test("scenarios only in the baseline are removed, only in the new batch new", async () => {
  const h = harness([scenario("SCN-001", "Segregatory"), scenario("SCN-002", "Inne"), scenario("SCN-003", "Nowy")]);
  await h.run(["--id", "SCN-001,SCN-002"]);
  await h.run(["--set-baseline", "latest"]);
  await h.run(["--id", "SCN-001,SCN-003"]);
  const report = h.files.get("evals/agent-comparison.md") ?? "";
  expect(report).toContain("| SCN-002 Inne | removed | 1/1 | – |");
  expect(report).toContain("| SCN-003 Nowy | new | – | 1/1 |");
  expect(report).toContain("What changed: the set of scenarios or their content changed.");
});

test("baselines keep their history; --compare takes another baseline; bad arguments exit 2", async () => {
  const h = harness([scenario("SCN-001", "Segregatory")]);
  await h.run([]);
  await h.run(["--set-baseline", "latest"]);
  await h.run([], { "SCN-001": () => "bad" });
  await h.run(["--set-baseline", "B-0002"]);
  expect((await h.store.baselines()).map((mark) => mark.batchId)).toEqual(["B-0001", "B-0002"]);
  expect(await h.run(["--compare", "B-0002", "--baseline", "B-0001"])).toBe(0);
  expect(h.files.get("evals/agent-comparison.md")).toContain("| SCN-001 Segregatory | flaky | 1/1 | 0/1 |");
  expect(await h.run(["--set-baseline", "B-0404"])).toBe(2);
  expect(await h.run(["--repeat", "0"])).toBe(2);
});

test("a provider limit is retried with backoff, then 'not run'; not-run scenarios are not compared as failures", async () => {
  const h = harness([scenario("SCN-001", "Segregatory")]);
  await h.run([]);
  await h.run(["--set-baseline", "latest"]);
  const limited = Object.assign(new Error("Too many requests"), { statusCode: 429 });
  const waits: number[] = [];
  const store = h.store;
  const code = await agentCli([], {
    store,
    model: () => ({ ok: true, spec: "scripted:limited", model: new MockLanguageModelV4({ doStream: async () => Promise.reject(limited) }) }),
    write: async (path, text) => {
      h.files.set(path, text);
    },
    log: () => undefined,
    sleep: async (ms) => {
      waits.push(ms);
    },
    meta: (now) => ({ git: { commit: null, dirty: null }, promptHash: "p", toolsHash: "t", model: "scripted:limited", startedAt: now.toISOString() }),
  });
  expect(code).toBe(0);
  expect(waits).toEqual([20_000, 40_000, 60_000]);
  expect((await store.getBatch("B-0002"))?.scenarios["SCN-001"]).toMatchObject({ runs: 0, notRun: 1 });
  expect(h.files.get("evals/agent-comparison.md")).toContain("| SCN-001 Segregatory | not run | 1/1 | 0/0 |");
});

test("routes: batches with their comparison, setting a baseline, a scenario's history across batches", async () => {
  const h = harness([scenario("SCN-001", "Segregatory")]);
  await h.run(["--repeat", "2"]);
  await h.run(["--set-baseline", "latest"]);
  await h.run(["--repeat", "2"], { "SCN-001": () => "bad" });
  const app = await openApp(new Map<symbol, unknown>([[SCENARIO_STORE, h.store], [CLOCK, () => new Date(AT)]]));
  const send = async <Body>(method: string, path: string) => (await app.send<Body>(method, `scenarios/${path}`)).body;

  const list = await send<BatchSummary[]>("GET", "batches");
  expect(list.map((item) => [item.id, item.isBaseline, item.comparison?.counts.regression])).toEqual([
    ["B-0002", false, 1],
    ["B-0001", true, undefined],
  ]);
  const detail = await send<BatchDetail>("GET", "batches/B-0002");
  expect(detail.comparison?.scenarios[0]).toMatchObject({ class: "regression", expectations: [{ expectationId: "c1", change: "started_failing" }] });
  const history = await send<ScenarioDetail>("GET", "SCN-001");
  expect(history.history?.map((entry) => [entry.batchId, entry.passed, entry.runs, entry.class ?? "baseline"])).toEqual([
    ["B-0002", 0, 2, "regression"],
    ["B-0001", 2, 2, "baseline"],
  ]);
  expect(history.runs[0]).toMatchObject({ batchId: "B-0002", meta: { promptHash: "prompt-a", model: "scripted:test" } });

  expect(await send("POST", "batches/B-0002/baseline")).toMatchObject({ batchId: "B-0002" });
  expect((await send<BatchSummary[]>("GET", "batches"))[0]?.isBaseline).toBe(true);
});

test("run metadata: the prompt hash ignores the date, the tools hash follows descriptions and schemas, git is read once", () => {
  const render = (today: Date) => `Today is ${today.toISOString()}. Be polite.`;
  expect(promptHash(render)).toBe(promptHash(render));
  expect(promptHash(render)).not.toBe(promptHash((today) => `${render(today)} Be brief.`));
  expect(promptHash()).toMatch(/^[0-9a-f]{12}$/);

  const tools = { find: { description: "Finds", inputSchema: z.object({ query: z.string() }) } };
  expect(toolsHash(tools)).toBe(toolsHash({ ...tools }));
  expect(toolsHash(tools)).not.toBe(toolsHash({ find: { ...tools.find, description: "Finds products" } }));
  expect(toolsHash(tools)).not.toBe(toolsHash({ find: { ...tools.find, inputSchema: z.object({ query: z.string().max(10) }) } }));

  expect(gitState(() => ({ ok: false, stdout: "" }))).toEqual({ commit: null, dirty: null });
  const fake = (command: string[]) => ({ ok: true, stdout: command.includes("rev-parse") ? "0123456789abcdef\n" : " M README.md\n" });
  expect(gitState(fake)).toEqual({ commit: "0123456789ab", dirty: true });
});
