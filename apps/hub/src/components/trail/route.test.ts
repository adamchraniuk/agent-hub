import { expect, test } from "bun:test";
import { wayTo } from "./route";

const paper = { l: 0, r: 300, t: 0, b: 200 };
const ring = { l: 220, r: 290, t: 40, b: 60 };

test("the thread goes straight when nothing is in the way", () => {
  expect(wayTo(paper, ring, [{ l: 20, r: 200, t: 5, b: 20 }], "left")).toEqual({ hole: [8, 50], d: "M8 50H220", isStraight: true });
});

test("two lines beside a value are not struck through: the thread goes round them, on the nearer side", () => {
  const words = [{ l: 20, r: 200, t: 42, b: 58 }, { l: 20, r: 120, t: 62, b: 76 }];
  expect(wayTo(paper, ring, words, "left")!.hole[1]).toBe(39);
  const between = wayTo(paper, ring, [...words, { l: 20, r: 280, t: 20, b: 39 }], "left")!;
  expect(between.hole[1]).toBeGreaterThanOrEqual(79);
  expect(between.isStraight).toBe(false);
});

test("without any free way the thread stays under the paper", () => {
  expect(wayTo(paper, ring, [{ l: 10, r: 210, t: 0, b: 200 }], "left")).toBeNull();
});
