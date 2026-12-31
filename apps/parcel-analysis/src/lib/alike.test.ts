import { expect, test } from "bun:test";
import { alike } from "./alike";

test("data is alike in any order of fields, but not of a list", () => {
  expect(alike([{ id: "a", at: { x: 1, y: 2 }, height: undefined }], [{ at: { y: 2, x: 1 }, id: "a" }])).toBe(true);
  expect(alike([1, 2], [2, 1])).toBe(false);
  expect(alike(undefined, null)).toBe(false);
  expect(alike(null, null)).toBe(true);
});
