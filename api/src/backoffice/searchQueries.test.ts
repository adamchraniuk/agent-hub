import { expect, test } from "bun:test";
import queriesJson from "../../../data/search-queries.json";
import { PRODUCTS, STOCK } from "../data.ts";
import { createMemoryInventory } from "./memory.ts";

type Query = {
  query: string;
  expect: "found" | "ask" | "variant_missing" | "not_sold";
  skus: string[];
  group: string;
  split: "dev" | "holdout";
};

// Written by an author who had not seen the search code. Fix the search against "dev" only: "holdout" shows
// whether a fix works on words nobody tuned it for, so its misses are counted here and never listed.
const QUERIES = queriesJson as Query[];
const inventory = createMemoryInventory(PRODUCTS, STOCK);

function outcome({ query, expect: wanted, skus }: Query) {
  const match = inventory.resolve(query, PRODUCTS.length);
  const got = match.kind === "found" ? [match.item.sku] : match.candidates.map((item) => item.sku);
  const kind = match.kind === "found" ? "found" : match.kind === "ambiguous" ? "ask" : got.length ? "variant_missing" : "not_sold";
  const pass = kind === wanted && (wanted === "not_sold" || got.some((sku) => skus.includes(sku)));
  return { pass, wrongProduct: kind === "found" && !skus.includes(got[0] ?? "") };
}

function score(split: Query["split"]) {
  const results = QUERIES.filter((query) => query.split === split).map(outcome);
  return { passed: results.filter((result) => result.pass).length, wrongProducts: results.filter((result) => result.wrongProduct).length };
}

test("the query set is sound", () => {
  const skus = new Set(PRODUCTS.map((product) => product.sku));
  expect(new Set(QUERIES.map((item) => item.query)).size).toBe(200);
  for (const item of QUERIES) {
    expect(item.skus.every((sku) => skus.has(sku))).toBe(true);
    if (item.expect === "found") expect(item.skus).toHaveLength(1);
    if (item.expect === "not_sold") expect(item.skus).toHaveLength(0);
  }
});

test("search never settles on a wrong product, and answers as many queries as before", () => {
  const [dev, holdout] = [score("dev"), score("holdout")];
  console.log(`search queries: dev ${dev.passed}/100, holdout ${holdout.passed}/100`);
  expect([dev.wrongProducts, holdout.wrongProducts]).toEqual([0, 0]);
  expect(dev.passed).toBeGreaterThanOrEqual(DEV_FLOOR);
  expect(holdout.passed).toBeGreaterThanOrEqual(HOLDOUT_FLOOR);
});

const DEV_FLOOR = 89;
const HOLDOUT_FLOOR = 73;
