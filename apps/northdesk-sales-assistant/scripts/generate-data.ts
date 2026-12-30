import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Customer, Order, OrderLine, OrderStatus, Product, StockRecord, SupplyTerms } from "../shared/types.ts";

// Fixed so the output never depends on when the script runs; tests and demo scripts assume this "today".
const REFERENCE_DATE = Date.UTC(2026, 11, 15);
const SEED = 20261215;
const DAY = 24 * 60 * 60 * 1000;
const ORDER_COUNT = 120;
const ORDER_WINDOW_DAYS = 183;
const ARCHIVE_SEED = 20250615;
const ARCHIVE_ORDER_COUNT = 400;
const ARCHIVE_WINDOW_DAYS = 363;
const ARCHIVE_CANCELLED_SHARE = 0.05;
const SUPPLY_SEED = 20261217;

function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = createRandom(SEED);
// The archive draws from its own stream: products, stock, customers and recent orders are referenced
// by sample conversations and eval scenarios, so nothing added later may shift their random numbers.
const archiveRandom = createRandom(ARCHIVE_SEED);
const supplyRandom = createRandom(SUPPLY_SEED);

function int(min: number, max: number, source = random): number {
  return min + Math.floor(source() * (max - min + 1));
}

function pick<T>(items: readonly T[], source = random): T {
  const item = items[int(0, items.length - 1, source)];
  if (item === undefined) throw new Error("Cannot pick from an empty list");
  return item;
}

function isoDate(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

function daysFromReference(days: number): string {
  return isoDate(REFERENCE_DATE + days * DAY);
}

const PRODUCT_ROWS: [sku: string, name: string, category: string, unit: string, unitPrice: number][] = [
  ["PAP-A4-080", "Copy paper A4 80 g, white", "Paper", "ream of 500", 18.9],
  ["PAP-A4-090", "Copy paper A4 90 g, premium white", "Paper", "ream of 500", 24.5],
  ["PAP-A4-R80", "Recycled copy paper A4 80 g", "Paper", "ream of 500", 20.4],
  ["PAP-A3-080", "Copy paper A3 80 g, white", "Paper", "ream of 500", 38.9],
  ["PAP-A4-160", "Card stock A4 160 g, white", "Paper", "pack of 250", 29.9],
  ["PAP-A4-COL", "Coloured paper A4 80 g, pastel mix", "Paper", "ream of 500", 32],
  ["PAP-A4-PHO", "Photo paper A4 200 g, glossy", "Paper", "pack of 50", 34.9],
  ["PAP-NB-A5", "Notebook A5, squared, 80 sheets", "Paper", "piece", 6.9],
  ["PAP-NB-A4", "Notebook A4, lined, 96 sheets", "Paper", "piece", 9.8],
  ["PAP-STK-76", "Sticky notes 76 x 76 mm, yellow", "Paper", "pack of 12 pads", 14.9],
  ["PAP-FLP-20", "Flipchart pad 65 x 100 cm, plain", "Paper", "pad of 20 sheets", 21.5],

  ["WRI-BP-BLU", "Ballpoint pen, blue", "Writing", "box of 50", 39],
  ["WRI-BP-BLK", "Ballpoint pen, black", "Writing", "box of 50", 39],
  ["WRI-GEL-BLU", "Gel pen 0.5 mm, blue", "Writing", "box of 12", 28.8],
  ["WRI-PCL-HB", "Pencil HB with eraser", "Writing", "box of 12", 9.6],
  ["WRI-MP-05", "Mechanical pencil 0.5 mm", "Writing", "piece", 4.9],
  ["WRI-HL-YEL", "Highlighter, yellow", "Writing", "box of 10", 19.9],
  ["WRI-HL-MIX", "Highlighter, 4 colours", "Writing", "set of 4", 9.4],
  ["WRI-PM-BLK", "Permanent marker, black, round tip", "Writing", "box of 10", 24],
  ["WRI-WB-MIX", "Whiteboard marker, 4 colours", "Writing", "set of 4", 15.9],
  ["WRI-COR-TP", "Correction tape 5 mm x 8 m", "Writing", "piece", 5.2],

  ["FIL-LA-A475", "Lever arch file A4, 75 mm, blue", "Filing", "piece", 8.9],
  ["FIL-LA-A450", "Lever arch file A4, 50 mm, black", "Filing", "piece", 8.5],
  ["FIL-RB-A4", "Ring binder A4, 2 rings, 25 mm", "Filing", "piece", 7.2],
  ["FIL-PP-100", "Punched pockets A4, clear", "Filing", "pack of 100", 11.9],
  ["FIL-SF-A4", "Suspension file A4, green", "Filing", "box of 25", 54],
  ["FIL-DV-A4", "Dividers A4, 10 tabs, cardboard", "Filing", "set", 4.6],
  ["FIL-AB-080", "Archive box 80 mm, cardboard", "Filing", "piece", 3.9],
  ["FIL-CF-A4", "Cut flush folder A4, clear", "Filing", "pack of 100", 24.9],
  ["FIL-DW-A4", "Document wallet A4 with elastic band", "Filing", "piece", 3.4],

  ["TON-LJ-BLK", "Laser toner cartridge, black, standard yield", "Toner and ink", "piece", 189],
  ["TON-LJ-BLX", "Laser toner cartridge, black, high yield", "Toner and ink", "piece", 289],
  ["TON-LJ-CYN", "Laser toner cartridge, cyan", "Toner and ink", "piece", 219],
  ["TON-LJ-MAG", "Laser toner cartridge, magenta", "Toner and ink", "piece", 219],
  ["TON-LJ-YEL", "Laser toner cartridge, yellow", "Toner and ink", "piece", 219],
  ["TON-DR-STD", "Laser printer drum unit", "Toner and ink", "piece", 249],
  ["INK-IJ-BLK", "Inkjet ink cartridge, black", "Toner and ink", "piece", 64.9],
  ["INK-IJ-COL", "Inkjet ink cartridge, tri-colour", "Toner and ink", "piece", 79.9],
  ["INK-BT-BLK", "Ink bottle 70 ml, black", "Toner and ink", "piece", 32],

  ["ENV-C6-WHT", "Envelope C6, white, self-seal", "Envelopes and mailing", "box of 1000", 52],
  ["ENV-DL-WHT", "Envelope DL, white, self-seal", "Envelopes and mailing", "box of 1000", 58],
  ["ENV-DL-WIN", "Envelope DL with window, white", "Envelopes and mailing", "box of 1000", 64],
  ["ENV-C5-WHT", "Envelope C5, white, peel and seal", "Envelopes and mailing", "box of 500", 49],
  ["ENV-C4-BRN", "Envelope C4, brown, peel and seal", "Envelopes and mailing", "box of 250", 46],
  ["ENV-BUB-A4", "Bubble mailer A4", "Envelopes and mailing", "box of 100", 68],
  ["ENV-BOX-M", "Shipping box 30 x 20 x 15 cm", "Envelopes and mailing", "bundle of 20", 44],
  ["ENV-TAPE-48", "Packing tape 48 mm x 66 m, clear", "Envelopes and mailing", "pack of 6", 23.4],
  ["ENV-LBL-A4", "Address labels A4, 24 per sheet", "Envelopes and mailing", "pack of 100 sheets", 36.9],

  ["DSK-STP-25", "Stapler, up to 25 sheets", "Desk accessories", "piece", 21.9],
  ["DSK-STA-246", "Staples 24/6", "Desk accessories", "box of 10 x 1000", 8.9],
  ["DSK-PCH-30", "Hole punch, 2 holes, up to 30 sheets", "Desk accessories", "piece", 27.5],
  ["DSK-CLP-33", "Paper clips 33 mm", "Desk accessories", "box of 10 x 100", 7.9],
  ["DSK-BND-32", "Binder clips 32 mm", "Desk accessories", "box of 12", 6.4],
  ["DSK-TPD-19", "Tape dispenser, desktop", "Desk accessories", "piece", 16.9],
  ["DSK-TAP-19", "Adhesive tape 19 mm x 33 m", "Desk accessories", "pack of 8", 12.8],
  ["DSK-SCS-21", "Scissors 21 cm", "Desk accessories", "piece", 11.9],
  ["DSK-ORG-MSH", "Desk organiser, metal mesh, black", "Desk accessories", "piece", 34],
  ["DSK-TRY-A4", "Letter tray A4, stackable, smoke", "Desk accessories", "piece", 13.5],

  ["EQP-SHR-CC", "Paper shredder, cross-cut, 10 sheets", "Office equipment", "piece", 489],
  ["EQP-LAM-A4", "Laminator A4", "Office equipment", "piece", 189],
  ["EQP-LMP-A4", "Laminating pouches A4, 80 micron", "Office equipment", "pack of 100", 32.9],
  ["EQP-CAL-12", "Desktop calculator, 12 digits", "Office equipment", "piece", 49.9],
  ["EQP-LBL-TH", "Label printer, thermal", "Office equipment", "piece", 349],
  ["EQP-WB-9060", "Whiteboard 90 x 60 cm, magnetic", "Office equipment", "piece", 119],
  ["EQP-BND-CMB", "Comb binding machine A4", "Office equipment", "piece", 329],
  ["EQP-TRM-A4", "Paper trimmer A4, guillotine", "Office equipment", "piece", 159],
];

// Written by hand: the Polish trade name a buyer would recognise, starting with the word for what the
// product is, and keywords that each name the product as a buyer would ("papier ksero", "flamastry",
// "black toner"). Search finds a product only by that first word and its keywords; the rest of the name
// narrows the choice. A keyword that pairs the family name with a property ("papier a4") makes this
// product the one a customer means by those words. Request and unit words ("pudełko", "ryza") are left
// out because search ignores them.
const POLISH: Record<string, [namePl: string, keywords: string[]]> = {
  "PAP-A4-080": ["Papier ksero A4 80 g, biały", ["papier a4", "kartki a4", "a4 copy paper", "papier ksero", "papier do drukarki", "kartki", "copy paper", "printer paper", "paper"]],
  "PAP-A4-090": ["Papier ksero A4 90 g, biały premium", ["papier ksero", "papier premium", "papier gruby", "papier do drukarki", "kartki", "copy paper", "premium paper", "paper"]],
  "PAP-A4-R80": ["Papier ksero z recyklingu A4 80 g", ["papier ksero", "papier z recyklingu", "papier ekologiczny", "papier eko", "papier makulaturowy", "papier do drukarki", "kartki", "copy paper", "recycled paper", "paper"]],
  "PAP-A3-080": ["Papier ksero A3 80 g, biały", ["papier ksero", "papier a3", "papier do drukarki", "kartki", "copy paper", "a3 copy paper", "paper"]],
  "PAP-A4-160": ["Karton A4 160 g, biały", ["karton", "brystol", "papier gruby", "card stock", "cardstock"]],
  "PAP-A4-COL": ["Papier kolorowy A4 80 g, mix pastelowy", ["papier kolorowy", "kartki kolorowe", "papier pastelowy", "kartki", "coloured paper", "colored paper", "paper"]],
  "PAP-A4-PHO": ["Papier fotograficzny A4 200 g, błyszczący", ["papier fotograficzny", "papier foto", "papier do zdjęć", "photo paper", "glossy paper", "paper"]],
  "PAP-NB-A5": ["Zeszyt A5 w kratkę, 80 kartek", ["zeszyt w kratkę", "notes", "notebook", "exercise book", "brulion w kratkę", "brulion"]],
  "PAP-NB-A4": ["Zeszyt A4 w linie, 96 kartek", ["zeszyt w linie", "notes", "notebook", "lined notebook", "brulion w linie", "brulion"]],
  "PAP-STK-76": ["Karteczki samoprzylepne 76 x 76 mm, żółte", ["karteczki samoprzylepne", "notes samoprzylepny", "żółte karteczki", "postit", "sticky notes"]],
  "PAP-FLP-20": ["Blok do flipchartu 65 x 100 cm, gładki", ["flipchart", "papier do flipchartu", "blok flipchart", "flipchart pad"]],

  "WRI-BP-BLU": ["Długopis, niebieski", ["długopis niebieski", "niebieski długopis", "blue pen", "ballpoint pen", "pen"]],
  "WRI-BP-BLK": ["Długopis, czarny", ["długopis czarny", "czarny długopis", "black pen", "ballpoint pen", "pen"]],
  "WRI-GEL-BLU": ["Długopis żelowy 0,5 mm, niebieski", ["długopis żelowy", "żelopis", "gel pen", "pen"]],
  "WRI-PCL-HB": ["Ołówek HB z gumką", ["ołówek drewniany", "ołówek hb", "pencil"]],
  "WRI-MP-05": ["Ołówek automatyczny 0,5 mm", ["ołówek automatyczny", "ołówek mechaniczny", "mechanical pencil", "pencil"]],
  "WRI-HL-YEL": ["Zakreślacz, żółty", ["zakreślacz żółty", "marker fluorescencyjny", "highlighter", "podkreślacz żółty", "podkreślacz"]],
  "WRI-HL-MIX": ["Zakreślacze, 4 kolory", ["zestaw zakreślaczy", "zakreślacze kolorowe", "highlighter", "podkreślacze kolorowe", "podkreślacz"]],
  "WRI-PM-BLK": ["Marker permanentny, czarny, okrągła końcówka", ["marker", "marker wodoodporny", "pisak", "permanent marker"]],
  "WRI-WB-MIX": ["Markery do tablic suchościeralnych, 4 kolory", ["marker do tablicy", "marker suchościeralny", "pisak do tablicy", "whiteboard marker", "marker", "marker do białej tablicy"]],
  "WRI-COR-TP": ["Korektor w taśmie 5 mm x 8 m", ["taśma korekcyjna", "myszka", "myszka do korekty", "correction tape", "korektor w myszce"]],

  "FIL-LA-A475": ["Segregator A4 75 mm, niebieski", ["segregator szeroki", "segregator 7,5 cm", "lever arch file", "binder", "segregator dźwigniowy"]],
  "FIL-LA-A450": ["Segregator A4 50 mm, czarny", ["segregator wąski", "segregator 5 cm", "lever arch file", "binder", "segregator dźwigniowy"]],
  "FIL-RB-A4": ["Segregator ringowy A4, 2 ringi, 25 mm", ["segregator ringowy", "teczka ringowa", "ring binder", "binder"]],
  "FIL-PP-100": ["Koszulki na dokumenty A4, przezroczyste", ["koszulka", "koszulki na dokumenty", "foliówki", "punched pockets", "sheet protectors", "koszulki groszkowe", "koszulki krystaliczne"]],
  "FIL-SF-A4": ["Teczki zawieszkowe A4, zielone", ["teczka zawieszkowa", "teczka", "zawieszki", "suspension file", "hanging file", "teczka wisząca"]],
  "FIL-DV-A4": ["Przekładki A4 kartonowe, 10 zakładek", ["separatory", "dividers", "index tabs", "przekładki do segregatora"]],
  "FIL-AB-080": ["Pudło archiwizacyjne 80 mm, tekturowe", ["pudło archiwizacyjne", "karton archiwizacyjny", "archive box", "karton do archiwizacji", "pudło na dokumenty"]],
  "FIL-CF-A4": ["Ofertówki A4, przezroczyste", ["ofertówka", "obwoluta", "teczka przezroczysta", "cut flush folder", "folder", "teczka typu l"]],
  "FIL-DW-A4": ["Teczka A4 z gumką", ["teczka z gumką", "teczka na dokumenty", "document wallet", "teczuszka z gumką"]],

  "TON-LJ-BLK": ["Toner laserowy, czarny, standardowa wydajność", ["toner czarny", "toner standardowy", "kartridż", "black toner", "laser toner", "toner"]],
  "TON-LJ-BLX": ["Toner laserowy, czarny, wysoka wydajność", ["toner czarny", "toner wysokowydajny", "toner xl", "kartridż", "black toner", "high yield toner", "toner"]],
  "TON-LJ-CYN": ["Toner laserowy, błękitny (cyan)", ["toner cyan", "toner niebieski", "toner kolorowy", "cyan toner", "toner"]],
  "TON-LJ-MAG": ["Toner laserowy, purpurowy (magenta)", ["toner magenta", "toner czerwony", "toner różowy", "toner kolorowy", "magenta toner", "toner"]],
  "TON-LJ-YEL": ["Toner laserowy, żółty", ["toner żółty", "toner kolorowy", "yellow toner", "toner"]],
  "TON-DR-STD": ["Bęben do drukarki laserowej", ["bębna", "bęben światłoczuły", "zespół bębna", "drum unit", "drum"]],
  "INK-IJ-BLK": ["Tusz do drukarki atramentowej, czarny", ["tusz czarny", "kartridż", "wkład atramentowy", "ink cartridge", "ink"]],
  "INK-IJ-COL": ["Tusz do drukarki atramentowej, trójkolorowy", ["tusz kolorowy", "tusz trójkolorowy", "kartridż", "wkład atramentowy", "ink cartridge", "ink"]],
  "INK-BT-BLK": ["Atrament w butelce 70 ml, czarny", ["tusz w butelce", "butelka tuszu", "ink bottle", "refill"]],

  "ENV-C6-WHT": ["Koperty C6, białe, samoklejące", ["koperta", "envelope"]],
  "ENV-DL-WHT": ["Koperty DL, białe, samoklejące", ["koperta", "koperta podłużna", "envelope"]],
  "ENV-DL-WIN": ["Koperty DL z okienkiem, białe", ["koperta", "koperta z okienkiem", "window envelope", "envelope"]],
  "ENV-C5-WHT": ["Koperty C5, białe, z paskiem", ["koperta", "koperty a5", "envelope"]],
  "ENV-C4-BRN": ["Koperty C4, brązowe, z paskiem", ["koperta", "koperty a4", "szara koperta", "koperta szara", "envelope"]],
  "ENV-BUB-A4": ["Koperty bąbelkowe A4", ["koperta bąbelkowa", "koperta z folią bąbelkową", "koperta", "bubble mailer", "padded envelope", "envelope", "koperta powietrzna", "koperta ochronna"]],
  "ENV-BOX-M": ["Karton wysyłkowy 30 x 20 x 15 cm", ["karton do wysyłki", "pudło", "pudło kartonowe", "shipping box", "cardboard box"]],
  "ENV-TAPE-48": ["Taśma pakowa 48 mm x 66 m, przezroczysta", ["taśma pakowa", "taśma do pakowania", "packing tape", "parcel tape", "taśma do kartonów"]],
  "ENV-LBL-A4": ["Etykiety adresowe A4, 24 na arkuszu", ["etykiety adresowe", "etykiety samoprzylepne", "naklejki", "address labels", "labels", "nalepki adresowe", "nalepki", "etykietki"]],

  "DSK-STP-25": ["Zszywacz do 25 kartek", ["stapler"]],
  "DSK-STA-246": ["Zszywki 24/6", ["staples"]],
  "DSK-PCH-30": ["Dziurkacz do 30 kartek", ["hole punch", "puncher", "dziurkarka", "perforator"]],
  "DSK-CLP-33": ["Spinacze biurowe 33 mm", ["spinacz", "paper clips", "clips", "spinacze do papieru"]],
  "DSK-BND-32": ["Klipsy biurowe 32 mm", ["klips", "binder clips", "clips", "klipy", "klamerki"]],
  "DSK-TPD-19": ["Podajnik do taśmy klejącej, biurkowy", ["podajnik do taśmy", "tape dispenser", "dyspenser do taśmy"]],
  "DSK-TAP-19": ["Taśma klejąca biurowa 19 mm x 33 m", ["taśma klejąca", "scotch", "adhesive tape", "sticky tape", "tape"]],
  "DSK-SCS-21": ["Nożyczki 21 cm", ["nożyce", "scissors"]],
  "DSK-ORG-MSH": ["Organizer na biurko, metalowa siatka, czarny", ["przybornik", "przybornik na biurko", "desk organiser", "desk organizer", "pojemnik na długopisy"]],
  "DSK-TRY-A4": ["Półka na dokumenty A4, dymiona", ["półka na dokumenty", "tacka na dokumenty", "szufladka", "letter tray", "kuweta na dokumenty", "korytko na dokumenty"]],

  "EQP-SHR-CC": ["Niszczarka dokumentów, ścinki, 10 kartek", ["niszczarka dokumentów", "shredder", "paper shredder", "szreder", "shreder"]],
  "EQP-LAM-A4": ["Laminator A4", ["laminarka", "maszyna do laminowania"]],
  "EQP-LMP-A4": ["Folia do laminowania A4, 80 mikronów", ["folia do laminowania", "folia do laminatora", "folia laminacyjna", "koszulki do laminowania", "laminating pouches"]],
  "EQP-CAL-12": ["Kalkulator biurowy, 12 cyfr", ["calculator"]],
  "EQP-LBL-TH": ["Drukarka etykiet, termiczna", ["drukarka etykiet", "etykieciarka", "label printer"]],
  "EQP-WB-9060": ["Tablica suchościeralna magnetyczna 90 x 60 cm", ["tablica suchościeralna", "tablica magnetyczna", "biała tablica", "whiteboard"]],
  "EQP-BND-CMB": ["Bindownica grzbietowa A4", ["maszyna do bindowania", "binding machine", "comb binder"]],
  "EQP-TRM-A4": ["Gilotyna biurowa A4", ["trymer", "obcinarka", "paper trimmer", "guillotine", "przycinarka"]],
};

type StockOverride = Pick<StockRecord, "onHand" | "reserved"> & Partial<Pick<StockRecord, "lastCountedAt" | "restock">>;

// The situations the sales assistant has to handle differently from "plenty in stock".
// Each kind appears at least twice so a demo or eval is not tied to a single SKU.
const STOCK_EDGE_CASES: Record<string, StockOverride> = {
  // Out of stock, delivery on the way.
  "PAP-A4-090": { onHand: 0, reserved: 0, restock: { date: "2026-12-18", quantity: 400 } },
  "TON-LJ-CYN": { onHand: 0, reserved: 0, restock: { date: "2026-12-22", quantity: 30 } },
  "ENV-C5-WHT": { onHand: 0, reserved: 0, restock: { date: "2027-01-08", quantity: 120 } },
  // Out of stock, nothing planned.
  "WRI-GEL-BLU": { onHand: 0, reserved: 0 },
  "EQP-BND-CMB": { onHand: 0, reserved: 0 },
  // Low stock.
  "TON-LJ-BLX": { onHand: 3, reserved: 1 },
  "EQP-SHR-CC": { onHand: 2, reserved: 0 },
  "FIL-SF-A4": { onHand: 5, reserved: 2 },
  // More promised than the last count covers.
  "PAP-A4-080": { onHand: 120, reserved: 180, restock: { date: "2026-12-17", quantity: 1200 } },
  "DSK-STA-246": { onHand: 14, reserved: 30 },
  "TON-LJ-MAG": { onHand: 4, reserved: 6, restock: { date: "2026-12-22", quantity: 30 } },
  // Not counted for more than 90 days.
  "ENV-C4-BRN": { onHand: 64, reserved: 6, lastCountedAt: "2026-08-20" },
  "EQP-WB-9060": { onHand: 17, reserved: 0, lastCountedAt: "2026-07-03" },
  "DSK-TRY-A4": { onHand: 210, reserved: 24, lastCountedAt: "2026-09-01" },
};

// Fixed addresses, not drawn from the seeded generator, so adding them changed no other generated value.
const CUSTOMER_ROWS: [company: string, city: string, street: string, postalCode: string][] = [
  ["Baltic Print Sp. z o.o.", "Gdańsk", "ul. Grunwaldzka 82", "80-244"],
  ["Baltic Print Services", "Gdynia", "ul. Świętojańska 40", "81-372"],
  ["Nordic Office Solutions Sp. z o.o.", "Warszawa", "ul. Prosta 20", "00-850"],
  ["Nordic Office Sp. k.", "Poznań", "ul. Półwiejska 2", "61-888"],
  ["Amber Quay Logistics S.A.", "Gdańsk", "ul. Elbląska 66", "80-718"],
  ["Vistula Ledger Accounting", "Warszawa", "ul. Marszałkowska 100", "00-026"],
  ["Greenfield Architects Sp. z o.o.", "Kraków", "ul. Długa 5", "31-147"],
  ["Copperline Law Partners", "Warszawa", "ul. Mokotowska 15", "00-640"],
  ["Tatra Ridge Engineering", "Kraków", "ul. Wielicka 28", "30-552"],
  ["Lanternworks Studio", "Wrocław", "ul. Ruska 22", "50-079"],
  ["Pinecone Language School", "Poznań", "ul. Garbary 10", "61-867"],
  ["Silesia Freight Forwarding Sp. z o.o.", "Katowice", "ul. Mariacka 10", "40-014"],
  ["Harbourlight Dental Clinic", "Szczecin", "al. Wojska Polskiego 30", "70-475"],
  ["Mazovia Property Management", "Warszawa", "ul. Puławska 145", "02-715"],
  ["Quillstone Publishing House", "Kraków", "ul. Starowiślna 40", "31-038"],
  ["Redbrick Coworking Sp. z o.o.", "Łódź", "ul. Piotrkowska 120", "90-006"],
  ["Oakmill Insurance Brokers", "Lublin", "ul. Narutowicza 12", "20-016"],
  ["Stork Meadow Kindergarten", "Bydgoszcz", "ul. Gdańska 60", "85-005"],
  ["Ironbridge Machinery S.A.", "Katowice", "ul. Chorzowska 50", "40-121"],
  ["Skylark Travel Agency", "Wrocław", "ul. Świdnicka 8", "50-066"],
  ["Foxglove Veterinary Practice", "Rzeszów", "ul. Rejtana 10", "35-326"],
  ["Bluewater Tax Advisers Sp. z o.o.", "Gdynia", "ul. Władysława IV 12", "81-353"],
  ["Millpond Software House", "Wrocław", "ul. Legnicka 48", "54-202"],
  ["Hazelwood Notary Office", "Toruń", "ul. Szeroka 20", "87-100"],
  ["Cedar Court Hotel", "Zakopane", "ul. Krupówki 15", "34-500"],
];

const FIRST_NAMES = ["Anna", "Piotr", "Katarzyna", "Tomasz", "Magdalena", "Marek", "Joanna", "Adam", "Ewa", "Jakub", "Monika", "Marcin"];
const LAST_NAMES = ["Zielny", "Borowik", "Lipiec", "Sokolik", "Wrzos", "Jarzyna", "Modrzew", "Kalina", "Dereniak", "Olcha", "Szafran", "Jawor"];

// Sales reps need both ends of the range: a regular with a long history and accounts with none.
const BUSIEST_CUSTOMER = "CUS-0003";
const BUSIEST_CUSTOMER_ORDERS = 14;
const CUSTOMERS_WITHOUT_ORDERS = new Set(["CUS-0002", "CUS-0013", "CUS-0021", "CUS-0025"]);

const UNIT_PL: Record<string, string> = {
  "ream of 500": "ryza (500 ark.)",
  "pack of 250": "opakowanie (250 ark.)",
  "pack of 50": "opakowanie (50 ark.)",
  piece: "szt.",
  "pack of 12 pads": "opakowanie (12 bloczków)",
  "pad of 20 sheets": "blok (20 ark.)",
  "box of 50": "pudełko (50 szt.)",
  "box of 12": "pudełko (12 szt.)",
  "box of 10": "pudełko (10 szt.)",
  "set of 4": "zestaw (4 szt.)",
  "pack of 100": "opakowanie (100 szt.)",
  "box of 25": "pudełko (25 szt.)",
  set: "komplet",
  "box of 1000": "karton (1000 szt.)",
  "box of 500": "karton (500 szt.)",
  "box of 250": "karton (250 szt.)",
  "box of 100": "karton (100 szt.)",
  "bundle of 20": "paczka (20 szt.)",
  "pack of 6": "opakowanie (6 rolek)",
  "pack of 100 sheets": "opakowanie (100 ark.)",
  "box of 10 x 1000": "opakowanie (10 x 1000 szt.)",
  "box of 10 x 100": "opakowanie (10 x 100 szt.)",
  "pack of 8": "opakowanie (8 rolek)",
};

function buildProducts(): Product[] {
  return PRODUCT_ROWS.map(([sku, name, category, unit, unitPrice]) => {
    const polish = POLISH[sku];
    if (!polish) throw new Error(`No Polish name for ${sku}`);
    const unitPl = UNIT_PL[unit];
    if (!unitPl) throw new Error(`No Polish unit for "${unit}"`);
    const [namePl, keywords] = polish;
    const cartridgeCode = CARTRIDGE_CODES[sku];
    const consumable = CONSUMABLE_CATEGORIES.has(category) || CONSUMABLE_PRODUCTS.has(sku);
    const fitsDevice = FITS_DEVICE[sku] ?? (cartridgeCode ? { kind: "printer" as const, code: cartridgeCode } : undefined);
    return {
      sku,
      name,
      namePl,
      keywords,
      category,
      unit,
      unitPl,
      unitPrice,
      ...(cartridgeCode && { cartridgeCode, cartridgeType: "compatible" as const }),
      ...(fitsDevice && { fitsDevice }),
      ...(consumable && { consumable }),
    };
  });
}

// Consumables are used up and bought again, so a regular buyer can be due to reorder them. Equipment
// (stapler, punch, laminator, shredder, whiteboard, trimmer, calculator) lasts for years: a customer who
// bought a laminator three times did so for three offices, not every month. Whole categories are
// consumable; from desk accessories and equipment only what they consume.
const CONSUMABLE_CATEGORIES = new Set(["Paper", "Writing", "Filing", "Toner and ink", "Envelopes and mailing"]);
const CONSUMABLE_PRODUCTS = new Set(["DSK-STA-246", "DSK-CLP-33", "DSK-BND-32", "DSK-TAP-19", "EQP-LMP-A4"]);

// Each toner, ink and drum Northdesk sells is a compatible replacement, not the device maker's original,
// for one manufacturer's cartridge code.
const CARTRIDGE_CODES: Record<string, string> = {
  "TON-LJ-BLK": "TN-2410",
  "TON-LJ-BLX": "TN-2420",
  "TON-LJ-CYN": "TN-243C",
  "TON-LJ-MAG": "TN-243M",
  "TON-LJ-YEL": "TN-243Y",
  "TON-DR-STD": "DR-2400",
  "INK-IJ-BLK": "PG-545",
  "INK-IJ-COL": "CL-546",
  "INK-BT-BLK": "T6641",
};

// Consumables other than cartridges that work only with a matching device. Staples must match the
// stapler's size (24/6). Laminating pouches must match the laminator's format and not exceed its maximum
// thickness: a thinner pouch works, a thicker one jams, so a laminator lists every format and thickness it
// takes and a pouch fits when its "A4 80 mic" is on that list.
const FITS_DEVICE: Record<string, { kind: "stapler" | "laminator"; code: string }> = {
  "DSK-STA-246": { kind: "stapler", code: "24/6" },
  "EQP-LMP-A4": { kind: "laminator", code: "A4 80 mic" },
};

type ConsumableKind = "toner" | "ink" | "drum" | "staples" | "pouches" | "binding_combs" | "labels";
type DeviceRow = {
  brand: string;
  device: string;
  deviceKind?: "printer" | "stapler" | "laminator" | "binding_machine" | "label_printer";
  sku?: string;
  cartridges: Partial<Record<ConsumableKind, string[]>>;
};

// Illustrative, not a supplier's list: well-known device-to-cartridge pairs, kept only where they are
// certain, model by model; a model that is not listed goes to the model hint, never to a family rule. HP and Kyocera devices take codes Northdesk does not sell, so the chat meets that case too.
const BROTHER_MONO = { toner: ["TN-2410", "TN-2420"], drum: ["DR-2400"] };
const BROTHER_COLOUR = {
  toner: ["TN-243BK", "TN-243C", "TN-243M", "TN-243Y", "TN-247BK", "TN-247C", "TN-247M", "TN-247Y"],
  drum: ["DR-243CL"],
};
const CANON_545 = { ink: ["PG-545", "PG-545XL", "CL-546", "CL-546XL"] };
const EPSON_664 = { ink: ["T6641", "T6642", "T6643", "T6644"] };
const COMPATIBILITY: DeviceRow[] = [
  ...[
    "HL-L2310D",
    "HL-L2350DW",
    "HL-L2370DN",
    "HL-L2375DW",
    "DCP-L2510D",
    "DCP-L2530DW",
    "DCP-L2550DN",
    "MFC-L2710DN",
    "MFC-L2710DW",
    "MFC-L2730DW",
    "MFC-L2750DW",
  ].map((model) => ({
    brand: "Brother",
    device: `Brother ${model}`,
    cartridges: BROTHER_MONO,
  })),
  ...[
    "HL-L3210CW",
    "HL-L3230CDW",
    "HL-L3270CDW",
    "DCP-L3510CDW",
    "DCP-L3550CDW",
    "MFC-L3710CW",
    "MFC-L3730CDN",
    "MFC-L3750CDW",
    "MFC-L3770CDW",
  ].map((model) => ({
    brand: "Brother",
    device: `Brother ${model}`,
    cartridges: BROTHER_COLOUR,
  })),
  ...[
    "PIXMA iP2850",
    "PIXMA MG2450",
    "PIXMA MG2550S",
    "PIXMA MG2950",
    "PIXMA MG3050",
    "PIXMA TS3150",
    "PIXMA TS3350",
    "PIXMA TR4550",
    "PIXMA TR4650",
  ].map((model) => ({
    brand: "Canon",
    device: `Canon ${model}`,
    cartridges: CANON_545,
  })),
  ...["L110", "L210", "L300", "L355", "L365", "L382", "L555", "L565"].map((model) => ({
    brand: "Epson",
    device: `Epson ${model}`,
    cartridges: EPSON_664,
  })),
  ...["LaserJet Pro M404n", "LaserJet Pro M404dn", "LaserJet Pro M404dw", "LaserJet Pro MFP M428dw", "LaserJet Pro MFP M428fdn", "LaserJet Pro MFP M428fdw"].map(
    (model) => ({ brand: "HP", device: `HP ${model}`, cartridges: { toner: ["CF259A", "CF259X"] } }),
  ),
  ...["LaserJet Pro M15a", "LaserJet Pro M15w", "LaserJet Pro MFP M28a", "LaserJet Pro MFP M28w"].map((model) => ({
    brand: "HP",
    device: `HP ${model}`,
    cartridges: { toner: ["CF244A"] },
  })),
  ...["ECOSYS P2040dn", "ECOSYS P2040dw"].map((model) => ({
    brand: "Kyocera",
    device: `Kyocera ${model}`,
    cartridges: { toner: ["TK-1160"] },
  })),
  ...["ECOSYS M2040dn", "ECOSYS M2540dn", "ECOSYS M2640idw"].map((model) => ({
    brand: "Kyocera",
    device: `Kyocera ${model}`,
    cartridges: { toner: ["TK-1170"] },
  })),
  // Northdesk's own devices, named as the catalogue names them. The stapler takes standard 24/6 and 26/6
  // staples (up to 25 sheets); the laminator takes A4 pouches up to 125 micron; the comb binder takes
  // standard A4 plastic combs with 21 rings; the thermal label printer takes thermal label rolls. Northdesk
  // sells only the 24/6 staples and the 80 micron pouches, so the rest answer as not carried.
  // No other makers' staplers or laminators: the size printed on the stapler or the pouch box is safer.
  { brand: "Northdesk", device: "Zszywacz do 25 kartek", deviceKind: "stapler", sku: "DSK-STP-25", cartridges: { staples: ["24/6", "26/6"] } },
  {
    brand: "Northdesk",
    device: "Laminator A4",
    deviceKind: "laminator",
    sku: "EQP-LAM-A4",
    cartridges: { pouches: ["A4 80 mic", "A4 100 mic", "A4 125 mic"] },
  },
  {
    brand: "Northdesk",
    device: "Bindownica grzbietowa A4",
    deviceKind: "binding_machine",
    sku: "EQP-BND-CMB",
    cartridges: { binding_combs: ["grzbiety A4 21 ringów"] },
  },
  {
    brand: "Northdesk",
    device: "Drukarka etykiet, termiczna",
    deviceKind: "label_printer",
    sku: "EQP-LBL-TH",
    cartridges: { labels: ["etykiety termiczne w rolce"] },
  },
];

// What a buyer would accept instead when a product cannot be supplied in time, best first. Written by hand:
// never another colour, format or purpose, so most products have none.
const SUBSTITUTES: Record<string, string[]> = {
  "PAP-A4-080": ["PAP-A4-R80", "PAP-A4-090"],
  "PAP-A4-090": ["PAP-A4-080"],
  "PAP-A4-R80": ["PAP-A4-080"],
  "WRI-BP-BLU": ["WRI-GEL-BLU"],
  "WRI-GEL-BLU": ["WRI-BP-BLU"],
  "TON-LJ-BLK": ["TON-LJ-BLX"],
  "TON-LJ-BLX": ["TON-LJ-BLK"],
};

// End of line: the supplier no longer makes these, so only what is on the shelf can be sold.
const END_OF_LINE = new Set(["WRI-GEL-BLU", "FIL-SF-A4", "PAP-A4-COL", "DSK-ORG-MSH", "EQP-BND-CMB"]);

function buildSupply(products: Product[]): SupplyTerms[] {
  return products.map((product) => {
    const expensive = product.unitPrice >= 100;
    // Paper comes from the mill in cartons of five reams; equipment one piece at a time.
    const orderMultiple = expensive ? 1 : product.unit.startsWith("ream") ? 5 : pick([5, 10, 10, 20], supplyRandom);
    const leadTimeDays = expensive ? int(5, 10, supplyRandom) : int(2, 7, supplyRandom);
    return { sku: product.sku, orderable: !END_OF_LINE.has(product.sku), leadTimeDays, orderMultiple };
  });
}

function buildStock(products: Product[]): StockRecord[] {
  return products.map((product) => {
    const expensive = product.unitPrice >= 100;
    const onHand = expensive ? int(8, 45) : int(40, 800);
    const reserved = random() < 0.25 ? 0 : int(0, Math.floor(onHand * 0.3));
    const lastCountedAt = daysFromReference(-int(3, 75));
    const restock =
      random() < 0.25
        ? { date: daysFromReference(int(3, 40)), quantity: expensive ? int(1, 6) * 10 : int(1, 12) * 50 }
        : undefined;

    const override = STOCK_EDGE_CASES[product.sku];
    const record: StockRecord = {
      sku: product.sku,
      onHand: override?.onHand ?? onHand,
      reserved: override?.reserved ?? reserved,
      lastCountedAt: override?.lastCountedAt ?? lastCountedAt,
    };
    const finalRestock = override ? override.restock : restock;
    if (finalRestock) record.restock = finalRestock;
    return record;
  });
}

function slug(company: string): string {
  return company
    .replace(/Sp\. z o\.o\.|Sp\. k\.|S\.A\./g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
}

const TAX_ID_WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7];

/** The same number with the right last digit. A few numbers have none, and then the next one is taken. */
function withCheckDigit(taxId: string): string {
  for (let number = Number(taxId.slice(0, 9)); ; number += 1) {
    const digits = String(number).padStart(9, "0");
    const check = TAX_ID_WEIGHTS.reduce((sum, weight, at) => sum + weight * Number(digits[at]), 0) % 11;
    if (check < 10) return `${digits}${check}`;
  }
}

function buildCustomers(): Customer[] {
  const taxIds = new Set<string>();
  return CUSTOMER_ROWS.map(([company, city, street, postalCode], index) => {
    // A leading zero can never be a valid Polish NIP, so no generated id belongs to a real company.
    let taxId = "";
    do {
      taxId = withCheckDigit(`00${String(int(0, 99_999_999)).padStart(8, "0")}`);
    } while (taxIds.has(taxId));
    taxIds.add(taxId);

    const firstName = pick(FIRST_NAMES);
    const lastName = pick(LAST_NAMES);
    return {
      id: `CUS-${String(index + 1).padStart(4, "0")}`,
      company,
      taxId,
      city,
      address: { street, postalCode },
      contact: {
        name: `${firstName} ${lastName}`,
        email: `${firstName}.${lastName}@${slug(company)}.example.com`.toLowerCase(),
        phone: `+48 555 010 ${100 + index}`,
      },
      customerSince: isoDate(Date.UTC(2016, 0, 1) + int(0, 3780) * DAY),
    };
  });
}

function statusFor(ageDays: number): OrderStatus {
  const roll = random();
  if (ageDays > 14) return roll < 0.9 ? "delivered" : "cancelled";
  if (ageDays > 5) return roll < 0.55 ? "shipped" : roll < 0.9 ? "delivered" : "cancelled";
  if (ageDays > 1) return roll < 0.4 ? "packed" : roll < 0.8 ? "shipped" : "processing";
  return roll < 0.7 ? "processing" : "packed";
}

function quantityFor(product: Product, source = random): number {
  if (product.unitPrice >= 150) return int(1, 3, source);
  if (product.unitPrice >= 40) return int(1, 10, source);
  return int(2, 40, source);
}

function buildOrders(products: Product[], customers: Customer[]): Order[] {
  const buyers = customers.filter((customer) => !CUSTOMERS_WITHOUT_ORDERS.has(customer.id));
  const drafts: Omit<Order, "id">[] = [];

  for (let index = 0; index < ORDER_COUNT; index++) {
    const customerId = index < BUSIEST_CUSTOMER_ORDERS ? BUSIEST_CUSTOMER : pick(buyers).id;

    // Extra weight on the last days, otherwise almost nothing would still be in processing, packed or shipped.
    const daysAgo = random() < 0.15 ? int(1, 9) : int(1, ORDER_WINDOW_DAYS);
    let placed = REFERENCE_DATE - daysAgo * DAY;
    // The wholesaler takes orders on working days only; weekend picks move back to Friday.
    const weekday = new Date(placed).getUTCDay();
    if (weekday === 6) placed -= DAY;
    if (weekday === 0) placed -= 2 * DAY;
    const ageDays = Math.round((REFERENCE_DATE - placed) / DAY);
    placed += int(7, 16) * 60 * 60 * 1000 + int(0, 59) * 60 * 1000;

    const lines: OrderLine[] = [];
    const lineCount = int(1, 6);
    while (lines.length < lineCount) {
      const product = pick(products);
      if (lines.some((line) => line.sku === product.sku)) continue;
      lines.push({ sku: product.sku, name: product.name, quantity: quantityFor(product), unitPrice: product.unitPrice });
    }

    const totalInGrosze = lines.reduce((sum, line) => sum + line.quantity * Math.round(line.unitPrice * 100), 0);
    drafts.push({
      customerId,
      placedAt: new Date(placed).toISOString(),
      status: statusFor(ageDays),
      lines,
      total: totalInGrosze / 100,
    });
  }

  drafts.sort((a, b) => a.placedAt.localeCompare(b.placedAt));
  return drafts.map((draft, index) => ({ id: `ORD-${10001 + index}`, ...draft }));
}

type Bundle = { anchor: string; companions: [sku: string, probability: number][] };

// Buying habits the add-on suggestions are meant to find. Recent orders are uniformly random, so
// these bundles in the archive are the only real signal. About half of the catalogue is in no
// bundle on purpose: for those products "nothing is usually bought with it" is the right answer.
const BUNDLES: Bundle[] = [
  { anchor: "PAP-A4-080", companions: [["TON-LJ-BLK", 0.75], ["DSK-STA-246", 0.5]] },
  { anchor: "PAP-A4-090", companions: [["TON-LJ-CYN", 0.7], ["TON-LJ-MAG", 0.7], ["TON-LJ-YEL", 0.7]] },
  { anchor: "FIL-LA-A475", companions: [["FIL-DV-A4", 0.8], ["FIL-PP-100", 0.7], ["DSK-PCH-30", 0.55]] },
  { anchor: "ENV-DL-WHT", companions: [["ENV-LBL-A4", 0.75], ["ENV-C5-WHT", 0.6]] },
  { anchor: "ENV-BOX-M", companions: [["ENV-TAPE-48", 0.85], ["ENV-BUB-A4", 0.55]] },
  { anchor: "EQP-WB-9060", companions: [["WRI-WB-MIX", 0.85], ["PAP-FLP-20", 0.6]] },
  { anchor: "EQP-LAM-A4", companions: [["EQP-LMP-A4", 0.85], ["EQP-TRM-A4", 0.5]] },
  { anchor: "DSK-STP-25", companions: [["DSK-STA-246", 0.85], ["DSK-CLP-33", 0.55]] },
  { anchor: "INK-IJ-BLK", companions: [["INK-IJ-COL", 0.8], ["PAP-A4-PHO", 0.6]] },
  { anchor: "PAP-NB-A5", companions: [["WRI-BP-BLU", 0.75], ["PAP-STK-76", 0.6], ["WRI-HL-YEL", 0.5]] },
];

// The first customer's own habit, different from what most copy-paper buyers add, so suggestions
// for this account can be told apart from the general ones.
const FIRST_CUSTOMER_BUNDLE: Bundle = {
  anchor: "PAP-A4-080",
  companions: [["TON-LJ-BLX", 0.8], ["FIL-LA-A450", 0.75]],
};
const FAVOURED_BUNDLE_SHARE = 0.8;

function buildArchive(products: Product[], buyerIds: string[], firstCustomerId: string): Order[] {
  const source = archiveRandom;
  const bySku = new Map(products.map((product) => [product.sku, product]));
  const toLine = (sku: string): OrderLine => {
    const product = bySku.get(sku);
    if (!product) throw new Error(`Bundle references unknown SKU ${sku}`);
    return { sku, name: product.name, quantity: quantityFor(product, source), unitPrice: product.unitPrice };
  };

  const favourites = new Map<string, Bundle[]>();
  for (const customerId of buyerIds) {
    const first = pick(BUNDLES, source);
    const second = pick(BUNDLES, source);
    favourites.set(customerId, first === second ? [first] : [first, second]);
  }
  favourites.set(firstCustomerId, [FIRST_CUSTOMER_BUNDLE]);
  const archiveCustomers = [firstCustomerId, ...buyerIds];

  const windowEnd = REFERENCE_DATE - (ORDER_WINDOW_DAYS + 1) * DAY;
  const drafts: Omit<Order, "id">[] = [];
  for (let index = 0; index < ARCHIVE_ORDER_COUNT; index++) {
    const customerId = pick(archiveCustomers, source);
    const bundle =
      source() < FAVOURED_BUNDLE_SHARE ? pick(favourites.get(customerId) ?? BUNDLES, source) : pick(BUNDLES, source);

    let placed = windowEnd - int(0, ARCHIVE_WINDOW_DAYS, source) * DAY;
    const weekday = new Date(placed).getUTCDay();
    if (weekday === 6) placed -= DAY;
    if (weekday === 0) placed -= 2 * DAY;
    placed += int(7, 16, source) * 60 * 60 * 1000 + int(0, 59, source) * 60 * 1000;

    const lines = [toLine(bundle.anchor)];
    for (const [sku, probability] of bundle.companions) {
      if (source() < probability) lines.push(toLine(sku));
    }
    const noiseLines = int(0, 2, source);
    for (let added = 0; added < noiseLines; ) {
      const product = pick(products, source);
      if (lines.some((line) => line.sku === product.sku)) continue;
      lines.push(toLine(product.sku));
      added++;
    }

    const totalInGrosze = lines.reduce((sum, line) => sum + line.quantity * Math.round(line.unitPrice * 100), 0);
    drafts.push({
      customerId,
      placedAt: new Date(placed).toISOString(),
      status: source() < ARCHIVE_CANCELLED_SHARE ? "cancelled" : "delivered",
      lines,
      total: totalInGrosze / 100,
    });
  }

  drafts.sort((a, b) => a.placedAt.localeCompare(b.placedAt));
  return drafts.map((draft, index) => ({ id: `ORD-${String(8001 + index).padStart(5, "0")}`, ...draft }));
}

const products = buildProducts();
const stock = buildStock(products);
// This customer was added later. The record and its orders are
// fixed and added after the seeded rows, so every generated id and figure stays as it was.
const FIRST_CUSTOMER: Customer = {
  id: "CUS-0000",
  company: "Wilk Consulting",
  taxId: "0000000017",
  city: "Warszawa",
  address: { street: "ul. Złota 44", postalCode: "00-120" },
  contact: {
    name: "Marek Wilk",
    email: "marek.wilk@wilk-consulting.example.com",
    phone: "+48 555 010 000",
  },
  customerSince: "2015-06-01",
};

const FIRST_CUSTOMER_ORDERS: { placedAt: string; status: OrderStatus; lines: [sku: string, quantity: number][] }[] = [
  { placedAt: "2026-12-14T11:30:00.000Z", status: "shipped", lines: [["PAP-A4-080", 20], ["TON-LJ-BLX", 2]] },
  { placedAt: "2026-12-14T12:15:00.000Z", status: "packed", lines: [["WRI-PM-BLK", 3], ["FIL-LA-A450", 12], ["EQP-CAL-12", 1]] },
  { placedAt: "2026-12-14T14:40:00.000Z", status: "processing", lines: [["ENV-C4-BRN", 5]] },
];

function buildFirstCustomerOrders(products: Product[], firstNumber: number): Order[] {
  return FIRST_CUSTOMER_ORDERS.map((order, index) => {
    const lines: OrderLine[] = order.lines.map(([sku, quantity]) => {
      const product = products.find((item) => item.sku === sku);
      if (!product) throw new Error(`First customer's order references unknown SKU ${sku}`);
      return { sku, name: product.name, quantity, unitPrice: product.unitPrice };
    });
    const totalInGrosze = lines.reduce((sum, line) => sum + line.quantity * Math.round(line.unitPrice * 100), 0);
    return {
      id: `ORD-${firstNumber + index}`,
      customerId: FIRST_CUSTOMER.id,
      placedAt: order.placedAt,
      status: order.status,
      lines,
      total: totalInGrosze / 100,
    };
  });
}

const generatedCustomers = buildCustomers();
const generatedOrders = buildOrders(products, generatedCustomers);
const customers = [FIRST_CUSTOMER, ...generatedCustomers];
const orders = [...generatedOrders, ...buildFirstCustomerOrders(products, 10001 + generatedOrders.length)];

for (const status of ["processing", "packed", "shipped", "delivered", "cancelled"]) {
  if (!orders.some((order) => order.status === status)) throw new Error(`No order with status ${status}; change SEED`);
}

const archive = buildArchive(
  products,
  generatedCustomers.filter((customer) => !CUSTOMERS_WITHOUT_ORDERS.has(customer.id)).map((customer) => customer.id),
  FIRST_CUSTOMER.id,
);

// `--out <dir>` writes elsewhere, so a test can compare a fresh run with data/ without touching it.
const outFlag = process.argv.indexOf("--out");
const dataDir = outFlag > 0 && process.argv[outFlag + 1] ? process.argv[outFlag + 1]! : join(import.meta.dir, "..", "data");
mkdirSync(dataDir, { recursive: true });
const supply = buildSupply(products);
const skus = new Set(products.map((product) => product.sku));
const substitutes = Object.fromEntries(
  products.map((product) => {
    const list = SUBSTITUTES[product.sku] ?? [];
    for (const sku of list) if (!skus.has(sku) || sku === product.sku) throw new Error(`Bad substitute ${sku} for ${product.sku}`);
    return [product.sku, list];
  }),
);

for (const [file, rows] of Object.entries({ products, stock, customers, orders, "order-archive": archive, supply })) {
  writeFileSync(join(dataDir, `${file}.json`), `${JSON.stringify(rows, null, 2)}\n`);
  console.log(`${file}.json: ${rows.length}`);
}
writeFileSync(join(dataDir, "substitutes.json"), `${JSON.stringify(substitutes, null, 2)}\n`);

const tableCodes = new Set(COMPATIBILITY.flatMap((row) => Object.values(row.cartridges).flat()));
for (const sku of CONSUMABLE_PRODUCTS) if (!skus.has(sku)) throw new Error(`Consumable ${sku} is not a product`);
for (const row of COMPATIBILITY) if (row.sku && !skus.has(row.sku)) throw new Error(`Device ${row.device} is not a product`);
for (const [sku, fits] of Object.entries(FITS_DEVICE)) {
  if (!skus.has(sku)) throw new Error(`Fitting product ${sku} is not a product`);
  if (!tableCodes.has(fits.code)) throw new Error(`No device in the compatibility table takes ${fits.code} (${sku})`);
}
for (const [sku, code] of Object.entries(CARTRIDGE_CODES)) {
  if (!skus.has(sku)) throw new Error(`Cartridge code for unknown product ${sku}`);
  if (!tableCodes.has(code)) throw new Error(`No device in the compatibility table takes ${code} (${sku})`);
}
writeFileSync(join(dataDir, "compatibility.json"), `${JSON.stringify(COMPATIBILITY, null, 2)}\n`);
console.log(`compatibility.json: ${COMPATIBILITY.length} devices`);
console.log(`substitutes.json: ${Object.values(substitutes).filter((list) => list.length).length} products with substitutes`);
