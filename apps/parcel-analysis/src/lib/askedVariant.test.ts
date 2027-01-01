import { expect, test } from "bun:test";
import { askedVariant } from "./askedVariant";

test("the hub's variant counts only as a whole number of a variant that exists, and only in its frame", () => {
  expect(askedVariant("?embed=1&parcel=x&variant=1", 2)).toBe(1);
  for (const wrong of ["2", "99999999999999999999", "-1", "0.5", "1e0", "", " ", "x"]) expect(askedVariant(`?embed=1&variant=${encodeURIComponent(wrong)}`, 2)).toBe(0);
  expect(askedVariant("?embed=1", 2)).toBe(0);
  expect(askedVariant("?embed=1&variant=0", 0)).toBe(0);
  expect(askedVariant("?variant=1", 2)).toBe(0);
});
