import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { drawnOf, numberOf, PARTS, type PcLine } from "./index";
import { PcDrawing, PcSheet } from "./PcSheet";

const line = (part: string | undefined, over: Partial<PcLine> = {}): PcLine => ({ kind: part ?? "x", name: `name ${part}`, reason: "", price: "1 zł", part, ...over });
const own = ["cpu", "motherboard", "ram", "storage", "psu", "case"].map((part) => line(part));
const draw = (lines: PcLine[], changed: string[] = []) => renderToStaticMarkup(createElement(PcDrawing, { lines, changed }));

test("each kind of part has its own number in the order of the drawing, and a missing one leaves a gap", () => {
  expect(PARTS.map(numberOf)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  const numbers = (lines: PcLine[]) => [...draw(lines).matchAll(/data-balloon="(\w+)".*?<text[^>]*>(\d)</g)].map(([, part, number]) => `${number} ${part}`).toSorted();
  expect(numbers(own)).toEqual(["1 cpu", "3 ram", "4 storage", "5 motherboard", "6 case", "8 psu"]);
  expect(numbers([...own, line("cooler")])).toEqual(["1 cpu", "2 cooler", "3 ram", "4 storage", "5 motherboard", "6 case", "8 psu"]);
});

test("a part that is missing has no balloon, and an unknown size is drawn as a typical one", () => {
  expect(draw(own)).not.toContain('data-balloon="gpu"');
  const known = (size: number | null) => draw([...own, line("gpu", { size })]);
  expect(known(null)).toBe(known(290));
  expect(known(200)).not.toBe(known(290));
  expect(known(5000)).toBe(known(360));
});

test("a change is said in words and drawn with another mark, not only in a colour", () => {
  const html = draw(own, ["ram"]);
  expect(html).toContain("ram (zmiana)");
  expect(html.match(/class="ring"/g)).toHaveLength(1);
});

test("a card from before the drawing has no facts for it", () => {
  expect(drawnOf([...own, line(undefined)])).toBeNull();
  expect(drawnOf([...own, line("fan")])).toBeNull();
  expect(drawnOf(own)).toHaveLength(6);
  expect(draw([line(undefined)])).toBe("");
});

test("a build that can only be looked at has no slider", () => {
  const html = renderToStaticMarkup(createElement(PcSheet, { id: "a", card: { name: "A", total: "6 zł", lines: own } }));
  expect(html).not.toContain("type=\"range\"");
  expect(html).toContain("ceny szacunkowe");
});
