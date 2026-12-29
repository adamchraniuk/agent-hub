import { expect, test } from "bun:test";
import { allowance } from "./allowance";

test("a failed picture is given back, a stopped one counts, and a day later there is room again", async () => {
  let now = 0;
  const { spend } = allowance(() => 2, () => now);
  const live = new AbortController().signal;
  const fail = () => Promise.reject(new Error("overloaded"));
  for (let i = 0; i < 4; i++) await expect(spend("a", live, fail)).rejects.toThrow("overloaded");
  for (let i = 0; i < 2; i++) await expect(spend("a", AbortSignal.abort(), fail)).rejects.toThrow("overloaded");
  expect(await spend("a", live, async () => 1)).toBeNull();
  expect(await spend("b", live, async () => 1)).toEqual({ value: 1 });
  now = 86_400_001;
  expect(await spend("a", live, async () => 1)).toEqual({ value: 1 });
});
