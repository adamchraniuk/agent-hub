import { expect, test } from "bun:test";
import { readSettings } from "./settings.ts";

test("without a setting the model is the login of Claude Code, as in the other agents, and a person can turn it off", () => {
  for (const MODEL of [undefined, "", " "]) expect(readSettings({ MODEL }).model).toBe("claude-code:haiku");
  expect(readSettings({ MODEL: "google:some-model" }).model).toBe("google:some-model");
  for (const MODEL of ["none", "fake:demo"]) expect(readSettings({ MODEL }).model).toBeUndefined();
});
