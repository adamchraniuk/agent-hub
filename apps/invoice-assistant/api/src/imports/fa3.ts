import type { Line, Party, VatRate } from "../../../shared/types.ts";
import { invoiceKey } from "../invoices/save.ts";
import { vatOf } from "../invoices/vat.ts";
import { type ReadInvoice, refuse } from "./source.ts";
import { type Element, readXml } from "./xml.ts";

export const FA3 = "http://crd.gov.pl/wzor/2025/06/25/13775/";

const RATES: Record<string, VatRate> = { "23": "23", "8": "8", "5": "5", "0 KR": "0", zw: "exempt" };
/** Sums of sales by rate: 23%, 8%, 5%, 0% in Poland, exempt. */
const NET = ["P_13_1", "P_13_2", "P_13_3", "P_13_6_1", "P_13_7"];
const VAT = ["P_14_1", "P_14_2", "P_14_3"];
/** Taxi flat rate, sales settled in another country, outside of Poland, reverse charge, margin. */
const ELSEWHERE = ["P_13_4", "P_13_5", "P_13_6_2", "P_13_6_3", "P_13_8", "P_13_9", "P_13_10", "P_13_11"];

const outOfScope = (pl: string, en: string) => refuse(`Asystent nie obsługuje takiej faktury: ${pl}.`, `The assistant does not handle such an invoice: ${en}.`);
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

/** Moves the point instead of multiplying, which would not be exact. */
function shifted(value: string, path: string): number {
  const [, sign, whole, part = ""] = /^(-?)(\d{1,14})(?:\.(\d{1,8}))?$/.exec(value) ?? wrong(path);
  return Number(`${sign}${whole}${part.slice(0, 2).padEnd(2, "0")}.${part.slice(2) || "0"}`);
}
function money(value: string, path: string): number {
  const grosze = shifted(value, path);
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
    taxId: polish ?? `${maybe(who, "KodUE") ?? ""}${maybe(who, "NrVatUE") ?? maybe(who, "NrID") ?? ""}`,
    address: [maybe(side, "Adres/AdresL1"), maybe(side, "Adres/AdresL2"), country === "PL" ? undefined : country].filter(Boolean).join(", "),
  };
}

function line(row: Element): Line {
  const rate = text(row, "P_12");
  const vatRate = Object.hasOwn(RATES, rate) ? RATES[rate]! : outOfScope(`stawka VAT „${rate}”`, `the VAT rate "${rate}"`);
  const quantity = text(row, "P_8B");
  if (!/^-?\d{1,16}(\.\d{1,6})?$/.test(quantity)) wrong("P_8B");
  const net = money(text(row, "P_11"), "P_11");
  const stated = maybe(row, "P_11Vat");
  const vat = stated === undefined ? vatOf(net, vatRate) : money(stated, "P_11Vat");
  return { name: text(row, "P_7"), quantity: Number(quantity), unit: maybe(row, "P_8A") ?? "", unitPrice: shifted(text(row, "P_9A"), "P_9A"), vatRate, net, vat, gross: net + vat };
}

/** The sums are those that the document states, also when its lines say something else. */
export function readFa3(content: Uint8Array): ReadInvoice {
  const root = find(readXml(content, FA3), "Faktura") ?? refuse("To nie jest e-faktura w strukturze FA(3).", "This is not an e-invoice in the FA(3) structure.");
  const body = find(root, "Fa") ?? refuse("W pliku brakuje pola Fa.", "The field Fa is missing in the file.");
  const currency = text(body, "KodWaluty");
  if (currency !== "PLN") outOfScope(`waluta ${currency}`, `the currency ${currency}`);
  const kind = text(body, "RodzajFaktury");
  if (kind !== "VAT") outOfScope(`rodzaj ${kind}, a nie zwykła faktura VAT`, `the kind ${kind}, not a plain VAT invoice`);
  if (ELSEWHERE.some((name) => sum(body, [name]) !== 0)) outOfScope("szczególna procedura VAT", "a special VAT procedure");

  const rows = all(body, "FaWiersz");
  if (!rows.length) refuse("Faktura nie ma pozycji.", "The invoice has no lines.");
  const issuedOn = date(text(body, "P_1"), "P_1");
  const soldOn = maybe(body, "P_6") ?? maybe(body, "OkresFa/P_6_Do") ?? latest(rows.flatMap((row) => maybe(row, "P_6A") ?? [])) ?? issuedOn;
  const payment = find(body, "Platnosc");
  const dueOn = latest((payment ? all(payment, "TerminPlatnosci") : []).flatMap((term) => maybe(term, "Termin") ?? []));
  const invoice = {
    number: text(body, "P_2"),
    issuedOn,
    soldOn: date(soldOn, "P_6"),
    dueOn: dueOn === undefined ? null : date(dueOn, "Termin"),
    seller: party(root, "Podmiot1"),
    buyer: party(root, "Podmiot2"),
    lines: rows.map(line),
    net: sum(body, NET),
    vat: sum(body, VAT),
    gross: money(text(body, "P_15"), "P_15"),
  };
  return { key: invoiceKey(invoice), ...invoice };
}
