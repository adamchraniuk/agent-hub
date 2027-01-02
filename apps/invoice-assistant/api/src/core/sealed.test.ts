import { expect, test } from "bun:test";
import { AnotherKey, Safe } from "./sealed.ts";

const [one, other] = [new Safe(Buffer.alloc(32, 1)), new Safe(Buffer.alloc(32, 2))];
const text = Buffer.from("FV/2026/12/1 Opakowania");

test("a sealed value opens with its key in its place, and does not show what it holds", () => {
  const sealed = one.seal("a/content", text);
  expect(one.open("a/content", sealed)).toEqual(text);
  expect(sealed.includes("Opakowania")).toBe(false);
  expect(one.seal("a/content", text)).not.toEqual(sealed);
  expect(one.open("a/content", one.seal("a/content", new Uint8Array()))).toHaveLength(0);
});

test("another key, another place and a changed byte are refused", () => {
  const sealed = one.seal("a/content", text);
  expect(() => other.open("a/content", sealed)).toThrow(AnotherKey);
  expect(() => one.open("b/content", sealed)).toThrow();
  expect(() => one.open("a/read", sealed)).toThrow();
  for (const at of [0, 12, 25, sealed.length - 1]) {
    const changed = Buffer.from(sealed);
    changed[at]! ^= 1;
    expect(() => one.open("a/content", changed)).toThrow();
  }
  expect(() => one.open("a/content", text)).toThrow();
});
