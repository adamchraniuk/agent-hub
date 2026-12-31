import { createHash } from "node:crypto";
import type { Party, VatRate } from "../../../shared/types.ts";
import { vatOf } from "../invoices/vat.ts";
import { DEMO } from "../office/demo.ts";
import { FA3, readFa3 } from "./fa3.ts";
import type { Source } from "./source.ts";

type Item = [name: string, quantity: number, unit: string, zloty: number, rate: VatRate];
interface Prepared {
  daysAgo: number;
  daysToPay: number;
  number: (month: string, year: string) => string;
  seller: Party;
  buyer: Party;
  items: Item[];
  /** EUR: how many złoty for one. */
  euro?: number;
  /** At the foot of the document. */
  note?: string;
  /** Corrects an Invoice with this number, issued so many days before it. */
  corrects?: { number: (month: string, year: string) => string; daysBefore: number };
}

const party = (name: string, taxId: string, address: string): Party => ({ name, taxId, address });
const [NORTHDESK, BAKERY, STUDIO] = DEMO.map(({ name, taxId, address }) => party(name, taxId, address)) as [Party, Party, Party];

/** Not in the Office at the start, so that an import has something to bring. */
const PREPARED: Prepared[] = [
  {
    daysAgo: 1, daysToPay: 14, number: (month, year) => `CK/${year}/${month}/19`, buyer: NORTHDESK,
    seller: party("Czyste Kąty Sp. z o.o.", "0037983654", "ul. Miotlana 5, 00-015 Warszawa"),
    items: [["Sprzątanie magazynu", 12, "godz.", 55, "23"], ["Środki czystości", 1, "kpl.", 140, "23"]],
    note: "Uwagi do sprzątania prosimy zgłaszać w ciągu 2 dni roboczych.",
  },
  {
    daysAgo: 2, daysToPay: 7, number: (month, year) => `KP/3/${month}/${year}`, seller: BAKERY, buyer: NORTHDESK,
    items: [["Poczęstunek na szkolenie", 40, "szt.", 18, "8"], ["Chleb żytni", 20, "szt.", 7, "5"]],
  },
  {
    daysAgo: 4, daysToPay: 14, number: (month, year) => `SM/${month}/${year}/702`, buyer: BAKERY,
    seller: party("Serowarnia Mglista Hala", "0072670833", "ul. Podhalańska 9, 00-016 Warszawa"),
    items: [["Twaróg do wypieków", 60, "kg", 21, "5"], ["Masło", 40, "kg", 34, "5"]],
    note: "Nabiał przewożony w chłodni. Reklamacje temperatury tylko przy odbiorze towaru.",
  },
  {
    daysAgo: 6, daysToPay: 21, number: (month, year) => `ST/${year}/${month}/D`, seller: STUDIO,
    buyer: party("Muzeum Starych Map", "0047774024", "ul. Kartografów 12, 00-017 Warszawa"),
    items: [["Katalog wystawy, projekt", 30, "godz.", 160, "23"]],
  },
  {
    daysAgo: 9, daysToPay: 14, number: (month, year) => `FV/${year}/${month}/3310`, buyer: STUDIO,
    seller: party("Komputery Zimorodek Sp. z o.o.", "0010640238", "ul. Procesorowa 2, 00-018 Warszawa"),
    items: [["Monitor 27 cali", 2, "szt.", 1290, "23"], ["Kalibracja kolorów", 2, "usł.", 150, "23"]],
    note: "Gwarancja na monitory: 36 miesięcy, naprawa u klienta.",
  },
  {
    daysAgo: 12, daysToPay: 14, number: (month, year) => `BHP/${month}/${year}/44`, buyer: BAKERY,
    seller: party("Kursy Bezpieczna Dłoń", "0031523360", "ul. Szkolna 31, 00-019 Warszawa"),
    items: [["Kurs zawodowy, obsługa pieców", 3, "os.", 420, "exempt"], ["Podręcznik", 3, "szt.", 40, "5"]],
  },
  {
    daysAgo: 3, daysToPay: 14, number: (month, year) => `FK/${year}/${month}/27`, buyer: STUDIO, euro: 4.25,
    seller: party("Fonty Kolibri Sp. z o.o.", "0057814050", "ul. Szeryfowa 8, 00-026 Warszawa"),
    items: [["Licencja na krój pisma", 2, "szt.", 90, "23"]],
  },
  {
    daysAgo: 5, daysToPay: 14, number: (month, year) => `KOR/${year}/${month}/6`, buyer: NORTHDESK, corrects: { number: (month, year) => `KS/${year}/${month}/93`, daysBefore: 10 },
    seller: party("Kartony Stary Bóbr Sp. z o.o.", "0040061344", "ul. Tekturowa 40, 00-027 Warszawa"),
    items: [["Karton klapowy, zwrot", -50, "szt.", 4, "23"]],
  },
];

const day = (from: string, shift: number) => {
  const at = new Date(`${from}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + shift);
  return at.toISOString().slice(0, 10);
};

/** CRC-8 with the polynomial 0x07, as the documentation of KSeF asks for. */
function checksum(text: string): string {
  let crc = 0;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 0x80 ? (crc << 1) ^ 0x07 : crc << 1) & 0xff;
  }
  return crc.toString(16).padStart(2, "0").toUpperCase();
}
function ksefNumber(seller: Party, issuedOn: string, number: string): string {
  const start = `${seller.taxId}-${issuedOn.replaceAll("-", "")}-${createHash("sha256").update(`${seller.taxId}/${number}`).digest("hex").slice(0, 12).toUpperCase()}`;
  return `${start}-${checksum(start)}`;
}

const escaped = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const amount = (grosze: number) => (grosze / 100).toFixed(2);
const RATE: Record<VatRate, string> = { "23": "23", "8": "8", "5": "5", "0": "0 KR", exempt: "zw" };
const TOTALS: [VatRate, net: string, vat?: string][] = [["23", "P_13_1", "P_14_1"], ["8", "P_13_2", "P_14_2"], ["5", "P_13_3", "P_14_3"], ["0", "P_13_6_1"], ["exempt", "P_13_7"]];

const address = (text: string) => {
  const [street, city] = text.split(", ") as [string, string];
  return `<Adres><KodKraju>PL</KodKraju><AdresL1>${escaped(street)}</AdresL1><AdresL2>${escaped(city)}</AdresL2></Adres>`;
};
const side = ({ name, taxId, address: where }: Party) => `<DaneIdentyfikacyjne><NIP>${taxId}</NIP><Nazwa>${escaped(name)}</Nazwa></DaneIdentyfikacyjne>
    ${address(where)}`;

function document({ daysAgo, daysToPay, number, seller, buyer, items, euro, note, corrects }: Prepared, today: string) {
  const issuedOn = day(today, -daysAgo);
  const own = number(issuedOn.slice(5, 7), issuedOn.slice(0, 4));
  const lines = items.map(([name, quantity, unit, zloty, rate]) => ({ name, quantity, unit, price: zloty * 100, rate, net: quantity * zloty * 100 }));
  const sums = TOTALS.flatMap(([rate, netField, vatField]) => {
    const net = lines.filter((line) => line.rate === rate).reduce((sum, line) => sum + line.net, 0);
    return net ? [{ netField, vatField, net, vat: vatOf(net, rate) }] : [];
  });
  const exempt = items.some(([, , , , rate]) => rate === "exempt");
  const before = day(issuedOn, -(corrects?.daysBefore ?? 0));
  const corrected = corrects ? `
    <PrzyczynaKorekty>Zwrot towaru</PrzyczynaKorekty>
    <DaneFaKorygowanej><DataWystFaKorygowanej>${before}</DataWystFaKorygowanej><NrFaKorygowanej>${escaped(corrects.number(before.slice(5, 7), before.slice(0, 4)))}</NrFaKorygowanej><NrKSeFN>1</NrKSeFN></DaneFaKorygowanej>` : "";
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Faktura xmlns="${FA3}">
  <Naglowek>
    <KodFormularza kodSystemowy="FA (3)" wersjaSchemy="1-0E">FA</KodFormularza>
    <WariantFormularza>3</WariantFormularza>
    <DataWytworzeniaFa>${issuedOn}T08:00:00Z</DataWytworzeniaFa>
    <SystemInfo>Symulacja KSeF, dane zmyślone</SystemInfo>
  </Naglowek>
  <Podmiot1>
    ${side(seller)}
  </Podmiot1>
  <Podmiot2>
    ${side(buyer)}
    <JST>2</JST>
    <GV>2</GV>
  </Podmiot2>
  <Fa>
    <KodWaluty>${euro ? "EUR" : "PLN"}</KodWaluty>
    <P_1>${issuedOn}</P_1>
    <P_2>${escaped(own)}</P_2>
    <P_6>${issuedOn}</P_6>
    ${sums.map(({ netField, vatField, net, vat }) => `<${netField}>${amount(net)}</${netField}>${vatField ? `<${vatField}>${amount(vat)}</${vatField}>` : ""}${vatField && euro ? `<${vatField}W>${amount(Math.round(vat * euro))}</${vatField}W>` : ""}`).join("\n    ")}
    <P_15>${amount(sums.reduce((sum, { net, vat }) => sum + net + vat, 0))}</P_15>
    <Adnotacje>
      <P_16>2</P_16><P_17>2</P_17><P_18>2</P_18><P_18A>2</P_18A>
      <Zwolnienie>${exempt ? "<P_19>1</P_19><P_19A>art. 43 ust. 1 pkt 29 ustawy o VAT</P_19A>" : "<P_19N>1</P_19N>"}</Zwolnienie>
      <NoweSrodkiTransportu><P_22N>1</P_22N></NoweSrodkiTransportu>
      <P_23>2</P_23>
      <PMarzy><P_PMarzyN>1</P_PMarzyN></PMarzy>
    </Adnotacje>
    <RodzajFaktury>${corrects ? "KOR" : "VAT"}</RodzajFaktury>${corrected}
    ${lines.map(({ name, quantity, unit, price, rate, net }, at) => `<FaWiersz>
      <NrWierszaFa>${at + 1}</NrWierszaFa>
      <P_7>${escaped(name)}</P_7>
      <P_8A>${escaped(unit)}</P_8A>
      <P_8B>${quantity}</P_8B>
      <P_9A>${amount(price)}</P_9A>
      <P_11>${amount(net)}</P_11>
      <P_12>${RATE[rate]}</P_12>${euro ? `\n      <KursWaluty>${euro}</KursWaluty>` : ""}
    </FaWiersz>`).join("\n    ")}
    <Platnosc><TerminPlatnosci><Termin>${day(issuedOn, daysToPay)}</Termin></TerminPlatnosci><FormaPlatnosci>6</FormaPlatnosci></Platnosc>
  </Fa>${note ? `
  <Stopka><Informacje><StopkaFaktury>${escaped(note)}</StopkaFaktury></Informacje></Stopka>` : ""}
</Faktura>
`;
  return { key: ksefNumber(seller, issuedOn, own), xml };
}

/** Stands for KSeF: prepared Invoices of the three Companies, the same for as long as the Office is the same. */
export const ksef: Source = {
  collect: async ({ openedOn }) =>
    PREPARED.map((one) => document(one, openedOn)).map(({ key, xml }) => ({ key, name: `${key}.xml`, type: "application/xml", content: new TextEncoder().encode(xml) })),
  read: async ({ key, content }) => ({ ...readFa3(content), key }),
};
