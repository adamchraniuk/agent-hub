import { expect, test } from "bun:test";
import { resolveCall } from "./resolve";

test("a setting that cannot be used leaves the choice to keywords", () => {
  for (const spec of ["rules", "", "anthropic:some-model"]) expect(resolveCall(spec, {}, "router")).toBeNull();
  expect(resolveCall("claude-code:haiku", {}, "router")).toBeFunction();
  expect(resolveCall("openai:some-model", { OPENAI_API_KEY: "x" }, "answer")).toBeFunction();
});
