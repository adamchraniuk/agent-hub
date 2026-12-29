import { expect, test } from "bun:test";
import { z } from "zod";
import { claudeCodeCall, type RunClaude } from "./claudeCode";
import { ModelFailure, ProviderFailure, resolveCall } from "./model";

const schema = z.object({ area: z.number() });
const usage = { input_tokens: 2, output_tokens: 5, cache_creation_input_tokens: 10, cache_read_input_tokens: 3 };
const reply = (over: object): RunClaude => async () => JSON.stringify({ is_error: false, subtype: "success", result: "", usage, structured_output: { area: 24 }, ...over });
const ask = (run: RunClaude) => claudeCodeCall("opus", run)({ system: "s", prompt: "p", schema });

test("the answer is checked against the schema and all input tokens count", async () => {
  expect(await ask(reply({}))).toEqual({ value: { area: 24 }, usage: { input: 15, output: 5 } });
  await expect(ask(reply({ structured_output: { area: "24" } }))).rejects.toBeInstanceOf(ModelFailure);
  await expect(ask(reply({ structured_output: undefined, is_error: true, subtype: "error_max_structured_output_retries" }))).rejects.toBeInstanceOf(ModelFailure);
});

test("the model gets no tools, and the prompt goes through standard input", async () => {
  let seen: { args: string[]; input: string } | undefined;
  await ask(async (args, input, signal) => { seen = { args, input }; return reply({})(args, input, signal); });
  expect(seen!.input).toBe("p");
  expect(seen!.args[seen!.args.indexOf("--tools") + 1]).toBe("");
  expect(seen!.args).toContain("--safe-mode");
});

test("a usage limit, a missing program and an empty answer are provider failures", async () => {
  await expect(ask(reply({ is_error: true, result: "limit reached" }))).rejects.toThrow("limit reached");
  await expect(ask(async () => { throw Object.assign(new Error("spawn"), { code: "ENOENT" }); })).rejects.toThrow("Zainstaluj Claude Code");
  await expect(ask(async () => "")).rejects.toBeInstanceOf(ProviderFailure);
});

test("claude-code needs no key, other providers do", () => {
  expect(resolveCall("claude-code:opus", {})).toBeFunction();
  expect(() => resolveCall("anthropic:claude-opus-5-6", {})).toThrow("ANTHROPIC_API_KEY");
});

test("a photo goes along with the prompt, and the answer is the last line", async () => {
  let seen: { args: string[]; input: string } | undefined;
  const run: RunClaude = async (args, input, signal) => {
    seen = { args, input };
    return `{"type":"system"}\n${await reply({})(args, input, signal)}\n`;
  };
  const result = await claudeCodeCall("opus", run)({ system: "s", prompt: "p", schema, photo: new Uint8Array([0xff, 0xd8]) });
  expect(result.value).toEqual({ area: 24 });
  expect(seen!.args).toContain("stream-json");
  const [image, text] = JSON.parse(seen!.input).message.content;
  expect(image.source.data).toBe("/9g=");
  expect(text.text).toBe("p");
});
