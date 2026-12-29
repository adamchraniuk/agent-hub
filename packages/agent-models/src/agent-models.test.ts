import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { MockLanguageModelV4 } from "ai/test";
import { z } from "zod";
import { passedEnv } from "./claudeCode.js";
import { claudeCodeModel, modelCall, ModelFailure, ModelUnavailable, ProviderFailure, PROVIDERS, resolveModel, type RunClaude } from "./index.js";

const schema = z.object({ area: z.number() });
const usage = { input_tokens: 2, output_tokens: 5, cache_creation_input_tokens: 10, cache_read_input_tokens: 3 };
const reply = (over: object = {}) => JSON.stringify({ is_error: false, subtype: "success", result: "", usage, structured_output: { area: 24 }, ...over });
const ask = (run: RunClaude, over: object = {}) => modelCall(claudeCodeModel("opus", { run }), { language: "pl" })({ system: "Zasady.", prompt: "secret wish", schema, ...over });

describe("Claude Code login", () => {
  test("the answer is checked against the schema and all input tokens count", async () => {
    expect(await ask(async () => reply())).toEqual({ value: { area: 24 }, usage: { input: 15, output: 5 } });
  });
  test("a wrong or missing answer is a model failure that still counts tokens", async () => {
    for (const over of [{ structured_output: { area: "24" } }, { structured_output: undefined }, { structured_output: undefined, is_error: true, subtype: "error_max_structured_output_retries" }]) {
      const error = await ask(async () => reply(over)).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ModelFailure);
      expect((error as ModelFailure).usage).toEqual({ input: 15, output: 5 });
    }
  });
  test("gets no tools, and the prompt is not visible in the process list", async () => {
    let args: string[] = [];
    await ask(async (a, input) => { args = a; expect(input).toBe("secret wish"); return reply(); });
    const option = (name: string) => args[args.indexOf(name) + 1];
    expect(option("--tools")).toBe("");
    expect(option("--system-prompt")).toBe("Zasady.");
    expect(JSON.parse(option("--json-schema")!).properties).toEqual({ area: { type: "number" } });
    expect(args).toContain("--safe-mode");
    expect(args.join(" ")).not.toContain("secret wish");
  });
  test("an image goes along with the prompt, and the answer is the last line", async () => {
    let seen = { args: [] as string[], input: "" };
    const run: RunClaude = async (args, input) => { seen = { args, input }; return `{"type":"system"}\n${reply()}\n`; };
    expect((await ask(run, { images: [{ data: new Uint8Array([0xff, 0xd8]), mediaType: "image/jpeg" }] })).value).toEqual({ area: 24 });
    expect(seen.args).toContain("stream-json");
    const [image, text] = JSON.parse(seen.input).message.content;
    expect(image.source).toEqual({ type: "base64", media_type: "image/jpeg", data: "/9g=" });
    expect(text.text).toBe("secret wish");
  });
  test("every failure says what to do, without the program's own words", async () => {
    const said = async (run: RunClaude) => {
      const error = await ask(run).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ProviderFailure);
      return (error as Error).message;
    };
    const limit = await said(async () => reply({ is_error: true, result: "limit reached for someone@example.com" }));
    expect(limit).toContain("Limit subskrypcji");
    expect(limit).not.toContain("example.com");
    expect(await said(async () => reply({ is_error: true, result: "Not logged in" }))).toContain("Sprawdź logowanie");
    expect(await said(() => Promise.reject(Object.assign(new Error("spawn"), { code: "ENOENT" })))).toContain("Zainstaluj Claude Code");
    expect(await said(async () => "")).toContain("nie zwrócił odpowiedzi");
  });
  test("a slow answer is cut off", async () => {
    const run: RunClaude = (_, __, signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
    await expect(modelCall(claudeCodeModel("opus", { run, timeoutMs: 20 }))({ system: "s", prompt: "p", schema })).rejects.toThrow("in time");
  });
  test("gets no keys from the environment", () =>
    expect(passedEnv({ HOME: "/h", PATH: "/p", ANTHROPIC_API_KEY: "k", AWS_SECRET_ACCESS_KEY: "k", CLAUDE_CODE_USE_BEDROCK: "1" })).toEqual({ HOME: "/h", PATH: "/p" }));
});

describe("the setting", () => {
  test("a wrong one is refused", () => {
    for (const spec of [undefined, "", "haiku", "claude-code:", "claude-code:a b", "claude-code:--x", "constructor:x", "other:x"]) expect(() => resolveModel(spec, { env: {} })).toThrow(ModelUnavailable);
    expect(() => resolveModel("", { env: {}, variable: "TRANSLATE_MODEL" })).toThrow("TRANSLATE_MODEL");
  });
  test("the subscription needs no key, each API provider needs its own", () => {
    expect(resolveModel("claude-code:haiku", { env: {} })).toMatchObject({ provider: "claude-code", modelId: "haiku" });
    const keys = { anthropic: "ANTHROPIC_API_KEY", google: "GOOGLE_GENERATIVE_AI_API_KEY", openai: "OPENAI_API_KEY", xai: "XAI_API_KEY" };
    expect(PROVIDERS).toEqual(["claude-code", ...Object.keys(keys)]);
    for (const [provider, key] of Object.entries(keys)) {
      expect(() => resolveModel(`${provider}:some-model`, { env: {} })).toThrow(key);
      expect(resolveModel(`${provider}:some-model`, { env: { [key]: "x" } })).toMatchObject({ modelId: "some-model" });
    }
  });
});

test("an API error is a provider failure, and its details stay in the cause", async () => {
  const broken = modelCall(new MockLanguageModelV4({ doGenerate: async () => { throw new Error("key sk-123 refused"); } }));
  const error = await broken({ system: "s", prompt: "p", schema }).catch((e: unknown) => e as Error);
  expect(error).toBeInstanceOf(ProviderFailure);
  expect((error as Error).message).not.toContain("sk-123");
  expect(((error as Error).cause as Error).message).toContain("sk-123");
});

describe("dist", () => {
  const root = join(import.meta.dir, "..");
  let fresh = "";
  beforeAll(async () => { fresh = await mkdtemp(join(root, "node_modules", ".dist-")); });
  afterAll(() => rm(fresh, { recursive: true }));
  test("holds the current source", async () => {
    const built = Bun.spawnSync(["bunx", "tsc", "-p", "tsconfig.build.json", "--outDir", fresh], { cwd: root });
    expect(built.exitCode).toBe(0);
    const files = (await readdir(fresh)).sort();
    expect((await readdir(join(root, "dist"))).sort()).toEqual(files);
    for (const file of files) expect(await readFile(join(root, "dist", file), "utf8")).toBe(await readFile(join(fresh, file), "utf8"));
  }, 30_000);
});
