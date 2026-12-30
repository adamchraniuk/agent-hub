import type { Party, VatRate } from "../../../shared/types.ts";
import { cutPhoto, photo, scanned, scannedPages } from "./picture.ts";
import { type Column, type Sheet, type SheetLine, sheetPdf } from "./sheet.ts";

type Shown = (document: Uint8Array<ArrayBuffer>, at: number) => Promise<Uint8Array<ArrayBuffer>>;
const asText: Shown = async (document) => document;
const asScan: Shown = (document) => scannedPages(document, 1);
const asPhoto: Shown = async (document, at) => photo((await scanned(document)).image, "rotated", at);

const PERCENT: Record<VatRate, number> = { "23": 23, "8": 8, "5": 5, "0": 0, exempt: 0 };
/** Prices in grosze. With a discount the price is the one before it, as in FA(3), where a discount that is not in the price has a field of its own. */
function line(name: string, quantity: number, unit: string, unitPrice: number, vatRate: VatRate, discount?: number): SheetLine {
  const net = Math.round((quantity * unitPrice * (100 - (discount ?? 0))) / 100);
  const vat = Math.round((net * PERCENT[vatRate]) / 100);
  return { name, quantity, unit, unitPrice, vatRate, net, vat, gross: net + vat, ...(discount !== undefined && { discount }) };
}

const party = (name: string, taxId: string, address: string): Party => ({ name, taxId, address });
const NORTHDESK = party("Northdesk", "0052601817", "ul. Magazynowa 14, 00-010 Warszawa");
const BAKERY = party("Kwarcowa Piekarnia", "0048757499", "ul. Drożdżowa 5, 00-011 Warszawa");
const WARSAW = "00-030 Warszawa";

const USUAL: Column[] = ["at", "name", "quantity", "unit", "unitPrice", "vatRate", "net", "vat", "gross"];
type Given = Pick<Sheet, "number" | "seller" | "lines"> & Partial<Sheet> & { days: [issuedOn: string, soldOn: string | null, dueOn: string | null] };
function sheet({ days: [issuedOn, soldOn, dueOn], ...given }: Given): Sheet {
  const sum = (part: "net" | "vat" | "gross") => given.lines.reduce((all, one) => all + one[part], 0);
  return { layout: "classic", title: "Faktura VAT", issuedOn, soldOn, dueOn, paidOn: null, currency: "PLN", buyer: BAKERY, columns: USUAL, net: sum("net"), vat: sum("vat"), gross: sum("gross"), ...given };
}

const SCREWS = ["Wkręt do drewna 4x40", "Wkręt do drewna 5x60", "Kołek rozporowy 8 mm", "Zawias meblowy 35 mm", "Prowadnica kulkowa 450 mm", "Uchwyt relingowy 128 mm", "Klej montażowy 290 ml", "Taśma malarska 48 mm x 50 m", "Papier ścierny P120", "Wiertło do metalu 6 mm"];
const PAPERS = ["Teczka z gumką A4", "Koszulka A4, 100 szt.", "Zeszyt A5 60 kartek", "Marker permanentny czarny", "Kalendarz książkowy 2027", "Nożyczki biurowe 21 cm"];
const long = (names: string[], count: number, discounts?: number[]) => Array.from({ length: count }, (_, at) => {
  const [quantity, price, rate] = [1 + ((at * 7) % 24), 385 + ((at * 1_237) % 9_400), at % 9 === 5 ? "8" : "23"] as const;
  const name = `${names[at % names.length]}, partia ${at + 11}`;
  if (!discounts) return line(name, quantity, "szt.", price, rate);
  const discount = discounts[at % discounts.length]!;
  const after = Math.round((price * (100 - discount)) / 100);
  return { ...line(name, quantity, "szt.", after, rate), listPrice: price, discount };
});

const DOCUMENTS: [name: string, shown: Shown, sheet: Sheet][] = [
  ["two-pages", asText, sheet({ number: "FS-1187/11/2026", days: ["2026-10-30", "2026-10-28", "2026-11-27"], seller: party("Okucia Srebrny Borsuk Sp. z o.o.", "0063100013", `ul. Tokarska 18, ${WARSAW}`), buyer: NORTHDESK, lines: long(SCREWS, 38), carried: true, byRate: true })],
  ["two-pages-scan", (document) => scannedPages(document, 2), sheet({
    number: "2026/11/0093/H", days: ["2026-11-09", "2026-11-06", "2026-12-09"], seller: party("Hurtownia Papiernicza Zimorodek", "0063200022", `ul. Bibulasta 2, ${WARSAW}`), buyer: NORTHDESK, lines: long(PAPERS, 34, [10, 0, 15]), carried: true,
    columns: ["at", "name", "quantity", "unit", "listPrice", "discount", "priceAfter", "vatRate", "net", "vat", "gross"],
  })],
  ["rates", asText, sheet({
    number: "F/402/26", days: ["2026-09-17", "2026-09-16", "2026-10-01"], seller: party("Delikatesy Pod Żurawiem s.c.", "0063300025", `ul. Spiżowa 31/2, ${WARSAW}`), byRate: true, columns: ["at", "name", "quantity", "unit", "unitPrice", "vatRate", "net"],
    lines: [line("Mąka pszenna typ 550", 200, "kg", 310, "5"), line("Kakao ciemne", 12, "kg", 4200, "23"), line("Drożdże świeże", 50, "kg", 900, "8"), line("Szkolenie z higieny", 2, "os.", 25000, "exempt"), line("Masło 82%", 40, "kg", 3650, "5")],
  })],
  ["discount", asText, sheet({
    number: "FV 77/XI/2026", days: ["2026-11-03", "2026-10-31", "2026-11-17"], seller: party("Opakowania Zwinka Sp. z o.o.", "0063400028", `al. Kartonowa 90, ${WARSAW}`), columns: ["at", "name", "quantity", "unit", "unitPrice", "discount", "net", "vatRate", "vat", "gross"],
    lines: [line("Torba papierowa z nadrukiem", 1000, "szt.", 85, "23", 12), line("Karton 40x30x20", 150, "szt.", 340, "23", 5), line("Folia stretch 23 mic", 6, "rol.", 2890, "23", 0), line("Etykieta termiczna 58x40", 24, "rol.", 1125, "23", 20)],
  })],
  ["net-and-gross-prices", asText, sheet({
    number: "PAR/2026/3310", days: ["2026-08-24", "2026-08-21", "2026-09-23"], seller: party("Oświetlenie Świetlik Sp. z o.o.", "0063500020", `ul. Lampowa 6, ${WARSAW}`), columns: ["at", "name", "grossPrice", "unitPrice", "vatRate", "quantity", "unit", "gross", "vat", "net"],
    lines: [{ ...line("Lampa wisząca Orion", 4, "szt.", 24500, "23"), grossPrice: 30135 }, { ...line("Taśma LED 5 m", 10, "szt.", 6200, "23"), grossPrice: 7626 }, { ...line("Poradnik „Światło w sklepie”", 3, "egz.", 4000, "5"), grossPrice: 4200 }],
  })],
  ["recipient", asScan, sheet({
    number: "11/2026/558", days: ["2026-11-16", "2026-11-13", "2026-11-30"], seller: party("Meble Sklepowe Kasztan", "0063600023", `ul. Stolarska 44, ${WARSAW}`), recipient: party("Kwarcowa Piekarnia, sklep nr 3", "0063700026", "ul. Rogalowa 17, 05-500 Piaseczno"),
    lines: [line("Regał piekarniczy 200 cm", 3, "szt.", 89900, "23"), line("Lada narożna", 1, "szt.", 214000, "23"), line("Montaż w sklepie", 6, "godz.", 9500, "23")],
  })],
  ["other-numbers", asText, sheet({
    number: "S/26/11/00417", days: ["2026-11-02", "2026-10-30", null], seller: party("Chemia Gospodarcza Perkoz", "0063800029", `ul. Mydlana 12, ${WARSAW}`), dueText: "14 dni od daty wystawienia",
    others: [["Nr zamówienia", "ZAM/2026/10/2291"], ["Data zamówienia", "2026-10-29"], ["Dokument dostawy", "WZ/11/2026/1804"], ["Nr klienta", "K-00733"]],
    lines: [line("Płyn do podłóg 5 l", 8, "szt.", 3190, "23"), line("Ręcznik papierowy, 6 rolek", 20, "opak.", 1840, "23")],
  })],
  ["due-in-days-photo", asPhoto, sheet({
    number: "129/11/26/W", days: ["2026-11-18", null, null], seller: party("Woda i Lód Pliszka", "0063900021", `ul. Studzienna 3, ${WARSAW}`), dueText: "przelew, 21 dni",
    others: [["Zamówienie z dnia", "2026-11-05"], ["WZ", "WZ 2026/1129"]],
    lines: [line("Woda źródlana 18,9 l", 14, "butla", 2150, "23"), line("Dzierżawa dystrybutora", 1, "mies.", 4900, "23")],
  })],
  ["part-paid", asScan, sheet({
    number: "FV/2026/11/8841", days: ["2026-11-05", "2026-11-04", "2026-11-19"], seller: party("Serwis Pieców Salamandra", "0064000029", `ul. Żarowa 27, ${WARSAW}`), partPaid: { amount: 50000, on: "2026-11-05" },
    lines: [line("Naprawa pieca obrotowego", 5.5, "godz.", 18000, "23"), line("Uszczelka drzwi", 2, "szt.", 13450, "23"), line("Dojazd", 1, "usł.", 12000, "23")],
  })],
  ["stamp", asScan, sheet({ number: "KW-6120/2026", days: ["2026-11-13", "2026-11-09", "2026-12-04"], seller: party("Drukarnia Błękitna Sójka", "0064100021", `ul. Offsetowa 8, ${WARSAW}`), over: "stamp", lines: [line("Ulotka A5, kreda 130 g", 2500, "szt.", 19, "23"), line("Plakat B2", 40, "szt.", 1175, "23"), line("Projekt graficzny", 3, "godz.", 14000, "23")] })],
  ["pen", asPhoto, sheet({ number: "0361/2026/T", days: ["2026-11-14", "2026-11-12", "2026-11-28"], seller: party("Transport Jerzyk", "0064200024", `ul. Kurierska 55, ${WARSAW}`), over: "pen", buyer: NORTHDESK, lines: [line("Kurs Warszawa-Radom", 3, "kurs", 41000, "23"), line("Postój", 2.5, "godz.", 6000, "23")] })],
  ["low-resolution", (document) => scannedPages(document, 1, { height: 780, quality: 40 }), sheet({
    number: "FA/6838/11/2026", days: ["2026-10-08", "2026-10-07", "2026-10-29"], seller: party("Ogrodnictwo Zielony Dzięcioł", "0064300027", `ul. Szklarniowa 68, ${WARSAW}`),
    lines: [line("Ziemia uniwersalna 50 l", 16, "wor.", 1865, "8"), line("Doniczka ceramiczna 18 cm", 36, "szt.", 1389, "23"), line("Nawóz do iglaków 5 kg", 6, "szt.", 3685, "8")],
  })],
  ["cut-photo", cutPhoto, sheet({ number: "2026-11-3057", days: ["2026-09-01", "2026-08-31", "2026-09-15"], seller: party("Zakład Szklarski Gil", "0064400036", `ul. Hutnicza 5, ${WARSAW}`), lines: [line("Szyba hartowana 80x120", 2, "szt.", 36500, "23"), line("Lustro 60x90", 4, "szt.", 15800, "23"), line("Silikon bezbarwny", 5, "szt.", 1690, "23")] })],
  ["covered-number", asScan, sheet({ number: "FV/2026/11/7352", days: ["2026-11-10", "2026-11-07", "2026-12-01"], covered: "number", seller: party("Pralnia Biała Czapla", "0064500022", `ul. Krochmalna 71, ${WARSAW}`), lines: [line("Pranie odzieży roboczej", 64, "kg", 780, "23"), line("Odbiór i dowóz", 4, "kurs", 3500, "23")] })],
  ["covered-due-date", asScan, sheet({ number: "88/K/11/2026", days: ["2026-10-22", "2026-10-19", "2026-11-12"], covered: "dueOn", seller: party("Klucze i Zamki Dudek", "0064600025", `ul. Zasuwowa 9, ${WARSAW}`), lines: [line("Wkładka patentowa", 3, "szt.", 11900, "23"), line("Dorobienie klucza", 12, "szt.", 1500, "23")] })],
  ["covered-line", asPhoto, sheet({ number: "FS/11/2026/265", days: ["2026-07-29", "2026-07-27", "2026-08-19"], covered: "line", seller: party("Tekstylia Szary Wróbel", "0064800020", `ul. Tkacka 23, ${WARSAW}`), lines: [line("Fartuch kelnerski", 18, "szt.", 5450, "23"), line("Czapka piekarska", 30, "szt.", 1720, "23")] })],
  ["covered-tax-number", asScan, sheet({ number: "1406/2026", days: ["2026-11-06", "2026-11-01", "2026-11-23"], covered: "sellerTaxId", seller: party("Alarmy Nocna Pustułka", "0064700028", `ul. Strażnicza 14, ${WARSAW}`), lines: [line("Monitoring obiektu", 1, "mies.", 28000, "23"), line("Wymiana akumulatora", 2, "szt.", 16500, "23")] })],
];

export const HARD = DOCUMENTS.map(([name, shown, paper], at) => ({ name, paper, isPdf: shown !== asPhoto && shown !== cutPhoto, content: async () => shown(await sheetPdf(paper), at) }));
