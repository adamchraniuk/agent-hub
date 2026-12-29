import { describe, expect, test } from "bun:test";
import { discrepancies, type Extraction, findQuote, verifyExtraction } from "./zoning";
import type { ParcelSources } from "../types";

const read = <T>(path: string): Promise<T> => Bun.file(path).json();
const CASES = [
  ["143-1.3MN,U,ZP", "143XXXIII53817txt1", { maxCoverage: 30, maxFloorAreaRatio: null, minGreen: 40, maxHeight: 12, parkingPerDwelling: 1, parkingPer1000: null }],
  ["84-1.8MN", "84XXIX33208txt1", { maxCoverage: 40, maxFloorAreaRatio: null, minGreen: 40, maxHeight: 10, parkingPerDwelling: 2, parkingPer1000: null }],
  ["75-4.8P,U", "75XLV64421txt1", { maxCoverage: 50, maxFloorAreaRatio: 2.5, minGreen: 10, maxHeight: 15, parkingPerDwelling: null, parkingPer1000: null }],
] as const;

describe("saved zoning readings", () => {
  for (const [name, document, values] of CASES)
    test(`${name}: every quote is in the resolution and holds its number`, async () => {
      const zoning = verifyExtraction(await read<Extraction>(`fixtures/zoning/${name}.json`), await read<string[]>(`fixtures/resolutions/${document}.json`));
      expect(zoning.values).toEqual({ ...values });
      expect(zoning.conditions.filter((c) => !c.verified)).toEqual([]);
      expect(zoning.confirmed).toBe(false);
    });
});

describe("quotes", () => {
  const pages = ["§ 1. Powierzchnia zabudowy –\nmaksimum 30 %,", "Wysokość budynków do 10 m"];
  test("line breaks, dashes and letter case do not matter", () => expect(findQuote("powierzchnia zabudowy - maksimum 30 %", pages)).toEqual({ page: 1 }));
  test("a quote may run over a page break", () => expect(findQuote("maksimum 30 %, wysokość budynków", pages)).toEqual({ page: 1 }));
  test("an invented passage is rejected, also inside a joined quote", () => {
    expect(findQuote("powierzchnia zabudowy - maksimum 40 %", pages)).toBeNull();
    expect(findQuote("powierzchnia zabudowy [...] maksimum 40 %", pages)).toBeNull();
  });
  test("empty and very short quotes are rejected", () => {
    expect(findQuote("", pages)).toBeNull();
    expect(findQuote("30 %", pages)).toBeNull();
  });
  test("a real quote with a different number does not confirm the value", () => {
    const zoning = verifyExtraction({ values: [{ key: "maxCoverage", value: 40, quote: "Powierzchnia zabudowy – maksimum 30 %" }], conditions: [], allowedBuildings: [] }, pages);
    expect(zoning.quotes[0]).toMatchObject({ key: "maxCoverage", value: 40, verified: false });
    expect(zoning.values.maxCoverage).toBeNull();
  });
});

test("366/46: the local plan and the general plan disagree on the coverage and the green area", async () => {
  const sources = await read<ParcelSources>("fixtures/parcels/206101_1.0013.366-46.json");
  const zoning = verifyExtraction(await read<Extraction>("fixtures/zoning/143-1.3MN,U,ZP.json"), await read<string[]>("fixtures/resolutions/143XXXIII53817txt1.json"));
  expect(discrepancies(zoning, sources.generalPlan).map((d) => [d.local, d.general, d.assumed])).toEqual([[30, 40, false], [40, 30, false]]);
  const edited = { ...zoning, values: { ...zoning.values, maxCoverage: 90 } };
  expect(discrepancies(edited, sources.generalPlan)[0]).toMatchObject({ local: 90, assumed: true });
});
