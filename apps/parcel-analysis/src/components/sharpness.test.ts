import { expect, test } from "bun:test";
import { Sharpness } from "./sharpness";

const after = (...frames: number[]) => { const s = new Sharpness(); for (const ms of frames) s.moved(ms); return s.part; };
const many = (n: number, ms: number) => Array<number>(n).fill(ms);

test("a computer that keeps up moves through a full picture, also after single slow frames", () => {
  expect(after(...many(200, 17))).toBe(1);
  expect(after(...Array.from({ length: 200 }, (_, i) => (i % 5 ? 17 : 150)))).toBe(1);
});

test("a slow computer gets a softer picture step by step, but never a useless one", () => {
  const short = after(...many(12, 60));
  expect(short).toBeLessThan(1);
  expect(after(...many(24, 60))).toBeLessThan(short);
  expect(after(...many(2000, 500))).toBeGreaterThanOrEqual(0.4);
});
