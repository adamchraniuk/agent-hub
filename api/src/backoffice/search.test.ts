import { describe, expect, test } from "bun:test";
import { PRODUCTS, STOCK } from "../data.ts";
import { createMemoryInventory } from "./memory.ts";

const inventory = createMemoryInventory(PRODUCTS, STOCK);

// Query as a customer types it, the SKU it must find, and whether that SKU must be first or only in the top 3
// (the top-3 rows are queries that fit several products and end in a clarifying question).
const SEARCHES: [query: string, sku: string, position: "first" | "top3"][] = [
  ["papier a4", "PAP-A4-080", "first"],
  ["30 ryz papieru A4", "PAP-A4-080", "first"],
  ["ryz papieru", "PAP-A4-080", "top3"],
  ["papier A4 80g", "PAP-A4-080", "first"],
  ["papier a4 90 g", "PAP-A4-090", "first"],
  ["papier a3", "PAP-A3-080", "first"],
  ["papier z recyklingu", "PAP-A4-R80", "first"],
  ["papier fotograficzny", "PAP-A4-PHO", "first"],
  ["kolorowe kartki", "PAP-A4-COL", "first"],
  ["karton A4 160 g", "PAP-A4-160", "first"],
  ["zeszyt a5 w kratkę", "PAP-NB-A5", "first"],
  ["karteczki samoprzylepne", "PAP-STK-76", "first"],
  ["kartki samoprzylepne", "PAP-STK-76", "first"],
  ["karteczki", "PAP-STK-76", "first"],
  ["blok do flipchartu", "PAP-FLP-20", "first"],
  ["długopis niebieski", "WRI-BP-BLU", "first"],
  ["długopisów czarnych", "WRI-BP-BLK", "first"],
  ["długopisy", "WRI-BP-BLU", "top3"],
  ["ołówek automatyczny", "WRI-MP-05", "first"],
  ["zakreślacz żółty", "WRI-HL-YEL", "first"],
  ["markery do tablicy", "WRI-WB-MIX", "first"],
  ["korektor w taśmie", "WRI-COR-TP", "first"],
  ["segregatory", "FIL-LA-A475", "top3"],
  ["segregator 75 mm", "FIL-LA-A475", "first"],
  ["segregator 5 cm czarny", "FIL-LA-A450", "first"],
  ["segregatora ringowego", "FIL-RB-A4", "first"],
  ["koszulki na dokumenty", "FIL-PP-100", "first"],
  ["przekładki kartonowe", "FIL-DV-A4", "first"],
  ["pudła archiwizacyjne", "FIL-AB-080", "first"],
  ["teczka z gumką", "FIL-DW-A4", "first"],
  ["tonera czarnego", "TON-LJ-BLK", "top3"],
  ["toner czarny wysokowydajny", "TON-LJ-BLX", "first"],
  ["toner magenta", "TON-LJ-MAG", "first"],
  ["bęben do drukarki", "TON-DR-STD", "first"],
  ["tusz czarny", "INK-IJ-BLK", "first"],
  ["kopert C5", "ENV-C5-WHT", "first"],
  ["koperty DL z okienkiem", "ENV-DL-WIN", "first"],
  ["koperty bąbelkowe", "ENV-BUB-A4", "first"],
  ["taśma pakowa", "ENV-TAPE-48", "first"],
  ["etykiety adresowe", "ENV-LBL-A4", "first"],
  ["zszywaczy", "DSK-STP-25", "first"],
  ["zszywki 24/6", "DSK-STA-246", "first"],
  ["dziurkacz", "DSK-PCH-30", "first"],
  ["spinacze", "DSK-CLP-33", "first"],
  ["taśma klejąca", "DSK-TAP-19", "first"],
  ["nożyczki", "DSK-SCS-21", "first"],
  ["niszczarki", "EQP-SHR-CC", "first"],
  ["folia do laminatora", "EQP-LMP-A4", "first"],
  ["laminator", "EQP-LAM-A4", "first"],
  ["tablica suchościeralna", "EQP-WB-9060", "first"],
  ["bindownica", "EQP-BND-CMB", "first"],
  ["A4 copy paper", "PAP-A4-080", "first"],
  ["black toner", "TON-LJ-BLK", "top3"],
  ["stapler", "DSK-STP-25", "first"],
  ["staples", "DSK-STA-246", "first"],
  ["envelopes C5", "ENV-C5-WHT", "first"],
  ["lever arch file 75 mm", "FIL-LA-A475", "first"],
  ["sticky notes", "PAP-STK-76", "first"],
  ["paper shredder", "EQP-SHR-CC", "first"],
  ["packing tape", "ENV-TAPE-48", "first"],
  ["Do you have TON-LJ-YEL?", "TON-LJ-YEL", "first"],
];

describe("catalogue search on the real data", () => {
  test("covers at least 40 queries in Polish and English", () => {
    expect(SEARCHES.length).toBeGreaterThanOrEqual(40);
  });

  test.each(SEARCHES)("%p finds %p (%s)", (query, sku, position) => {
    const skus = inventory.search(query, 5).map((item) => item.sku);
    if (position === "first") expect(skus[0]).toBe(sku);
    else expect(skus.slice(0, 3)).toContain(sku);
  });
});

type Expected =
  | { found: string }
  | { ambiguous: string[] }
  /** Not sold; `candidates` when Northdesk sells that kind in other variants. */
  | { notFound: string[] };

const resolved = (query: string): Expected => {
  const match = inventory.resolve(query, 5);
  if (match.kind === "found") return { found: match.item.sku };
  if (match.kind === "ambiguous") return { ambiguous: match.candidates.map((item) => item.sku) };
  return { notFound: match.candidates.map((item) => item.sku) };
};

const PAPERS = ["PAP-A4-080", "PAP-A4-090", "PAP-A4-R80", "PAP-A3-080", "PAP-A4-COL"];
const COPY_PAPERS = ["PAP-A4-080", "PAP-A4-090", "PAP-A4-R80", "PAP-A3-080"];
const PENS = ["WRI-BP-BLU", "WRI-BP-BLK", "WRI-GEL-BLU"];
const ENVELOPES = ["ENV-C6-WHT", "ENV-DL-WHT", "ENV-DL-WIN", "ENV-C5-WHT", "ENV-C4-BRN"];
const BINDERS = ["FIL-LA-A475", "FIL-LA-A450", "FIL-RB-A4"];
const TONERS = ["TON-LJ-BLK", "TON-LJ-BLX", "TON-LJ-CYN", "TON-LJ-MAG", "TON-LJ-YEL"];

// Every query the role-played customers typed that went wrong, and the everyday things an office buys
// that Northdesk does not sell, each checked against the catalogue.
const RESOLUTIONS: [query: string, expected: Expected][] = [
  // Found by what the product is, not by a word in its name.
  ["linijka", { notFound: [] }],
  ["foliopisy", { notFound: [] }],
  ["krzesło biurowe", { notFound: [] }],
  ["klej w sztyfcie", { notFound: [] }],
  ["gumka do mazania", { notFound: [] }],
  ["papier toaletowy", { notFound: [] }],
  ["ręczniki papierowe", { notFound: [] }],
  ["papier milimetrowy", { notFound: [] }],
  ["klej", { notFound: [] }],
  ["kartki A4", { found: "PAP-A4-080" }],
  ["kartki do drukarki", { ambiguous: COPY_PAPERS }],
  // Labels for the label printer are rolls, not the A4 sheets: a complement naming another product qualifies.
  ["etykiety do drukarki etykiet", { notFound: ["ENV-LBL-A4"] }],
  ["rolki etykiet do drukarki termicznej", { notFound: ["ENV-LBL-A4"] }],
  ["etykiety", { found: "ENV-LBL-A4" }],
  ["etykiety adresowe", { found: "ENV-LBL-A4" }],
  ["etykiety do drukarki", { found: "ENV-LBL-A4" }],
  ["markery do tablicy suchościeralnej", { found: "WRI-WB-MIX" }],
  ["papier do drukarki laserowej", { ambiguous: COPY_PAPERS }],
  ["drukarka etykiet", { found: "EQP-LBL-TH" }],
  ["tablica", { found: "EQP-WB-9060" }],
  ["toner do drukarki", { ambiguous: TONERS }],
  // Coloured felt-tips are not sold; the markers there are are the candidates.
  ["flamastry", { notFound: ["WRI-PM-BLK", "WRI-WB-MIX"] }],
  ["mazaki", { notFound: ["WRI-PM-BLK", "WRI-WB-MIX"] }],
  ["czarny flamaster", { notFound: ["WRI-PM-BLK", "WRI-WB-MIX"] }],
  ["marker permanentny", { found: "WRI-PM-BLK" }],
  ["cienkopisy", { notFound: [] }],
  ["papier xero", { ambiguous: COPY_PAPERS }],
  ["papier A-4", { found: "PAP-A4-080" }],
  ["post ity żółte", { found: "PAP-STK-76" }],
  ["post-it", { found: "PAP-STK-76" }],
  ["myszki do korekty", { found: "WRI-COR-TP" }],
  // A variant Northdesk does not have: not found, with what there is of that kind.
  ["papier A5", { notFound: PAPERS }],
  ["koperty C3", { notFound: ENVELOPES }],
  ["długopis zielony", { notFound: PENS }],
  ["długopisy czerwone", { notFound: PENS }],
  ["segregator czerwony", { notFound: BINDERS }],
  ["segregator A5", { notFound: BINDERS }],
  // The same kind of question gets the same kind of answer.
  ["koperty duże", { ambiguous: ENVELOPES }],
  ["koperty z paskiem", { ambiguous: ["ENV-C5-WHT", "ENV-C4-BRN"] }],
  ["koperty", { ambiguous: ENVELOPES }],
  ["zszywacz biurowy", { found: "DSK-STP-25" }],
  // Everyday things an office buys elsewhere.
  ["krzesło", { notFound: [] }],
  ["biurko", { notFound: [] }],
  ["kawa", { notFound: [] }],
  ["herbata", { notFound: [] }],
  ["mleko", { notFound: [] }],
  ["kubki", { notFound: [] }],
  ["żarówka", { notFound: [] }],
  ["bateria AA", { notFound: [] }],
  ["pendrive", { notFound: [] }],
  ["mysz", { notFound: [] }],
  ["klawiatura", { notFound: [] }],
  ["monitor", { notFound: [] }],
  ["kabel HDMI", { notFound: [] }],
  ["torba", { notFound: [] }],
  ["plecak", { notFound: [] }],
  ["kalendarz", { notFound: [] }],
  ["temperówka", { notFound: [] }],
  ["cyrkiel", { notFound: [] }],
  ["gumka", { notFound: [] }],
  ["pieczątka", { notFound: [] }],
  ["tusz do stempli", { notFound: [] }],
  ["folia stretch", { notFound: [] }],
  ["worki na śmieci", { notFound: [] }],
  ["papier pakowy", { notFound: PAPERS }],
  // Sold, so found.
  ["ołówek automatyczny", { found: "WRI-MP-05" }],
  ["nożyczki", { found: "DSK-SCS-21" }],
  ["korektor", { found: "WRI-COR-TP" }],
  // Clear winners and honest questions, as before.
  ["30 ryz papieru A4", { found: "PAP-A4-080" }],
  ["papier ksero A4", { found: "PAP-A4-080" }],
  ["ryz papieru", { ambiguous: PAPERS }],
  ["kopert C5", { found: "ENV-C5-WHT" }],
  ["segregator 7,5 cm", { found: "FIL-LA-A475" }],
  ["toner czarny standardowy", { found: "TON-LJ-BLK" }],
  ["toner czarny wysokowydajny", { found: "TON-LJ-BLX" }],
  ["tonera czarnego", { ambiguous: ["TON-LJ-BLK", "TON-LJ-BLX"] }],
  ["segregatory", { ambiguous: BINDERS }],
  ["koperty DL", { ambiguous: ["ENV-DL-WHT", "ENV-DL-WIN"] }],
  ["długopis niebieski", { found: "WRI-BP-BLU" }],
  ["zszywaczy", { found: "DSK-STP-25" }],
  ["laminator", { found: "EQP-LAM-A4" }],
  ["folia do laminatora", { found: "EQP-LMP-A4" }],
  ["pap-a3-080", { found: "PAP-A3-080" }],
  ["wózek widłowy", { notFound: [] }],
  ["forklift", { notFound: [] }],
  ["paper shredder", { found: "EQP-SHR-CC" }],
  // A brand or model makes it a compatibility question: not found as asked.
  // Only the cartridges the compatibility table lists for that brand or model; none for HP or Kyocera.
  ["toner for laser printer HP", { notFound: [] }],
  ["toner hp", { notFound: [] }],
  ["toner kyocera", { notFound: [] }],
  ["toner CF259A", { notFound: [] }],
  // Staple and pouch sizes narrow the same way: only what has that size.
  ["zszywki 24/6", { found: "DSK-STA-246" }],
  ["zszywki 26/6", { notFound: [] }],
  ["folia do laminowania A4 80 mikronów", { found: "EQP-LMP-A4" }],
  ["folia A4 125", { notFound: [] }],
  ["toner tk-1160", { notFound: [] }],
  ["tusz T6642", { notFound: [] }],
  ["toner czarny do brother", { notFound: TONERS }],
  ["tusz canon", { notFound: ["INK-IJ-BLK", "INK-IJ-COL"] }],
  ["tusz do Epson L3250", { notFound: [] }],
  ["toner do HL-L2350DW", { notFound: ["TON-LJ-BLK", "TON-LJ-BLX"] }],
  ["toner do Brother HL-L3270CDW", { notFound: ["TON-LJ-CYN", "TON-LJ-MAG", "TON-LJ-YEL"] }],
  // A brand the table does not know leaves every cartridge of the kind.
  ["toner samsung", { notFound: TONERS }],
  ["bęben do brothera", { notFound: ["TON-DR-STD"] }],
  ["papier do HP", { notFound: [] }],
  // A cartridge code names one product, with or without its hyphen.
  ["toner TN-2420", { found: "TON-LJ-BLX" }],
  ["tn 2410", { found: "TON-LJ-BLK" }],
  ["CL546", { found: "INK-IJ-COL" }],
];

describe("resolving words to one product on the real data", () => {
  test("covers the role-play findings and at least 30 things Northdesk does not sell", () => {
    const notSold = RESOLUTIONS.filter(([, expected]) => "notFound" in expected && expected.notFound.length === 0);
    expect(notSold.length).toBeGreaterThanOrEqual(30);
  });

  test.each(RESOLUTIONS)("%p", (query, expected) => {
    expect(resolved(query)).toEqual(expected);
  });

  test("a colour, size or format introduced with w, and a quantity before a size, are read as said plainly", () => {
    for (const [query, sku] of [
      ["segregatory w kolorze czarnym 5 cm", "FIL-LA-A450"],
      ["segregator 75 mm w kolorze niebieskim", "FIL-LA-A475"],
      ["długopisy w kolorze niebieskim", "WRI-BP-BLU"],
      ["segregator w rozmiarze A4 75 mm", "FIL-LA-A475"],
      ["papier w formacie A3", "PAP-A3-080"],
      ["zszywki 5 x 24/6", "DSK-STA-246"],
    ] as const) {
      expect([query, resolved(query)]).toEqual([query, { found: sku }]);
    }
    expect(resolved("segregator w kolorze zielonym")).toHaveProperty("notFound");
  });

  test("findProducts lists nothing for what is not sold, and what there is when only the variant is missing", () => {
    expect(inventory.search("linijka", 5)).toEqual([]);
    expect(inventory.search("papier toaletowy", 5)).toEqual([]);
    expect(inventory.search("papier A5", 5).map((item) => item.sku)).toEqual(PAPERS);
  });
});
