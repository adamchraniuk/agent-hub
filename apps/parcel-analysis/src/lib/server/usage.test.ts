import { expect, test } from "bun:test";
import { z } from "zod";
import { type ModelCall, ModelFailure } from "../agent/model";
import { counted, type ModelUsage, withUsage } from "./usage";

const request = { system: "", prompt: "", schema: z.string() };
const good = counted("large", (async () => ({ value: "x", usage: { input: 10, output: 2 } })) as unknown as ModelCall);
const bad = counted("small", async () => { throw new ModelFailure("no", { input: 3, output: 1 }); });

test("the usage of one answer is summed for each model, also when the work fails, and two answers do not mix", async () => {
  const [one, two]: ModelUsage[][] = [[], []];
  await Promise.all([
    expect(withUsage(async () => { await good(request); await good(request); await bad(request); }, (u) => one!.push(u))).rejects.toThrow("no"),
    withUsage(() => good(request), (u) => two!.push(u)),
  ]);
  expect(one).toEqual([{ model: "large", input: 20, output: 4 }, { model: "small", input: 3, output: 1 }]);
  expect(two).toEqual([{ model: "large", input: 10, output: 2 }]);
  await good(request);
});
