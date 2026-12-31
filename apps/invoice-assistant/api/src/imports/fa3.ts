import type { Line, OutOfScope, Party, VatRate } from "../../../shared/types.ts";
import { hundredths } from "../invoices/hundredths.ts";
import { invoiceKey } from "../invoices/save.ts";
import { vatOf } from "../invoices/vat.ts";
import { type ReadInvoice, refuse } from "./source.ts";
import { type Element, readXml } from "./xml.ts";

export const FA3 = "http://crd.gov.pl/wzor/2025/06/25/13775/";

const RATES: Record<string, VatRate> = { "23": "23", "8": "8", "5": "5", "0 KR": "0", zw: "exempt" };
const OTHER_RATES = ["22", "7", "4", "3", "0 WDT", "0 EX", "oo", "np I", "np II"];
const KINDS: Record<string, OutOfScope[]> = {
  VAT: [], KOR: ["correction"], KOR_ZAL: ["correction"], KOR_ROZ: ["correction"], ZAL: ["advance"], ROZ: ["advance"], UPR: ["simplified"],
};
/** Sums of sales by rate: 23%, 8%, 5%, 0% in Poland, exempt. */
const NET = ["P_13_1", "P_13_2", "P_13_3", "P_13_6_1", "P_13_7"];
const VAT = ["P_14_1", "P_14_2", "P_14_3"];
/** Taxi flat rate, sales settled in another country, outside of Poland, reverse charge, margin. */
const ELSEWHERE = ["P_13_4", "P_13_5", "P_13_6_2", "P_13_6_3", "P_13_8", "P_13_9", "P_13_10", "P_13_11"];
const VAT_ELSEWHERE = ["P_14_4", "P_14_5"];

const wrong = (path: string) => refuse(`Nieprawidłowa wartość pola ${path}.`, `The value of the field ${path} is wrong.`);

const all = (from: Element, name: string) => from.children.filter((child) => child.name === name);

function find(from: Element, path: string): Element | undefined {
  let at: Element | undefined = from;
  for (const name of path.split("/")) {
    const found: Element[] = at ? all(at, name) : [];
    if (found.length > 1) refuse(`Pole ${path} jest w pliku więcej niż raz.`, `The field ${path} is in the file more than once.`);
    at = found[0];
  }
  return at;
}

function maybe(from: Element, path: string): string | undefined {
  const text = find(from, path)?.text.trim().replace(/\s+/g, " ");
  if (text && text.length > 512) wrong(path);
  return text || undefined;
}
const text = (from: Element, path: string) => maybe(from, path) ?? refuse(`W pliku brakuje pola ${path}.`, `The field ${path} is missing in the file.`);

const price = (value: string, path: string) => hundredths(value) ?? wrong(path);
function money(value: string, path: string): number {
  const grosze = price(value, path);
  return Number.isSafeInteger(grosze) ? grosze : wrong(path);
}
const sum = (from: Element, names: string[]) => names.reduce((all, name) => all + money(maybe(from, name) ?? "0", name), 0);

function date(value: string, path: string): string {
  const at = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(at.getTime()) && at.toISOString().startsWith(value) ? value : wrong(path);
}
const latest = (days: string[]) => days.toSorted().at(-1);

function party(root: Element, name: "Podmiot1" | "Podmiot2"): Party {
  const side = find(root, name) ?? refuse(`W pliku brakuje pola ${name}.`, `The field ${name} is missing in the file.`);
  const who = find(side, "DaneIdentyfikacyjne") ?? refuse(`W pliku brakuje danych pola ${name}.`, `The data of the field ${name} is missing in the file.`);
  const polish = name === "Podmiot1" ? text(who, "NIP") : maybe(who, "NIP");
  if (polish && !/^\d{10}$/.test(polish)) wrong(`${name}/NIP`);
  const country = maybe(side, "Adres/KodKraju");
  return {
    name: text(who, "Nazwa"),
    taxId: polish ?? `${maybe(who, "KodUE") ?? ""}${maybe(who, "NrVatUE") ?? [maybe(who, "KodKraju"), maybe(who, "NrID")].filter(Boolean).join(" ")}`,
    address: [maybe(side, "Adres/AdresL1"), maybe(side, "Adres/AdresL2"), country === "PL" ? undefined : country].filter(Boolean).join(", "),
  };
}

function line(row: Element): Line {
  const rate = text(row, "P_12");
  const vatRate = RATES[rate]!;
  const quantity = text(row, "P_8B");
  if (!/^-?\d{1,16}(\.\d{1,6})?$/.test(quantity)) wrong("P_8B");
  const net = money(text(row, "P_11"), "P_11");
  const stated = maybe(row, "P_11Vat");
  const vat = stated === undefined ? vatOf(net, vatRate) : money(stated, "P_11Vat");
  const discount = Math.abs(price(maybe(row, "P_10") ?? "0", "P_10"));
  return { name: text(row, "P_7"), quantity: Number(quantity), unit: maybe(row, "P_8A") ?? "", unitPrice: price(text(row, "P_9A"), "P_9A"), ...(discount && { discount }), vatRate, net, vat, gross: net + vat };
}

/** KSeF allows 10,000. The list and the Findings read the lines of a whole Office each time. */
const MAX_LINES = 500;

function scopeOf(body: Element, currency: string, rows: Element[]): OutOfScope[] {
  const kind = text(body, "RodzajFaktury");
  const found = [...(currency === "PLN" ? [] : ["currency" as const]), ...(Object.hasOwn(KINDS, kind) ? KINDS[kind]! : wrong("RodzajFaktury"))];
  if (ELSEWHERE.some((name) => sum(body, [name]) !== 0)) found.push("procedure");
  // Lines of the other kinds may lack anything, so they are looked at only in a plain Invoice.
  if (found.length) return found;
  if (!rows.length) refuse("Faktura nie ma pozycji.", "The invoice has no lines.");
  if (rows.length > MAX_LINES) refuse(`Faktura ma ${rows.length} pozycji. Najwięcej może być ${MAX_LINES}.`, `The invoice has ${rows.length} lines. There can be at most ${MAX_LINES}.`);
  const rates = rows.map((row) => text(row, "P_12"));
  if (!rates.every((rate) => Object.hasOwn(RATES, rate) || OTHER_RATES.includes(rate))) wrong("P_12");
  if (rates.some((rate) => OTHER_RATES.includes(rate))) found.push("rate");
  if (rows.some((row) => !maybe(row, "P_11") && maybe(row, "P_11A"))) found.push("gross_prices");
  return found;
}

function paidOn(payment: Element): string | null {
  const day = maybe(payment, "Zaplacono") === "1" ? maybe(payment, "DataZaplaty")
    : maybe(payment, "ZnacznikZaplatyCzesciowej") === "2" ? latest(all(payment, "ZaplataCzesciowa").flatMap((part) => maybe(part, "DataZaplatyCzesciowej") ?? []))
    : undefined;
  return day === undefined ? null : date(day, "DataZaplaty");
}

const TEXTS: Record<string, (field: Element) => string> = {
  DodatkowyOpis: (field) => [one(field, "Klucz"), one(field, "Wartosc")].filter(Boolean).join(": "),
  OpisPlatnosci: (field) => field.text,
  TerminOpis: (field) => `Termin płatności: ${["Ilosc", "Jednostka", "ZdarzeniePoczatkowe"].map((name) => one(field, name)).filter(Boolean).join(" ")}`,
  Skonto: (field) => `Skonto: ${["WysokoscSkonta", "WarunkiSkonta"].map((name) => one(field, name)).filter(Boolean).join(", ")}`,
  NrZamowienia: (field) => `Numer zamówienia: ${field.text}`,
  NrUmowy: (field) => `Numer umowy: ${field.text}`,
  NrPartiiTowaru: (field) => `Numer partii towaru: ${field.text}`,
  WarunkiDostawy: (field) => `Warunki dostawy: ${field.text}`,
  PrzyczynaKorekty: (field) => `Przyczyna korekty: ${field.text}`,
  StopkaFaktury: (field) => field.text,
};
const one = (from: Element, name: string) => all(from, name)[0]?.text.trim() || undefined;
/** Nothing in them can be wrong, so they never stop an import. */
const textsIn = (from: Element): string[] =>
  from.children.flatMap((child) => (Object.hasOwn(TEXTS, child.name) ? TEXTS[child.name]!(child).trim() || [] : textsIn(child)));

/** The sums are those that the document states, also when its lines say something else. */
export function readFa3(content: Uint8Array): ReadInvoice {
  const root = find(readXml(content, FA3), "Faktura") ?? refuse("To nie jest e-faktura w strukturze FA(3).", "This is not an e-invoice in the FA(3) structure.");
  const body = find(root, "Fa") ?? refuse("W pliku brakuje pola Fa.", "The field Fa is missing in the file.");
  const currency = text(body, "KodWaluty");
  if (!/^[A-Z]{3}$/.test(currency)) wrong("KodWaluty");
  const rows = all(body, "FaWiersz");
  const outOfScope = scopeOf(body, currency, rows);

  const issuedOn = date(text(body, "P_1"), "P_1");
  const soldOn = maybe(body, "P_6") ?? maybe(body, "OkresFa/P_6_Do") ?? latest(rows.flatMap((row) => maybe(row, "P_6A") ?? [])) ?? issuedOn;
  const payment = find(body, "Platnosc");
  const dueOn = latest((payment ? all(payment, "TerminPlatnosci") : []).flatMap((term) => maybe(term, "Termin") ?? []));
  const invoice = {
    number: text(body, "P_2"),
    issuedOn,
    soldOn: date(soldOn, "P_6"),
    dueOn: dueOn === undefined ? null : date(dueOn, "Termin"),
    paidOn: payment ? paidOn(payment) : null,
    knowsDiscounts: true,
    seller: party(root, "Podmiot1"),
    buyer: party(root, "Podmiot2"),
    currency,
    outOfScope,
    lines: outOfScope.length ? [] : rows.map(line),
    // Without its lines the names of the goods are still a part of the contents.
    texts: [...(outOfScope.length ? rows.flatMap((row) => one(row, "P_7") ?? []) : []), ...textsIn(root)],
    net: sum(body, [...NET, ...ELSEWHERE]),
    vat: sum(body, [...VAT, ...VAT_ELSEWHERE]),
    gross: money(text(body, "P_15"), "P_15"),
  };
  return { key: invoiceKey(invoice), ...invoice };
}
