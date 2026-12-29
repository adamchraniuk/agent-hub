import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { PARTS } from "@/testing/parts";
import { claudeCodeCall, passedEnv, type RunClaude } from "./claudeCode";
import { type ModelCall, ModelFailure, ModelUnavailable, ProviderFailure, resolveCall } from "./model";
import { readNeeds } from "./needs";

const schema = z.object({ area: z.number() });
const reply = (over: object): RunClaude => async () => JSON.stringify({ is_error: false, subtype: "success", result: "", structured_output: { area: 24 }, ...over });
const ask = (run: RunClaude) => claudeCodeCall("haiku", run)({ system: "s", prompt: "secret wish", schema });

describe("Claude Code", () => {
  test("returns only an answer in the agreed format", async () => {
    expect(await ask(reply({}))).toEqual({ area: 24 });
    await expect(ask(reply({ structured_output: { area: "24" } }))).rejects.toBeInstanceOf(ModelFailure);
    await expect(ask(async () => "")).rejects.toBeInstanceOf(ProviderFailure);
  });
  test("gets no tools, and the prompt is not visible in the process list", async () => {
    let args: string[] = [];
    await ask(async (a, input, signal) => { args = a; expect(input).toBe("secret wish"); return reply({})(a, input, signal); });
    expect(args[args.indexOf("--tools") + 1]).toBe("");
    expect(args).toContain("--safe-mode");
    expect(args.join(" ")).not.toContain("secret wish");
  });
  test("gets no keys from the environment", () =>
    expect(passedEnv({ HOME: "/h", PATH: "/p", ANTHROPIC_API_KEY: "k", AWS_SECRET_ACCESS_KEY: "k", CLAUDE_CODE_USE_BEDROCK: "1" })).toEqual({ HOME: "/h", PATH: "/p" }));
  test("does not repeat the program's own message", async () => {
    const error = await ask(reply({ is_error: true, result: "limit reached for someone@example.com" })).catch((e: Error) => e);
    expect((error as Error).message).toContain("Limit subskrypcji");
    expect((error as Error).message).not.toContain("example.com");
  });
});

test("the model setting is checked", () => {
  for (const spec of [undefined, "", "haiku", "claude-code:", "claude-code:a b", "claude-code:--x y", "constructor:x"]) expect(() => resolveCall(spec, {})).toThrow(ModelUnavailable);
  expect(() => resolveCall("anthropic:claude-haiku-5-5", {})).toThrow("ANTHROPIC_API_KEY");
  expect(resolveCall("anthropic:claude-haiku-5-5", { ANTHROPIC_API_KEY: "x" })).toBeFunction();
  expect(resolveCall("claude-code:haiku", {})).toBeFunction();
});

test("needs are kept within limits, and owned parts are matched by name", async () => {
  const call = (async ({ schema: s }) => s.parse({
    use: "gaming", budget: 12, resolution: null, quiet: true, small: false, wifi: false, ramGb: 9999, storageGb: null, wishes: "x".repeat(900),
    owned: [{ kind: "gpu", name: "karta" }, { kind: "case", name: "Stara" }, { kind: "psu", name: " " }], question: null,
  })) as ModelCall;
  const { needs, owned } = await readNeeds(call, PARTS, "tekst");
  expect(needs).toMatchObject({ budget: 500, ramGb: 256 });
  expect(needs.wishes).toHaveLength(600);
  expect(owned).toEqual({ gpu: { id: "gpu", owned: true }, case: { unlisted: "Stara" } });
});
