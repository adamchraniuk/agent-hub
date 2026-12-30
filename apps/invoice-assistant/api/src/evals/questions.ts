export interface EvalQuestion {
  id: string;
  /** What was bought and from whom, or what a document says besides. */
  about: "goods" | "terms";
  text: string;
  /** Words as a model gives them. */
  search: string[][];
  /** The number of the right Invoice. Any of them, when the same goods or terms come every month. */
  right: RegExp;
  company?: string;
}

const [NORTHDESK, BAKERY, STUDIO] = ["Northdesk", "Kwarcowa Piekarnia", "Studio Trzmiel"];

/** About the demo data and the simulated KSeF, on 20 November 2026. */
export const QUESTIONS: EvalQuestion[] = [
  { id: "cake-boxes", about: "goods", text: "Na której fakturze były pudełka na ciasto?", search: [["pudełko", "pudełka", "pudełek"], ["ciasto", "ciasta", "ciast"]], right: /^OZ/ },
  { id: "shelves", about: "goods", text: "Kto sprzedał nam regały?", search: [["regał", "regały", "regałów"]], right: /^FV.*1187/ },
  { id: "shelves-guarantee", about: "terms", text: "Ile trwa gwarancja na regaly?", search: [["gwarancja", "gwarancji", "rękojmia"], ["regał", "regały", "regałów"]], right: /^FV.*1187/ },
  { id: "boxes-complaint", about: "terms", text: "W ile dni można reklamować uszkodzone pudełka?", search: [["reklamacja", "reklamacje", "reklamować"], ["pudełko", "pudełek"], ["uszkodzony", "uszkodzone"]], right: /^OZ/, company: BAKERY },
  { id: "pallets-return", about: "terms", text: "Czy palety trzeba oddać?", search: [["paleta", "palety", "palet"], ["zwrot", "zwrotne", "zwrotna", "oddać"]], right: /^HP/ },
  { id: "subscription-end", about: "terms", text: "Jak zrezygnować z abonamentu na program?", search: [["rezygnacja", "zrezygnować", "wypowiedzenie", "wypowiedzieć"], ["abonament", "abonamentu"]], right: /^CS/ },
  { id: "rent-notice", about: "terms", text: "Jaki jest okres wypowiedzenia najmu?", search: [["wypowiedzenie", "wypowiedzieć", "wypowiedzenia"], ["najem", "najmu"]], right: /^BK/ },
  { id: "waste-hour", about: "terms", text: "O której godzinie odbierają odpady?", search: [["odpady", "odpadów", "śmieci"], ["godzina", "godzinie", "godziną"]], right: /^BW/, company: BAKERY },
  { id: "flour-storage", about: "terms", text: "Jak przechowywać mąkę?", search: [["mąka", "mąki", "mące"], ["przechowywać", "przechowywanie"]], right: /^MS/ },
  { id: "design-rights", about: "terms", text: "Kiedy przechodzą na klienta prawa do projektu?", search: [["prawo", "prawa", "praw"], ["projekt", "projektu"]], right: /^ST.*A$/, company: STUDIO },
  { id: "cake-cancel", about: "terms", text: "Do kiedy można odwołać tort?", search: [["odwołać", "odwołanie", "anulować"], ["tort", "tortu", "torty"]], right: /^KP\/2/ },
  { id: "print-colours", about: "terms", text: "Co jest napisane o reklamacji kolorów w druku?", search: [["reklamacja", "reklamacje", "reklamacji"], ["kolor", "kolory", "kolorów"], ["druk", "druku"]], right: /^ZD/ },
  { id: "northdesk-returns", about: "terms", text: "Co Northdesk pisze o zwrotach?", search: [["zwrot", "zwroty", "zwrotów"]], right: /^ND.*01$/, company: NORTHDESK },
  { id: "late-interest", about: "terms", text: "Kto liczy odsetki za spóźnienie?", search: [["odsetki", "odsetek"], ["spóźnienie", "opóźnienie", "po terminie"]], right: /^BK/ },
  { id: "monitors-guarantee", about: "terms", text: "Na której fakturze są monitory i jaka jest na nie gwarancja?", search: [["monitor", "monitory", "monitorów"], ["gwarancja", "gwarancji"]], right: /3310/ },
  { id: "butter", about: "goods", text: "Gdzie kupiliśmy masło?", search: [["masło", "masła", "maśle"]], right: /702/ },
  { id: "cleaning", about: "goods", text: "Kto sprząta magazyn?", search: [["sprzątanie", "sprzątania", "sprzątać"], ["magazyn", "magazynu"]], right: /^CK/ },
  { id: "training-recording", about: "terms", text: "Czy jest coś o nagrywaniu szkolenia?", search: [["nagrywanie", "nagrywać", "nagranie"], ["szkolenie", "szkolenia"]], right: /^ST.*B$/ },
  { id: "gluten", about: "terms", text: "Które dokumenty mówią o glutenie?", search: [["gluten", "glutenu"]], right: /^MS/ },
  { id: "petrol", about: "goods", text: "Kupiliśmy benzynę 95?", search: [["benzyna", "benzyny", "benzynę"], ["95"]], right: /1174/ },
  { id: "ramp", about: "terms", text: "Gdzie jest mowa o rampie?", search: [["rampa", "rampy", "rampę"]], right: /^ND.*02$/ },
  { id: "returns-in-english", about: "terms", text: "What do they say about returning unopened packages?", search: [["zwrot", "zwroty"], ["nieotwarte", "nieotwartych"], ["opakowanie", "opakowań"]], right: /^ND.*01$/ },
  { id: "training-discount", about: "terms", text: "Kto daje rabat za szybką zapłatę przy kursie BHP?", search: [["kurs", "kursu", "szkolenie"], ["bhp"]], right: /^BHP/ },
  { id: "typeface", about: "goods", text: "Na jakiej fakturze jest krój pisma?", search: [["krój", "kroju", "font", "czcionka"], ["pismo", "pisma"]], right: /^FK/ },
];
