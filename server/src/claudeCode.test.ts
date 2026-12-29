import { generateText, Output } from "ai";
import { expect, test } from "bun:test";
import { z } from "zod";
import { claudeCodeModel, type RunClaude } from "./claudeCode.ts";
import { resolveModel } from "./llm.ts";

const usage = { input_tokens: 2, output_tokens: 5, cache_creation_input_tokens: 10, cache_read_input_tokens: 3 };
const reply = (over: object) => JSON.stringify({ is_error: false, subtype: "success", result: "", usage, ...over });
const output = Output.object({ schema: z.object({ translation: z.string() }) });

test("the selected text goes through standard input, the rules as the system prompt, and no tool is offered", async () => {
  let seen: { args: string[]; input: string } | undefined;
  const run: RunClaude = async (args, input) => {
    seen = { args, input };
    return reply({ structured_output: { translation: "Hello" } });
  };
  const result = await generateText({ model: claudeCodeModel("opus", run), system: "Translate.", prompt: "Cześć", output });
  expect(result.output).toEqual({ translation: "Hello" });
  expect(result.usage.inputTokens).toBe(15);
  expect(seen!.input).toBe("Cześć");
  const option = (name: string) => seen!.args[seen!.args.indexOf(name) + 1];
  expect(option("--system-prompt")).toBe("Translate.");
  expect(option("--tools")).toBe("");
});

test("a used-up limit, a missing program and an unreadable answer are errors that say what happened", async () => {
  const ask = (run: RunClaude) => generateText({ model: claudeCodeModel("opus", run), prompt: "x", output });
  await expect(ask(async () => reply({ is_error: true, result: "You've hit your limit" }))).rejects.toThrow("hit your limit");
  await expect(ask(() => Promise.reject(Object.assign(new Error("spawn"), { code: "ENOENT" })))).rejects.toThrow("Install Claude Code");
  await expect(ask(async () => "")).rejects.toThrow("could not be read");
});

test("claude-code needs no key", () => {
  expect(resolveModel("claude-code:opus", "TRANSLATE_MODEL", {}).ok).toBe(true);
});
