import { expect, test } from "bun:test";
import { addOnVariety, renderVariety } from "./variety.ts";

test("the variety report gives the add-on spread the core test asserts, in a printable form", async () => {
  const variety = await addOnVariety();
  expect(variety.regulars).toBeGreaterThanOrEqual(20);
  expect(variety.withTop).toBeGreaterThanOrEqual(55);
  expect(variety.distinctTops).toBeGreaterThanOrEqual(18);
  expect(variety.distinctTops).toBeGreaterThan(variety.distinctAnonymousTops);
  expect(variety.productsWithDifferentTops.length).toBeGreaterThanOrEqual(1);
  expect(variety.movedByExclude).toBeGreaterThanOrEqual(40);
  for (const row of variety.rows) if (row.top) expect(row.afterExclude).not.toBe(row.top.sku);
  const text = renderVariety(variety);
  expect(text).toContain(`Distinct first suggestions: ${variety.distinctTops} with proof, ${variety.distinctAnonymousTops} without.`);
  expect(text.split("\n").length).toBe(8 + variety.rows.length);
});
