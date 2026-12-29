import { expect, test } from "bun:test";
import { ModelFailure } from "agent-models";
import { z } from "zod";
import type { ModelUsage } from "../contract";
import { reporting, resolveCall } from "./resolve";

test("a setting that cannot be used leaves the choice to keywords", () => {
  for (const spec of ["rules", "", "anthropic:some-model"]) expect(resolveCall(spec, {})).toBeNull();
  expect(resolveCall("claude-code:haiku", {})).toBeFunction();
  expect(resolveCall("openai:some-model", { OPENAI_API_KEY: "x" })).toBeFunction();
});

test("the tokens are reported also when the answer does not fit", async () => {
  const seen: ModelUsage[] = [];
  const request = { system: "", prompt: "", schema: z.any(), signal: new AbortController().signal, used: (u: ModelUsage) => void seen.push(u) };
  expect(await reporting((async () => ({ value: "ok", usage: { input: 3, output: 1 } })) as never, "m")(request)).toBe("ok");
  await expect(reporting(async () => { throw new ModelFailure("bad", { input: 7, output: 2 }); }, "m")(request)).rejects.toThrow("bad");
  expect(seen).toEqual([{ model: "m", input: 3, output: 1 }, { model: "m", input: 7, output: 2 }]);
});
