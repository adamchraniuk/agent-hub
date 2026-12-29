import { beforeAll, describe, expect, test } from "bun:test";
import { MockLanguageModelV4 } from "ai/test";
import { brief, goodElements, layoutOf, squareCard, zoning } from "@/testing/cards";
import { loadSkills, type Skill } from "../skills";
import { editsSince } from "../edits";
import { rectangle } from "../geo/polygon";
import type { LayoutElement, ParcelCard } from "../types";
import { describeTask, LayoutRefused, MAX_CORRECTIONS, runLayout, suggestSkill } from "./layout";
import { type ModelCall, modelCall, ModelFailure, ProviderFailure, resolveCall } from "./model";

let skills: Skill[];
let skill: Skill;
beforeAll(async () => {
  skills = await loadSkills();
  skill = skills.find((s) => s.id === "detached-house")!;
});

function model(...answers: unknown[]) {
  const prompts: string[] = [];
  const mock = new MockLanguageModelV4({
    doGenerate: async (options) => {
      const answer = answers[Math.min(prompts.length, answers.length - 1)];
      prompts.push(options.prompt.flatMap((m) => (typeof m.content === "string" ? [m.content] : m.content.map((p) => ("text" in p ? String(p.text) : "")))).join("\n"));
      return {
        content: [{ type: "text", text: typeof answer === "string" ? answer : JSON.stringify(answer) }],
        finishReason: { unified: "stop", raw: undefined },
        usage: { inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 5, text: 5, reasoning: undefined } },
        warnings: [],
      };
    },
  });
  return { call: modelCall(mock), prompts };
}
const answer = (elements: LayoutElement[]) => ({ rationale: "Uzasadnienie.", elements });
const good = () => answer(goodElements());
const moved = (id: string, over: Partial<LayoutElement>) => answer(goodElements().map((e) => (e.id === id ? { ...e, ...over } : e)));
const input = () => ({ card: squareCard(), zoning: zoning(), skill, brief, assumptions: { access: null }, variant: skill.variants[0]! });

describe("correction loop", () => {
  test("a good answer needs no correction", async () => {
    const { call, prompts } = model(good());
    const run = await runLayout(call, input());
    expect(run).toMatchObject({ corrections: 0, usage: { input: 10, output: 5 } });
    expect(run.check.ok).toBe(true);
    expect(prompts).toHaveLength(1);
  });
  test("the broken rule goes back to the model", async () => {
    const { call, prompts } = model(moved("house", { x: 32 }), good());
    const run = await runLayout(call, input());
    expect(run.corrections).toBe(1);
    expect(run.check.ok).toBe(true);
    expect(run.usage).toEqual({ input: 20, output: 10 });
    expect(prompts[1]).toContain("§ 11 ust. 1");
    expect(prompts[1]).toContain("(elements: house)");
  });
  test("it stops after the limit and returns the best attempt with its broken rules", async () => {
    const worse = answer([{ ...goodElements()[0]!, x: 60 }]);
    const { call, prompts } = model(moved("house", { x: 31.5, openings: [] }), worse);
    const run = await runLayout(call, input());
    expect(prompts).toHaveLength(1 + MAX_CORRECTIONS);
    expect(run.check.ok).toBe(false);
    expect(run.layout.elements.find((e) => e.id === "house")!.x).toBe(31.5);
    expect(run.check.results.filter((r) => r.status === "fail").map((r) => r.id)).toContain("boundary-wall");
  });
  test("an unreadable answer uses up an attempt, and only failures are an error", async () => {
    expect((await runLayout(model("not json", good()).call, input())).corrections).toBe(1);
    expect(runLayout(model("not json").call, input())).rejects.toBeInstanceOf(ModelFailure);
  });
  test("a building without height or windows goes back to the model", async () => {
    const { call, prompts } = model(moved("house", { height: undefined, openings: undefined }), good());
    const run = await runLayout(call, input());
    expect(run.corrections).toBe(1);
    expect(prompts[1]).toContain("height, openings");
    expect(run.layout.elements.find((e) => e.id === "house")!.height).toBe(8);
  });
  test("a provider error after a usable attempt returns that attempt", async () => {
    const flaky = (signal?: AbortSignal) => {
      const { call } = model(moved("house", { x: 32 }));
      let calls = 0;
      return runLayout((request) => (++calls === 1 ? call(request) : Promise.reject(new ProviderFailure("HTTP 529"))), { ...input(), signal });
    };
    const run = await flaky();
    expect(run.corrections).toBe(0);
    expect(run.layout.elements.find((e) => e.id === "house")!.x).toBe(32);
    expect(flaky(AbortSignal.abort())).rejects.toThrow("HTTP 529");
    expect(runLayout(() => Promise.reject(new ProviderFailure("HTTP 529")), input())).rejects.toThrow("HTTP 529");
  });
  test("an API error is a provider failure", async () => {
    const broken = modelCall(new MockLanguageModelV4({ doGenerate: async () => { throw new Error("down"); } }));
    expect(runLayout(broken, input())).rejects.toBeInstanceOf(ProviderFailure);
  });
  test("repeated element ids are made unique", async () => {
    const twice = answer([...goodElements(), { ...goodElements()[3]!, x: 21 }]);
    const run = await runLayout(model(twice).call, input());
    expect(new Set(run.layout.elements.map((e) => e.id)).size).toBe(6);
  });
  test("a change request carries the current layout", async () => {
    const { call, prompts } = model(good());
    await runLayout(call, { ...input(), change: { layout: layoutOf(goodElements()), request: "taras bliżej drogi" } });
    expect(prompts[0]).toContain("taras bliżej drogi");
    expect(prompts[0]).toContain('"id":"terrace"');
  });
  test("changes by hand reach the model, and an answer that takes them back is corrected", async () => {
    const base = goodElements();
    const mine = base.filter((e) => e.id !== "terrace");
    const { call, prompts } = model(good(), answer(mine));
    const run = await runLayout(call, { ...input(), change: { layout: layoutOf(mine), request: "", edits: editsSince(base, mine) } });
    expect(prompts[0]).toContain("terrace (Taras, terrace): REMOVED");
    expect(prompts[0]).not.toContain("<request>");
    expect(prompts[1]).toContain("the user removed Taras");
    expect(run.layout.elements.map((e) => e.id)).toEqual(mine.map((e) => e.id));
    expect(prompts).toHaveLength(2);
    expect(run.check.ok).toBe(false);
  });
});

describe("refusals before any model call", () => {
  test("zoning that nobody confirmed", async () => {
    const { call, prompts } = model(good());
    await expect(runLayout(call, { ...input(), zoning: { ...zoning(), confirmed: false } })).rejects.toBeInstanceOf(LayoutRefused);
    expect(prompts).toHaveLength(0);
  });
  test("a skill that the zone excludes", async () => {
    const { call, prompts } = model(good());
    await expect(runLayout(call, { ...input(), skill: skills.find((s) => s.id === "small-service")! })).rejects.toThrow("1MN");
    expect(prompts).toHaveLength(0);
  });
});

test("the task text names roads, limits and only confirmed conditions", () => {
  const z = { ...zoning(), conditions: [{ text: "Potwierdzony", quote: "", page: 1, verified: true }, { text: "Zmyślony", quote: "", page: null, verified: false }] };
  const text = describeTask(squareCard(), z, skill, brief, { access: [10, 0] }, skill.variants[0]!);
  expect(text).toContain("(0, 0) to (40, 0): ROAD");
  expect(text).toContain("30% = 480 m2");
  expect(text).toContain("a drive must start at (10, 0)");
  expect(text).toContain("Potwierdzony");
  expect(text).not.toContain("Zmyślony");
});

describe("skill suggestion", () => {
  test("only skills that the zone allows, and an unknown id falls back", async () => {
    const { call, prompts } = model({ skill: "small-service", reason: "x" });
    expect((await suggestSkill(call, skills, squareCard(), brief)).skill).toBe("detached-house");
    expect(prompts[0]).not.toContain("small-service:");
  });
  test("a garden is offered for a parcel with a house, or when the brief asks for one", async () => {
    const seen = async (card: ParcelCard, wishes: string) => {
      let prompt = "";
      await suggestSkill((async (r: { prompt: string }) => { prompt = r.prompt; return { value: { skill: "garden", reason: "x" }, usage: { input: 0, output: 0 } }; }) as unknown as ModelCall, skills, card, { ...brief, wishes });
      return prompt.includes("- garden:");
    };
    const own = squareCard({ buildings: [{ id: "a", kind: "m", storeys: 1, polygon: [rectangle(20, 20, 10, 8, 0)] }] });
    expect(await seen(squareCard(), "")).toBe(false);
    expect(await seen(squareCard(), "projekt ogrodu")).toBe(true);
    expect(await seen(own, "")).toBe(true);
  });
  test("works without a model", async () => expect((await suggestSkill(null, skills, squareCard(), brief)).skill).toBe("detached-house"));
});

test("model settings are explained when something is missing", () => {
  expect(() => resolveCall("", {})).toThrow("MODEL");
  expect(() => resolveCall("google:gemini-4-neon", {})).toThrow("GOOGLE_GENERATIVE_AI_API_KEY");
  expect(() => resolveCall("other:x", {})).toThrow("Nieznany dostawca");
});
