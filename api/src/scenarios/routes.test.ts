import { expect, test } from "bun:test";
import { handleScenarios, type ScenarioDeps } from "./routes.ts";
import { loadSeedScenarios } from "./seed.ts";
import { callsTool, says, scriptedModel } from "./scriptedModel.ts";
import { createMemoryScenarioStore } from "./store.ts";
import type { RunAllSummary, Scenario, ScenarioDetail, ScenarioRun, ScenariosConfig, ScenarioSummary } from "./types.ts";

const NOW = new Date("2026-12-17T10:00:00Z");

function open(overrides: Partial<ScenarioDeps> = {}) {
  const deps: ScenarioDeps = { store: createMemoryScenarioStore(loadSeedScenarios(), () => NOW), now: () => NOW, ...overrides };
  async function send<Body = unknown>(method: string, path: string, body?: unknown) {
    const response = await handleScenarios(
      new Request(`http://localhost/api/scenarios/${path}`, {
        method,
        body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      }),
      path.split("/").filter(Boolean),
      deps,
    );
    if (!response) throw new Error(`No route for ${method} ${path}`);
    return { status: response.status, body: (await response.json()) as Body };
  }
  return { deps, send };
}

const draft = {
  title: "Papier A3 i koszulki",
  category: "multi-product",
  turns: [{ text: "10 ryz papieru A3 i 5 op. koszulek" }],
  expectations: {
    tools: [
      { kind: "availability", product: "papier A3", quantity: 10, status: "available", sku: "PAP-A3-080" },
      { kind: "availability", product: "koszulki", quantity: 5, status: "out_of_stock" },
    ],
    conversation: [{ kind: "calls", tool: "checkAvailability", args: { product: { contains: "A3" } } }],
  },
};

test("the list shows every seed scenario with its status and no runs yet; config names no model", async () => {
  const { send } = open();
  const list = await send<ScenarioSummary[]>("GET", "");
  expect(list.body.length).toBe(loadSeedScenarios().length);
  expect(list.body[0]).toMatchObject({ id: "SCN-001", status: "proposed", origin: "seed", latest: {} });

  const config = await send<ScenariosConfig>("GET", "config");
  expect(config.body).toMatchObject({ defaultToday: "2026-12-17", tools: expect.arrayContaining(["checkAvailability"]) });
  expect(config.body.model).toBeUndefined();
  expect(config.body.categories).toContain("availability");
});

test("create, read, update and delete an added scenario; a seed scenario cannot be deleted", async () => {
  const { send } = open();
  const created = await send<Scenario>("POST", "", draft);
  expect(created.status).toBe(201);
  const next = `SCN-${String(loadSeedScenarios().length + 1).padStart(3, "0")}`;
  expect(created.body).toMatchObject({ id: next, origin: "added", status: "proposed" });

  const updated = await send<Scenario>("POST", created.body.id, { status: "disputed", note: "koszulki są dostępne" });
  expect(updated.body).toMatchObject({ status: "disputed", note: "koszulki są dostępne", title: draft.title });

  const detail = await send<ScenarioDetail>("GET", created.body.id);
  expect(detail.body.runs).toEqual([]);

  expect((await send("DELETE", "SCN-001")).status).toBe(409);
  expect((await send("DELETE", created.body.id)).body).toEqual({ ok: true });
  expect((await send("GET", created.body.id)).status).toBe(404);
});

test("invalid bodies are refused with { error }", async () => {
  const { send } = open();
  expect(await send("POST", "", { ...draft, turns: [] })).toEqual({ status: 400, body: { error: expect.stringContaining("turns") } });
  expect((await send("POST", "", "not json")).body).toEqual({ error: "Invalid request: the body must be JSON" });
  const badKind = await send<{ error: string }>("POST", "", { ...draft, expectations: { tools: [{ kind: "teleport" }] } });
  expect(badKind.status).toBe(400);
  expect((await send("POST", "SCN-001/run", { mode: "judge" })).status).toBe(400);
  expect((await send("POST", "SCN-999/run", { mode: "tools" })).status).toBe(404);
});

test("running the tool checks stores a run with a readable result per expectation", async () => {
  const { send } = open();
  const created = await send<Scenario>("POST", "", draft);
  const run = await send<ScenarioRun>("POST", `${created.body.id}/run`, { mode: "tools" });
  expect(run.body).toMatchObject({ mode: "tools", playedBy: "deterministic tools", status: "fail", ranAt: NOW.toISOString() });
  expect(run.body.results.map((result) => result.pass)).toEqual([true, false]);
  expect(run.body.results[1]?.actual).toStartWith("available: Koszulki na dokumenty A4, przezroczyste (FIL-PP-100)");
  expect(run.body.transcript.map((turn) => turn.type)).toEqual(["message", "tool", "tool"]);

  const list = await send<ScenarioSummary[]>("GET", "");
  expect(list.body.find((item) => item.id === created.body.id)?.latest.tools).toMatchObject({ status: "fail", passed: 1, failed: 1 });
});

test("a model run needs a model: 503 without one, a stored run with one", async () => {
  expect((await open().send("POST", "SCN-001/run", { mode: "model" })).status).toBe(503);

  const model = scriptedModel([callsTool("checkAvailability", { product: "segregatory 7,5 cm", quantity: 40 }), says("Mamy 40 szt. od ręki, razem 356,00 zł netto.")]);
  const { send } = open({ model: { model, spec: "scripted:test" } });
  const run = await send<ScenarioRun>("POST", "SCN-001/run", { mode: "model" });
  expect(run.body).toMatchObject({ mode: "model", playedBy: "scripted:test", status: "pass" });
  expect((await send<ScenariosConfig>("GET", "config")).body.model).toBe("scripted:test");
});

test("an imported transcript is checked against the conversation-level expectations", async () => {
  const { send } = open();
  const transcript = {
    scenarioId: "SCN-009",
    playedBy: "role-play: Ania (sprzedaż)",
    turns: [
      { speaker: "customer", text: "Potrzebuję tonera czarnego, 2 szt." },
      { tool: "checkAvailability", input: { product: "toner czarny", quantity: 2 }, output: { status: "ambiguous" } },
      { speaker: "assistant", text: "Standardowy czy wysokowydajny?" },
    ],
  };
  const run = await send<ScenarioRun>("POST", "SCN-009/runs", transcript);
  expect(run.body).toMatchObject({ mode: "transcript", playedBy: "role-play: Ania (sprzedaż)", status: "pass", notes: [] });

  const wrong = await send("POST", "SCN-010/runs", transcript);
  expect(wrong).toEqual({ status: 400, body: { error: "Invalid request: the transcript is for SCN-009, not SCN-010" } });

  const paraphrased = await send<ScenarioRun>("POST", "SCN-009/runs", {
    playedBy: "agent B",
    turns: [{ speaker: "customer", text: "toner czarny 2 sztuki" }, { speaker: "assistant", text: "Mamy, wysyłam." }],
  });
  expect(paraphrased.body.status).toBe("fail");
  expect(paraphrased.body.notes).toEqual([
    "The customer's messages differ from the scenario's at message 1 (1 in the transcript, 1 in the scenario); the checks ran anyway.",
    "The transcript has no tool calls, so expectations about tools fail unless they forbid a call.",
  ]);
});

test("run-all runs every scenario's tool checks and the seed passes", async () => {
  const { send } = open();
  const summary = await send<RunAllSummary>("POST", "run-all", { mode: "tools" });
  expect(summary.body).toMatchObject({ mode: "tools", ran: loadSeedScenarios().length, failed: 0 });
  expect(summary.body.passed + summary.body.noChecks).toBe(summary.body.ran);
});

test("suggest-expectations proposes what the tools find, without storing anything", async () => {
  const { send, deps } = open();
  const before = deps.store.list().length;
  const suggestion = await send<{ tools: { kind: string; sku?: string; suggested?: boolean }[] }>("POST", "suggest-expectations", {
    turns: [{ text: "Macie segregatory 5 cm? 15 sztuk" }],
  });
  expect(suggestion.body.tools).toEqual([expect.objectContaining({ kind: "availability", sku: "FIL-LA-A450", status: "available", suggested: true })]);
  expect(deps.store.list().length).toBe(before);
  expect((await send("POST", "suggest-expectations", { turns: [{ text: "  " }] })).status).toBe(400);
});
