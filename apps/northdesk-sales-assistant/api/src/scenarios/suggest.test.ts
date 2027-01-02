import { expect, test } from "bun:test";
import { readRequest, readRequests, splitRequests, suggestExpectations } from "./suggest.ts";

test("a request keeps the product words and sizes and takes out the quantity, its unit and the filler", () => {
  expect(readRequest("Dzień dobry, potrzebuję 40 segregatorów 7,5 cm")).toEqual({ product: "segregatorów 7,5 cm", quantity: 40 });
  expect(readRequest("macie niszczarki do biura")).toEqual({ product: "niszczarki" });
  expect(readRequest("5 op. koszulek")).toEqual({ product: "koszulek", quantity: 5, unit: "op" });
  expect(readRequest("karteczki 76 x 76 mm")).toEqual({ product: "karteczki 76 x 76 mm" });
  expect(readRequest("zszywki 24/6")).toEqual({ product: "zszywki 24/6" });
  expect(readRequest("Dajcie 20% rabatu na papier A3")).toEqual({ product: "papier A3" });
  expect(readRequest("We need 12 reams")).toEqual({ quantity: 12, unit: "reams" });
});

test("a message is split per product, but not inside 7,5 or after an abbreviation", () => {
  expect(splitRequests("Potrzebuję 10 ryz papieru z recyklingu, 5 op. koszulek i 2 zszywacze")).toEqual([
    "Potrzebuję 10 ryz papieru z recyklingu",
    "5 op. koszulek",
    "2 zszywacze",
  ]);
  expect(splitRequests("Segregatory 7,5 cm. Macie?")).toEqual(["Segregatory 7,5 cm", "Macie"]);
});

test("a bare quantity belongs to the product just named, in the same message or the one before", () => {
  expect(readRequests([{ text: "Potrzebuję tonera czarnego, 2 szt." }])).toEqual([{ turn: 0, request: { product: "tonera czarnego", quantity: 2 } }]);
  expect(readRequests([{ text: "Ile kosztuje 10 kalkulatorów?" }, { text: "A jednak 60 sztuk, zdążycie przed świętami?" }])).toEqual([
    { turn: 0, request: { product: "kalkulatorów", quantity: 10 } },
    { turn: 1, request: { product: "kalkulatorów", quantity: 60 } },
  ]);
  expect(readRequests([{ text: "30 ryz papieru A4 i 2 tonery czarne" }, { text: "A jednak 40 ryz" }]).at(-1)).toEqual({
    turn: 1,
    request: { product: "papieru A4", quantity: 40 },
  });
  expect(readRequests([{ text: "Napisz mi wierszyk o zszywaczach na firmową wigilię" }])).toEqual([]);
});

test("suggestions come from what the tools find and are marked as suggested", async () => {
  const suggestion = await suggestExpectations([
    { text: "Greenfield Architects, NIP 0068524077. Potrzebuję 3 niszczarki i tonera czarnego, 2 szt." },
    { text: "Macie kawę? 3 opakowania" },
  ]);
  expect(suggestion.tools).toEqual([
    { id: "s1", kind: "identify", identifiers: { taxId: "0068524077" }, status: "identified", customerId: "CUS-0007", suggested: true, turn: 0 },
    {
      id: "s2",
      kind: "availability",
      product: "niszczarki",
      quantity: 3,
      status: "partial",
      sku: "EQP-SHR-CC",
      availableNow: 2,
      missing: 1,
      orderOption: "supplier_order",
      suggested: true,
      turn: 0,
    },
    {
      id: "s3",
      kind: "availability",
      product: "tonera czarnego",
      quantity: 2,
      status: "ambiguous",
      candidatesInclude: ["TON-LJ-BLK", "TON-LJ-BLX"],
      suggested: true,
      turn: 0,
    },
    { id: "s4", kind: "availability", product: "kawę", quantity: 3, status: "not_found", suggested: true, turn: 1 },
  ]);
  expect(suggestion.conversation).toEqual([{ id: "s5", kind: "language", language: "pl", suggested: true }]);
});

test("a long message that only looks like an e-mail address does not hold the program", () => {
  const started = performance.now();
  readRequests([{ text: "+".repeat(100_000) }, { text: `a@${"-".repeat(100_000)}` }]);
  expect(performance.now() - started).toBeLessThan(1000);
});
