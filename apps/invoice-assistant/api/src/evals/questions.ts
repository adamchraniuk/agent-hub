export interface EvalQuestion {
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
  { text: "Na której fakturze były pudełka na ciasto?", search: [["pudełko", "pudełka", "pudełek"], ["ciasto", "ciasta", "ciast"]], right: /^OZ/ },
  { text: "Kto sprzedał nam regały?", search: [["regał", "regały", "regałów"]], right: /^FV.*1187/ },
  { text: "Ile trwa gwarancja na regaly?", search: [["gwarancja", "gwarancji", "rękojmia"], ["regał", "regały", "regałów"]], right: /^FV.*1187/ },
  { text: "W ile dni można reklamować uszkodzone pudełka?", search: [["reklamacja", "reklamacje", "reklamować"], ["pudełko", "pudełek"], ["uszkodzony", "uszkodzone"]], right: /^OZ/, company: BAKERY },
  { text: "Czy palety trzeba oddać?", search: [["paleta", "palety", "palet"], ["zwrot", "zwrotne", "zwrotna", "oddać"]], right: /^HP/ },
  { text: "Jak zrezygnować z abonamentu na program?", search: [["rezygnacja", "zrezygnować", "wypowiedzenie", "wypowiedzieć"], ["abonament", "abonamentu"]], right: /^CS/ },
  { text: "Jaki jest okres wypowiedzenia najmu?", search: [["wypowiedzenie", "wypowiedzieć", "wypowiedzenia"], ["najem", "najmu"]], right: /^BK/ },
  { text: "O której godzinie odbierają odpady?", search: [["odpady", "odpadów", "śmieci"], ["godzina", "godzinie", "godziną"]], right: /^BW/, company: BAKERY },
  { text: "Jak przechowywać mąkę?", search: [["mąka", "mąki", "mące"], ["przechowywać", "przechowywanie"]], right: /^MS/ },
  { text: "Kiedy przechodzą na klienta prawa do projektu?", search: [["prawo", "prawa", "praw"], ["projekt", "projektu"]], right: /^ST.*A$/, company: STUDIO },
  { text: "Do kiedy można odwołać tort?", search: [["odwołać", "odwołanie", "anulować"], ["tort", "tortu", "torty"]], right: /^KP\/2/ },
  { text: "Co jest napisane o reklamacji kolorów w druku?", search: [["reklamacja", "reklamacje", "reklamacji"], ["kolor", "kolory", "kolorów"], ["druk", "druku"]], right: /^ZD/ },
  { text: "Co Northdesk pisze o zwrotach?", search: [["zwrot", "zwroty", "zwrotów"]], right: /^ND.*01$/, company: NORTHDESK },
  { text: "Kto liczy odsetki za spóźnienie?", search: [["odsetki", "odsetek"], ["spóźnienie", "opóźnienie", "po terminie"]], right: /^BK/ },
  { text: "Na której fakturze są monitory i jaka jest na nie gwarancja?", search: [["monitor", "monitory", "monitorów"], ["gwarancja", "gwarancji"]], right: /3310/ },
  { text: "Gdzie kupiliśmy masło?", search: [["masło", "masła", "maśle"]], right: /702/ },
  { text: "Kto sprząta magazyn?", search: [["sprzątanie", "sprzątania", "sprzątać"], ["magazyn", "magazynu"]], right: /^CK/ },
  { text: "Czy jest coś o nagrywaniu szkolenia?", search: [["nagrywanie", "nagrywać", "nagranie"], ["szkolenie", "szkolenia"]], right: /^ST.*B$/ },
  { text: "Które dokumenty mówią o glutenie?", search: [["gluten", "glutenu"]], right: /^MS/ },
  { text: "Kupiliśmy benzynę 95?", search: [["benzyna", "benzyny", "benzynę"], ["95"]], right: /1174/ },
  { text: "Gdzie jest mowa o rampie?", search: [["rampa", "rampy", "rampę"]], right: /^ND.*02$/ },
  { text: "What do they say about returning unopened packages?", search: [["zwrot", "zwroty"], ["nieotwarte", "nieotwartych"], ["opakowanie", "opakowań"]], right: /^ND.*01$/ },
  { text: "Kto daje rabat za szybką zapłatę przy kursie BHP?", search: [["kurs", "kursu", "szkolenie"], ["bhp"]], right: /^BHP/ },
  { text: "Na jakiej fakturze jest krój pisma?", search: [["krój", "kroju", "font", "czcionka"], ["pismo", "pisma"]], right: /^FK/ },
];
