import { expect, test } from "bun:test";
import { topFor } from "./overlay.ts";

test("the bubble goes below, above when there is no room below, and never leaves the viewport", () => {
  expect(topFor({ top: 100, bottom: 120 }, 200, 720)).toBe(128);
  expect(topFor({ top: 680, bottom: 710 }, 200, 720)).toBe(472);
  expect(topFor({ top: 20, bottom: 710 }, 200, 720)).toBe(512);
  expect(topFor({ top: -900, bottom: -800 }, 200, 720)).toBe(8);
  expect(topFor({ top: 100, bottom: 120 }, 900, 720)).toBe(8);
});
