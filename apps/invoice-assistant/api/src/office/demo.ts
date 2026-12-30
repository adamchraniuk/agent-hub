import type { Company, Direction, Invoice, InvoiceState, Party, Source, VatRate } from "../../../shared/types.ts";
import type { ReadLine } from "../imports/source.ts";
import { vatOf } from "../invoices/vat.ts";

/** How many months the Invoices go back, the current one included. */
const MONTHS = 5;
/** One for each month, from the current one back, and then again from the first. */
type EachMonth = [number, number, number, number];
type Item = [name: string, quantity: number | EachMonth, unit: string, unitPrice: number, vatRate: VatRate];

interface Deal {
  direction: Direction;
  source: Source;
  partner: Party;
  number: (month: string, year: string) => string;
  day: number;
  daysToPay: number;
  items: Item[];
  /** Only in the months so many months ago. */
  only?: number[];
  state?: InvoiceState;
  /** The one from so many months ago was not paid. The others were, in time. */
  unpaid?: number;
  /** VAT that the supplier wrote in the sums by mistake. */
  statedVat?: number;
  /** What the document says besides the values. */
  texts?: string[];
}

export type DemoCompany = Omit<Company, "id"> & { key: string; deals: Deal[] };
export type DemoInvoice = Omit<Invoice, "id" | "companyId" | "partner" | "original" | "pages" | "category" | "attention" | "findings" | "lines"> & { key: string; lines: ReadLine[] };

const party = (name: string, taxId: string, address: string): Party => ({ name, taxId, address });

const ENERGY = party("Energia Modrzew Sp. z o.o.", "0059083018", "ul. Prądowa 3, 00-001 Warszawa");
const PHONE = party("Telekom Świerszcz Sp. z o.o.", "0009139099", "ul. Sygnałowa 12, 00-002 Warszawa");
const FUEL = party("Paliwa Rudy Lis Sp. z o.o.", "0096030826", "ul. Dystrybutorowa 7, 00-003 Warszawa");
const CLOUD = party("Chmurnik Software Sp. z o.o.", "0046281940", "ul. Serwerowa 21, 00-004 Warszawa");
const OFFICES = party("Biurowiec Pod Klonem Sp. z o.o.", "0018190935", "ul. Klonowa 1, 00-005 Warszawa");

export const DEMO: DemoCompany[] = [
  {
    key: "northdesk",
    ...party("Northdesk", "0052601817", "ul. Magazynowa 14, 00-010 Warszawa"),
    deals: [
      {
        direction: "sales", source: "northdesk", day: 6, daysToPay: 14, number: (month, year) => `ND/${year}/${month}/01`,
        partner: party("Wilk Consulting", "0000000017", "ul. Złota 44, 00-120 Warszawa"),
        items: [["Papier ksero A4 80 g, biały", [200, 150, 200, 100], "ryza", 1890, "23"], ["Papier ksero A4 90 g, biały premium", [40, 60, 0, 50], "ryza", 2450, "23"]],
        texts: ["Zwroty nieotwartych opakowań przyjmujemy w ciągu 14 dni od dostawy."],
      },
      {
        direction: "sales", source: "northdesk", day: 13, daysToPay: 14, number: (month, year) => `ND/${year}/${month}/02`,
        partner: party("Amber Quay Logistics S.A.", "0017275368", "ul. Elbląska 66, 80-718 Gdańsk"),
        items: [["Papier ksero z recyklingu A4 80 g", [600, 450, 500, 550], "ryza", 2040, "23"], ["Segregator A4 75 mm, niebieski", [300, 0, 250, 100], "szt.", 1290, "23"]],
        texts: ["Dostawa na rampę magazynu, awizacja dzień wcześniej.", "Reklamacje ilościowe tylko w dniu dostawy, z podpisem kierowcy."],
      },
      {
        direction: "sales", source: "northdesk", day: 21, daysToPay: 21, number: (month, year) => `ND/${year}/${month}/03`,
        partner: party("Harbourlight Dental Clinic", "0024239215", "al. Wojska Polskiego 30, 70-475 Szczecin"),
        items: [["Papier ksero A4 80 g, biały", [120, 100, 140, 120], "ryza", 1890, "23"], ["Długopis żelowy, czarny", [400, 240, 0, 360], "szt.", 420, "23"]],
      },
      {
        direction: "cost", source: "ksef", day: 3, daysToPay: 7, number: (month, year) => `BK/${month}/${year}/118`, partner: OFFICES, unpaid: 1,
        items: [["Najem magazynu i biura", 1, "mies.", 820000, "23"]],
        texts: ["Po terminie płatności naliczamy odsetki ustawowe.", "Umowę najmu można wypowiedzieć z zachowaniem 3 miesięcy okresu wypowiedzenia."],
      },
      {
        direction: "cost", source: "ksef", day: 8, daysToPay: 14, number: (month, year) => `E/${year}${month}/40217`, partner: ENERGY,
        items: [["Energia elektryczna", [1840, 1765, 1590, 1420], "kWh", 92, "23"], ["Opłata handlowa", 1, "mies.", 3900, "23"]],
        texts: ["Reklamacje rozliczenia prosimy zgłaszać na piśmie w ciągu 30 dni od otrzymania faktury."],
      },
      {
        direction: "cost", source: "ksef", day: 11, daysToPay: 30, number: (month, year) => `HP/${year}/${month}/77`,
        partner: party("Papiernia Siwy Dąb Sp. z o.o.", "0054323191", "ul. Celulozowa 9, 00-006 Warszawa"),
        items: [["Papier A4 80 g, paleta", [2, 2, 3, 1], "paleta", 296000, "23"], ["Transport", 1, "usł.", 18000, "23"]],
        texts: ["Palety są zwrotne, odbieramy je przy następnej dostawie."],
      },
      {
        direction: "cost", source: "file", day: 17, daysToPay: 7, number: (month, year) => `RL-${month}-${year}-0932`, partner: FUEL,
        items: [["Olej napędowy", [212.4, 187.25, 201.6, 176.8], "l", 512, "23"]],
      },
      {
        direction: "cost", source: "ksef", day: 25, daysToPay: 14, number: (month, year) => `CS/${year}/${month}/2051`, partner: CLOUD,
        items: [["Program magazynowy, abonament", [6, 6, 5, 5], "stan.", 8900, "23"]],
        texts: ["Abonament odnawia się sam. Można z niego zrezygnować na 30 dni przed końcem okresu."],
      },
      // The supplier sent it to KSeF, and the Company sent the same one as a file.
      ...(["ksef", "file"] as const).map((source): Deal => ({
        direction: "cost", source, day: 18, daysToPay: 14, number: (month, year) => `FV/${year}/${month}/1187`, only: [1],
        partner: party("Regały Łasica Sp. z o.o.", "0082405587", "ul. Półkowa 10, 00-023 Warszawa"),
        items: [["Regał magazynowy", 4, "szt.", 64000, "23"]],
        texts: ["Gwarancja na regały wynosi 24 miesiące od daty sprzedaży.", "Montaż nie jest wliczony w cenę."],
      })),
    ],
  },
  {
    key: "bakery",
    ...party("Kwarcowa Piekarnia", "0048757499", "ul. Drożdżowa 5, 00-011 Warszawa"),
    deals: [
      {
        direction: "sales", source: "ksef", day: 10, daysToPay: 7, number: (month, year) => `KP/1/${month}/${year}`,
        partner: party("Hotel Srebrna Czapla", "0011862521", "ul. Jeziorna 2, 00-020 Warszawa"),
        items: [["Chleb żytni", [1240, 1180, 1280, 1120], "szt.", 620, "5"], ["Bułka maślana", [3600, 3360, 3640, 3040], "szt.", 145, "5"]],
        texts: ["Pieczywo nie podlega zwrotowi."],
      },
      {
        direction: "sales", source: "ksef", day: 24, daysToPay: 14, number: (month, year) => `KP/2/${month}/${year}`,
        partner: party("Kawiarnia Pod Żaglem", "0076018957", "ul. Portowa 18, 00-021 Warszawa"),
        items: [["Drożdżówka z serem", [1040, 960, 1020, 920], "szt.", 380, "5"], ["Tort na zamówienie", [8, 0, 4, 12], "szt.", 16500, "8"]],
        texts: ["Zamówienie na tort można odwołać najpóźniej 2 dni przed odbiorem."],
      },
      {
        direction: "cost", source: "file", day: 4, daysToPay: 14, number: (month, year) => `MS ${month}/${year}/215`,
        partner: party("Młyn Bystra Sarna", "0055979717", "ul. Młyńska 33, 00-007 Warszawa"),
        items: [["Mąka żytnia typ 720", [450, 425, 475, 400], "kg", 265, "5"], ["Mąka pszenna typ 550", [600, 575, 600, 550], "kg", 240, "5"]],
        texts: ["Mąkę przechowywać w suchym miejscu, w temperaturze do 18 stopni. Zawiera gluten."],
      },
      {
        direction: "cost", source: "ksef", day: 9, daysToPay: 14, number: (month, year) => `E/${year}${month}/40388`, partner: ENERGY,
        items: [["Energia elektryczna", [3120, 2980, 2875, 2790], "kWh", 92, "23"], ["Opłata handlowa", 1, "mies.", 3900, "23"]],
        texts: ["Reklamacje rozliczenia prosimy zgłaszać na piśmie w ciągu 30 dni od otrzymania faktury."],
      },
      {
        direction: "cost", source: "ksef", day: 14, daysToPay: 14, number: (month, year) => `BW/${year}/${month}/64`,
        partner: party("Wywóz Borsuk Sp. z o.o.", "0014710496", "ul. Kontenerowa 8, 00-008 Warszawa"),
        items: [["Odbiór odpadów", [4, 4, 5, 4], "kurs", 14500, "8"]],
        texts: ["Odbiór odpadów w poniedziałki przed godziną 7:00. Kontener musi stać przy bramie."],
      },
      {
        direction: "cost", source: "file", day: 19, daysToPay: 7, number: (month, year) => `RL-${month}-${year}-1174`, partner: FUEL,
        items: [["Benzyna 95", [96.5, 104.2, 88.75, 91], "l", 498, "23"]],
      },
      {
        direction: "cost", source: "file", day: 22, daysToPay: 14, number: (month, year) => `SP/${month}/${year}/9`, only: [1], state: "rejected",
        partner: party("Serwis Pieców Żuraw", "0074650757", "ul. Szamotowa 16, 00-009 Warszawa"),
        items: [["Przegląd pieca", 1, "usł.", 68000, "23"], ["Uszczelka drzwi", 2, "szt.", 9400, "23"]],
      },
      {
        // VAT is 211,60 zł, and the supplier swapped two digits.
        direction: "cost", source: "file", day: 16, daysToPay: 14, number: (month, year) => `OZ/${month}/${year}/56`, only: [1], statedVat: 12160,
        partner: party("Opakowania Szary Zając Sp. z o.o.", "0098296149", "ul. Pudełkowa 6, 00-024 Warszawa"),
        items: [["Pudełko na ciasto", 800, "szt.", 115, "23"]],
        texts: ["Pudełka mają dopuszczenie do kontaktu z żywnością.", "Reklamacje uszkodzonych pudełek przyjmujemy w ciągu 7 dni od dostawy, ze zdjęciem opakowania zbiorczego."],
      },
      {
        // Came every month, and last month it did not.
        direction: "cost", source: "ksef", day: 7, daysToPay: 14, number: (month, year) => `TS/${year}/${month}/5588`, partner: PHONE, only: [2, 3, 4],
        items: [["Internet i telefon", 1, "mies.", 12900, "23"]],
      },
    ],
  },
  {
    key: "studio",
    ...party("Studio Trzmiel", "0023667127", "ul. Kreślarska 27, 00-012 Warszawa"),
    deals: [
      {
        direction: "sales", source: "ksef", day: 12, daysToPay: 14, number: (month, year) => `ST/${year}/${month}/A`,
        partner: party("Copperline Law Partners", "0070928210", "ul. Mokotowska 15, 00-640 Warszawa"),
        items: [["Projekt graficzny", [18, 22, 16, 20], "godz.", 16000, "23"]],
        texts: ["Prawa autorskie do projektu przechodzą na nabywcę po zapłacie całej kwoty."],
      },
      {
        direction: "sales", source: "file", day: 26, daysToPay: 14, number: (month, year) => `ST/${year}/${month}/B`,
        partner: party("Szkoła Rysunku Kredka", "0076842685", "ul. Pastelowa 4, 00-022 Warszawa"),
        items: [["Szkolenie zawodowe z typografii", [1, 2, 1, 1], "dzień", 145000, "exempt"], ["Materiały szkoleniowe", [12, 20, 10, 11], "kpl.", 3500, "23"]],
        texts: ["Uczestnicy szkolenia dostają zaświadczenie. Nagrywanie zajęć tylko za zgodą prowadzącego."],
      },
      {
        direction: "cost", source: "ksef", day: 2, daysToPay: 7, number: (month, year) => `BK/${month}/${year}/131`, partner: OFFICES,
        items: [["Najem pracowni", 1, "mies.", 265000, "23"]],
      },
      {
        direction: "cost", source: "ksef", day: 7, daysToPay: 14, number: (month, year) => `TS/${year}/${month}/5521`, partner: PHONE,
        items: [["Internet i telefon", 1, "mies.", 12900, "23"], ["Dodatkowy numer", [2, 2, 2, 1], "szt.", 1900, "23"]],
      },
      {
        direction: "cost", source: "ksef", day: 25, daysToPay: 14, number: (month, year) => `CS/${year}/${month}/2064`, partner: CLOUD,
        items: [["Program graficzny, abonament", [3, 3, 3, 2], "stan.", 24900, "23"]],
      },
      {
        // The right tax number is 0081425777. Somebody swapped two digits.
        direction: "cost", source: "file", day: 19, daysToPay: 14, number: (month, year) => `ZD/118/${month}/${year}`, only: [1],
        partner: party("Drukarnia Zielony Dzięcioł", "0081452777", "ul. Farbowa 13, 00-025 Warszawa"),
        items: [["Druk katalogu", 200, "szt.", 1850, "23"]],
        texts: ["Reklamacje kolorów uznajemy tylko na podstawie podpisanej próby druku."],
      },
    ],
  },
];

function lineOf([name, amount, unit, unitPrice, vatRate]: Item, ago: number): ReadLine {
  const quantity = typeof amount === "number" ? amount : amount[ago % amount.length]!;
  const net = Math.round(quantity * unitPrice);
  const vat = vatOf(net, vatRate);
  return { name, quantity, unit, unitPrice, discount: 0, vatRate, net, vat, gross: net + vat };
}

const isoDay = (at: Date) => at.toISOString().slice(0, 10);

/** Older months are closed, the current one waits, and the last one is half done. */
const usualState = (ago: number, day: number): InvoiceState => (ago > 1 || (ago === 1 && day <= 15) ? "approved" : "to_check");

/** The Invoices of a Company as they would be on this day, YYYY-MM-DD: none from the future. */
export function demoInvoices(company: DemoCompany, today: string): DemoInvoice[] {
  const [year, month, dayNow] = today.split("-").map(Number) as [number, number, number];
  const { name, taxId, address } = company;
  const own = { name, taxId, address };
  return Array.from({ length: MONTHS }, (_, ago) => ago).flatMap((ago) =>
    company.deals.flatMap(({ direction, source, partner, number, day, daysToPay, items, only, state, unpaid, statedVat, texts = [] }, at) => {
      if (only && !only.includes(ago)) return [];
      const issued = new Date(Date.UTC(year, month - 1 - ago, ago === 0 ? Math.min(day, dayNow) : day));
      const issuedOn = isoDay(issued);
      const due = new Date(issued);
      due.setUTCDate(due.getUTCDate() + daysToPay);
      const lines = items.map((item) => lineOf(item, ago)).filter(({ quantity }) => quantity > 0);
      const sum = (part: "net" | "vat") => lines.reduce((all, line) => all + line[part], 0);
      const dueOn = isoDay(due);
      const [net, vat] = [sum("net"), statedVat ?? sum("vat")];
      return {
        key: `${company.key}/${at}/${ago}`,
        direction, source, issuedOn, soldOn: issuedOn, dueOn, lines, texts,
        number: number(issuedOn.slice(5, 7), issuedOn.slice(0, 4)),
        state: state ?? usualState(ago, day),
        ...(direction === "sales" ? { seller: own, buyer: partner } : { seller: partner, buyer: own }),
        paidOn: direction === "cost" && dueOn < today && unpaid !== ago ? dueOn : null,
        currency: "PLN", outOfScope: [], byModel: false, corrected: false, unsure: [],
        net, vat, gross: net + vat,
      };
    }),
  );
}

/** Of an Invoice from the demo data that was saved before the data had texts. */
export function demoTexts({ number, direction, source, seller, buyer }: Pick<Invoice, "number" | "direction" | "source" | "seller" | "buyer">): string[] {
  const [own, partner] = direction === "sales" ? [seller, buyer] : [buyer, seller];
  // The number without the month and the year, which are different in each Invoice of a deal.
  const deal = DEMO.find(({ taxId }) => taxId === own.taxId)?.deals.find((one) => one.direction === direction && one.source === source && one.partner.taxId === partner.taxId && numbersOf(one).test(number));
  return deal?.texts ?? [];
}
const numbersOf = ({ number }: Deal) => new RegExp(`^${number("MM", "YYYY").replace("MM", "\\d{2}").replace("YYYY", "\\d{4}")}$`);
