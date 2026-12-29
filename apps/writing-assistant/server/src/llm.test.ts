import { expect, test } from "bun:test";
import { resolveModel } from "./llm.ts";

test("without a setting the Claude Code login answers, and a missing key is explained", () => {
  expect(resolveModel(undefined, "TRANSLATE_MODEL", {})).toMatchObject({ ok: true, spec: "claude-code:haiku" });
  expect(resolveModel("openai:some-model", "TRANSLATE_MODEL", {})).toEqual({ ok: false, reason: { pl: "Brakuje OPENAI_API_KEY w pliku .env.", en: "OPENAI_API_KEY is not set in .env." } });
});
