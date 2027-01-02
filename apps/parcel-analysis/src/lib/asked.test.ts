import { expect, test } from "bun:test";
import { askedStep, askedVariant } from "./asked";

test("the variant in the address counts only as a whole number of a variant that exists", () => {
  expect(askedVariant("?embed=1&parcel=x&variant=1", 2)).toBe(1);
  for (const wrong of ["2", "99999999999999999999", "-1", "0.5", "1e0", "", " ", "x"]) expect(askedVariant(`?embed=1&variant=${encodeURIComponent(wrong)}`, 2)).toBe(0);
  expect(askedVariant("?embed=1", 2)).toBe(0);
  expect(askedVariant("?embed=1&variant=0", 0)).toBe(0);
  expect(askedVariant("?variant=1", 2)).toBe(1);
});

test("the step in the address counts only when it exists, and a design only when something is designed", () => {
  expect(askedStep("?parcel=x&step=design", 1)).toBe("design");
  expect(askedStep("?parcel=x&step=design", 0)).toBeNull();
  expect(askedStep("?parcel=x&step=brief", 0)).toBe("brief");
  for (const wrong of ["?step=toString", "?step=", "?parcel=x"]) expect(askedStep(wrong, 1)).toBeNull();
});
