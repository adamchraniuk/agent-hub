import { expect, test } from "bun:test";
import { define, type Rows } from "./define";

const BUILDS = { seat: define({ back: false, worn: true as boolean, legs: 4, blocks: "stone" as "stone" | "log" }, (k, { w }, s) => { if (s.back && s.blocks === "log") k.random(0, w); }) };
const row = { id: "bench-x", pl: "Ławka", en: "Bench", style: "classic", materials: ["wood"], width: 1, depth: 1, height: 1, build: "seat", description: "" } as const;

test("a row may give every setting another value of its kind, and the compiler refuses the rest", () => {
  const rows: Rows<typeof BUILDS> = [
    { ...row, materials: ["wood"], settings: { back: true, worn: false, legs: 6, blocks: "log" } },
    // @ts-expect-error A choice has only its own words.
    { ...row, materials: ["wood"], settings: { blocks: "glass" } },
    // @ts-expect-error A yes or no is not a number.
    { ...row, materials: ["wood"], settings: { back: 1 } },
  ];
  expect(rows[0]!.settings).toEqual({ back: true, worn: false, legs: 6, blocks: "log" });
});
