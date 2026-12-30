import { describe, expect, test } from "bun:test";
import { discrepancies, type Extraction, findQuote, verifyExtraction } from "./zoning";
import { demoSources } from "@/testing/demo";

const read = <T>(path: string): Promise<T> => Bun.file(path).json();
const CASES = [
  ["0790-1MN", "2025-823-akt", { maxCoverage: 25, maxFloorAreaRatio: 0.5, minGreen: 70, maxHeight: 11, parkingPerDwelling: 2, parkingPer1000: null }],
  ["0770-3MNW", "2025-4292-akt", { maxCoverage: 15, maxFloorAreaRatio: 0.3, minGreen: 60, maxHeight: 7.5, parkingPerDwelling: 2, parkingPer1000: null }],
  ["0727-D.W.1602.U,MN", "2020-1615-akt", { maxCoverage: 40, maxFloorAreaRatio: 0.8, minGreen: 30, maxHeight: 12.5, parkingPerDwelling: null, parkingPer1000: 10 }],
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
  test("a word divided at the end of a line is the same word", () => {
    const divided = ["zakazuje się studzien do czer-\npania wody, teren usługowo-\nmieszkaniowy"];
    expect(findQuote("studzien do czerpania wody", divided)).toEqual({ page: 1 });
    expect(findQuote("teren usługowo-mieszkaniowy", divided)).toEqual({ page: 1 });
    expect(findQuote("wysokość 3-4 m", ["wysokość 34 m"])).toBeNull();
  });
  test("a parking rate for a number of square metres is counted for 1000", () => {
    const rate = (value: number, quote: string) => verifyExtraction({ values: [{ key: "parkingPer1000", value, quote }], conditions: [], allowedBuildings: [] }, [quote]).values.parkingPer1000;
    expect(rate(20, "12. Biura, urzędy, banki 1 mp/50 m² pow.")).toBe(20);
    expect(rate(25, "1 mp / 40 m2 pow. sprzedaży")).toBe(25);
    expect(rate(33.3, "1 miejsce postojowe na 30 m² powierzchni")).toBe(33.3);
    expect(rate(2, "1 mp na każde 500 m2")).toBe(2);
    expect(rate(3, "3 mp/1 000 m²")).toBe(3);
    expect(rate(25, "handel - 25 miejsc na 1000 m2")).toBe(25);
    expect(rate(50, "1 mp/50 m²")).toBeNull();
    expect(rate(10, "1 mp/50 m²")).toBeNull();
    expect(rate(20, "1 mp/50 zatrudnionych")).toBeNull();
    expect(rate(20, "2 miejsca postojowe na każde rozpoczęte 100 m² pow. użytkowej")).toBe(20);
    expect(rate(2, "2 miejsca postojowe na każde rozpoczęte 100 m² pow. użytkowej")).toBeNull();
    expect(rate(2, "2 miejsca parkingowe dla samochodów osobowych na każde 100 m²")).toBeNull();
    expect(rate(25, "25 miejsc parkingowych dla samochodów osobowych na 1000 m²")).toBe(25);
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

test("93/7: the local plan and the general plan disagree on the floor area ratio and the height", async () => {
  const sources = demoSources("326201_1.4209.93/7");
  const zoning = verifyExtraction(await read<Extraction>("fixtures/zoning/0727-D.W.1602.U,MN.json"), await read<string[]>("fixtures/resolutions/2020-1615-akt.json"));
  expect(discrepancies(zoning, sources.generalPlan).map((d) => [d.local, d.general, d.assumed])).toEqual([[0.8, 1.4, false], [12.5, 12, false]]);
  const edited = { ...zoning, values: { ...zoning.values, maxCoverage: 90 } };
  expect(discrepancies(edited, sources.generalPlan)[0]).toMatchObject({ local: 90, assumed: true });
});
