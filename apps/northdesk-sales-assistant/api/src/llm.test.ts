import { expect, test } from "bun:test";
import { resolveModel } from "./llm.ts";
import { englishTest } from "./testing/english.ts";

test("a known provider with its key resolves", () => {
  const result = resolveModel("google:gemini-3.5-flash-lite", "CHAT_MODEL", {
    GOOGLE_GENERATIVE_AI_API_KEY: "key",
  });
  expect(result.ok).toBe(true);
});

test("xAI resolves Grok for chat through its Responses API model provider", () => {
  const result = resolveModel("xai:grok-4.7", "CHAT_MODEL", { XAI_API_KEY: "example-key" });
  expect(result).toMatchObject({
    ok: true,
    spec: "xai:grok-4.7",
    model: { modelId: "grok-4.7", provider: "xai.responses" },
  });
});

test("claude-code needs no key", () => {
  expect(resolveModel("claude-code:opus", "CHAT_MODEL", {})).toMatchObject({ ok: true, model: { provider: "claude-code", modelId: "opus" } });
});

englishTest("each failure names what to fix", () => {
  const reason = (spec: string | undefined, env: Record<string, string> = {}) => {
    const result = resolveModel(spec, "CHAT_MODEL", env);
    return result.ok ? "ok" : result.reason();
  };
  expect(reason(undefined)).toBe("CHAT_MODEL is not set in .env");
  expect(reason("gemini-3.5-flash-lite")).toContain("provider:model-id");
  expect(reason("mistral:large")).toContain("google, anthropic, openai");
  expect(reason("anthropic:claude-opus-5-5")).toBe("ANTHROPIC_API_KEY is not set in .env");
  expect(reason("xai:grok-4.7")).toBe("XAI_API_KEY is not set in .env");
});
