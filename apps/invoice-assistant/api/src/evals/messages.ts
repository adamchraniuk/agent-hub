import type { Question, Wanted } from "../agent/question.ts";

/** One value, or a list of values that are all right. */
type OneOf<Value> = Value | null | (Value | null)[];
/** What a message means. A field that is left out has to be empty. */
export type Reading = { wants: Wanted } & { [Name in Exclude<keyof Question, "wants" | "search">]?: OneOf<NonNullable<Question[Name]>> };

export const GROUPS = ["intents", "names", "months", "follow-ups", "pairs", "strangers", "contents", "nothing-there"] as const;

export interface Message {
  id: string;
  text: string;
  /** The question before this one, as the program kept it. */
  previous?: Partial<Question> & { wants: Wanted };
  /** More of them when a careful reader could take the message in more ways. */
  means: Reading | Reading[];
  /** The number of the right Invoice. Any of them, when the same goods or terms come every month. */
  right?: RegExp;
  /** For what no document has: folded, it has to be among the words to look for, or a passage about something else would hide that it is not there. */
  asks?: RegExp;
  heldOut?: true;
}

const [NORTHDESK, BAKERY, STUDIO] = ["Northdesk", "Kwarcowa Piekarnia", "Studio Trzmiel"];
const [ENERGY, PHONE, CLOUD, OFFICES] = ["Energia Modrzew Sp. z o.o.", "Telekom Świerszcz Sp. z o.o.", "Chmurnik Software Sp. z o.o.", "Biurowiec Pod Klonem Sp. z o.o."];
const [MILL, SHELVES, PRINTER, BOXES, OVENS] = ["Młyn Bystra Sarna", "Regały Łasica Sp. z o.o.", "Drukarnia Zielony Dzięcioł", "Opakowania Szary Zając Sp. z o.o.", "Serwis Pieców Żuraw"];
const [HOTEL, CAFE] = ["Hotel Srebrna Czapla", "Kawiarnia Pod Żaglem"];
/** The message does not say which one, but only one of them fits. */
const cost: OneOf<"cost"> = [null, "cost"];
const sales: OneOf<"sales"> = [null, "sales"];
const contents = (more: Omit<Reading, "wants"> = {}): Reading => ({ wants: "contents", direction: [null, "cost", "sales"], ...more });

/** On 20 November 2026. Written by hand; every third one of a group is held out. */
export const MESSAGES: Record<(typeof GROUPS)[number], Message[]> = {
  intents: [
    { id: "findings-wrong", text: "co jest nie tak z fakturami studia za pazdziernik", means: { wants: "findings", company: STUDIO, month: "2026-10" } },
    { id: "findings-complete", text: "trzmiel ma komplet za wrzesien?", means: { wants: "findings", company: STUDIO, month: "2026-09" } },
    { id: "findings-doubles", text: "jakies duble w northdesku?", means: { wants: "findings", company: NORTHDESK }, heldOut: true },
    { id: "sums-input-vat", text: "ile vatu naliczonego ma northdesk za pazdziernik", means: { wants: "sums", company: NORTHDESK, month: "2026-10", direction: "cost" } },
    { id: "sums-largest-buyer", text: "najwiekszy odbiorca studia?", means: { wants: "sums", company: STUDIO, by: "partner", direction: "sales" } },
    { id: "sums-power", text: "ile poszlo na prad w piekarni we wrzesniu", means: { wants: "sums", company: BAKERY, month: "2026-09", direction: cost, category: "energy" }, heldOut: true },
    { id: "invoices-mill", text: "pokaz co przyszlo z mlyna w pazdzierniku", means: { wants: "invoices", month: "2026-10", partner: MILL, direction: cost } },
    { id: "invoices-waiting", text: "co mamy jeszcze do zatwierdzenia w studiu", means: { wants: "invoices", company: STUDIO, state: "to_check" } },
    // With a number the program looks in every month, so a month taken from the number changes nothing.
    { id: "invoices-number", text: "daj fakture E/202610/40388", means: { wants: "invoices", number: "E/202610/40388", month: [null, "2026-10"], partner: [null, ENERGY], direction: cost }, heldOut: true },
    { id: "report-print", text: "potrzebuje zestawienie dla trzmiela za wrzesien, takie do wydruku", means: { wants: "report", company: STUDIO, month: "2026-09" } },
    { id: "report-summary", text: "podsumowanie pazdziernika dla northdesku pls", means: { wants: "report", company: NORTHDESK, month: "2026-10" } },
    { id: "report-generate", text: "wygeneruj raport za sierpien, piekarnia", means: { wants: "report", company: BAKERY, month: "2026-08" }, heldOut: true },
    { id: "message-tax-number", text: "napisz maila do studia ze drukarnia ma zly nip na fakturze", means: { wants: "message", company: STUDIO, finding: "tax_id", partner: [null, PRINTER] } },
    { id: "message-phone", text: "popros piekarnie zeby doslali fakture za telefon", means: { wants: "message", company: BAKERY, finding: "missing", partner: [null, PHONE] } },
    { id: "message-unpaid", text: "zredaguj pismo do northdesku w sprawie niezaplaconych", means: { wants: "message", company: NORTHDESK, finding: "unpaid" }, heldOut: true },
    { id: "send-studio", text: "ok, to pusc tego maila do studia", means: { wants: "send", company: STUDIO } },
    { id: "send-go", text: "dobra, moze isc", previous: { wants: "message", company: BAKERY, month: "2026-10" }, means: { wants: "send", company: BAKERY, month: "2026-10" } },
    { id: "send-letter", text: "przeslij im juz ten list, northdesk czeka", means: { wants: "send", company: NORTHDESK }, heldOut: true },
    { id: "decision-cloud", text: "zaakceptuj wszystko od chmurnika", means: { wants: "decision", partner: CLOUD, direction: cost } },
    { id: "decision-paid", text: "oznacz HP/2026/10/77 jako oplacona", means: { wants: "decision", number: "HP/2026/10/77", month: [null, "2026-10"], direction: cost } },
    { id: "decision-double", text: "wywal te zdublowana fakture za regaly z northdesku", means: { wants: "decision", company: NORTHDESK, partner: [null, SHELVES], direction: cost }, heldOut: true },
    { id: "tax-cake-rate", text: "jaka stawke vat dac na tort na zamowienie?", means: { wants: "tax" } },
    { id: "tax-abroad", text: "jak rozliczyc kupno licencji od firmy z niemiec", means: { wants: "tax" } },
    { id: "tax-monitors", text: "da sie te monitory wrzucic w koszty jednorazowo?", means: { wants: "tax" }, heldOut: true },
    { id: "other-bye", text: "dzieki wielkie, na dzis koniec", means: { wants: "other" } },
    { id: "other-match", text: "kto wygral wczoraj mecz?", means: { wants: "other" } },
    { id: "other-abilities", text: "co ty wlasciwie umiesz?", means: { wants: "other" }, heldOut: true },
  ],
  names: [
    { id: "northdesk-inflected", text: "ile northdeskowi wyszlo kosztow w sierpniu", means: { wants: "sums", company: NORTHDESK, month: "2026-08", direction: "cost" } },
    { id: "bakery-short", text: "kwarcowej brakuje czegos za wrzesien?", means: { wants: "findings", company: BAKERY, month: "2026-09" } },
    { id: "studio-short", text: "u trzmiela wszystko gra w sierpniu?", means: { wants: "findings", company: STUDIO, month: "2026-08" }, heldOut: true },
    { id: "bakery-typo", text: "sprzedarz piekarnii za lipiec", means: { wants: "sums", company: BAKERY, month: "2026-07", direction: "sales" } },
    { id: "northdesk-typo", text: "nortdesk - co zalega z platnosciami?", means: { wants: "findings", company: NORTHDESK } },
    { id: "studio-typo", text: "pokarz faktury studja trzmil z wrzesnia", means: { wants: "invoices", company: STUDIO, month: "2026-09" }, heldOut: true },
    { id: "bakery-english", text: "how much did the bakery sell in August?", means: { wants: "sums", company: BAKERY, month: "2026-08", direction: "sales" } },
    { id: "studio-english", text: "any problems with the studio's invoices?", means: { wants: "findings", company: STUDIO } },
    { id: "northdesk-english", text: "list Northdesk's purchase invoices for September", means: { wants: "invoices", company: NORTHDESK, month: "2026-09", direction: "cost" }, heldOut: true },
    { id: "supplier-inflected", text: "ile placimy energii modrzew", means: { wants: "sums", partner: ENERGY, direction: cost, category: [null, "energy"] } },
    { id: "supplier-short", text: "faktury od zajaca od opakowan", means: { wants: "invoices", partner: BOXES, direction: cost, category: [null, "materials"] } },
    { id: "buyer-inflected", text: "ile kawiarnia pod zaglem kupila od piekarni w pazdzierniku", means: { wants: "sums", company: BAKERY, month: "2026-10", partner: CAFE, direction: sales }, heldOut: true },
  ],
  months: [
    { id: "previous-month", text: "koszty studia z poprzedniego miesiaca", means: { wants: "sums", company: STUDIO, month: "2026-10", direction: "cost" } },
    { id: "this-month", text: "co do wyjasnienia w northdesku w tym miesiacu", means: { wants: "findings", company: NORTHDESK, month: "2026-11" } },
    { id: "last-month", text: "raport northdesku za ubiegly miesiac", means: { wants: "report", company: NORTHDESK, month: "2026-10" }, heldOut: true },
    { id: "december-is-last-year", text: "ile piekarnia sprzedala w grudniu", means: { wants: "sums", company: BAKERY, month: "2025-12", direction: "sales" } },
    { id: "digits-dot", text: "faktury studia z 09.2026", means: { wants: "invoices", company: STUDIO, month: "2026-09" } },
    { id: "digits-slash", text: "northdesk, koszty za 08/2026", means: { wants: "sums", company: NORTHDESK, month: "2026-08", direction: "cost" }, heldOut: true },
    { id: "from-to", text: "jak wygladala sprzedaz piekarni od lipca do pazdziernika", means: { wants: "sums", company: BAKERY, by: "month", direction: "sales" } },
    { id: "two-compared", text: "porownaj koszty northdesku we wrzesniu i pazdzierniku", means: { wants: "sums", company: NORTHDESK, by: "month", direction: "cost" } },
    { id: "each-month", text: "sprzedaz studia miesiac po miesiacu", means: { wants: "sums", company: STUDIO, by: "month", direction: "sales" }, heldOut: true },
    { id: "two-ago", text: "wydatki piekarni dwa miesiace temu", means: { wants: "sums", company: BAKERY, month: "2026-09", direction: "cost" } },
    { id: "short-year", text: "northdesk sprzedaz lipiec 26", means: { wants: "sums", company: NORTHDESK, month: "2026-07", direction: "sales" } },
    { id: "two-ago-english", text: "what did the studio spend the month before last?", means: { wants: "sums", company: STUDIO, month: "2026-09", direction: "cost" }, heldOut: true },
  ],
  "follow-ups": [
    { id: "month-earlier", text: "a miesiac wczesniej?", previous: { wants: "sums", company: BAKERY, month: "2026-10", direction: "cost" }, means: { wants: "sums", company: BAKERY, month: "2026-09", direction: "cost" } },
    { id: "same-for-studio", text: "to samo dla studia", previous: { wants: "findings", company: NORTHDESK, month: "2026-10" }, means: { wants: "findings", company: STUDIO, month: "2026-10" } },
    { id: "and-northdesk", text: "a northdesk?", previous: { wants: "sums", company: STUDIO, month: "2026-09", direction: "sales" }, means: { wants: "sums", company: NORTHDESK, month: "2026-09", direction: "sales" }, heldOut: true },
    { id: "split", text: "rozbij to na dostawcow", previous: { wants: "sums", company: NORTHDESK, month: "2026-10", direction: "cost" }, means: { wants: "sums", company: NORTHDESK, month: "2026-10", direction: "cost", by: "partner" } },
    { id: "show-power", text: "wyswietl te faktury", previous: { wants: "sums", company: BAKERY, month: "2026-10", direction: "cost", category: "energy" }, means: { wants: "invoices", company: BAKERY, month: "2026-10", direction: cost, category: "energy" } },
    { id: "which-ones", text: "ktore to faktury?", previous: { wants: "sums", company: NORTHDESK, month: "2026-08", direction: "cost" }, means: { wants: "invoices", company: NORTHDESK, month: "2026-08", direction: "cost" }, heldOut: true },
    { id: "write-about-it", text: "napisz im o tym", previous: { wants: "findings", company: BAKERY, month: "2026-10" }, means: { wants: "message", company: BAKERY, month: "2026-10" } },
    { id: "shorter", text: "za dlugie, krocej prosze", previous: { wants: "message", company: BAKERY, month: "2026-10" }, means: { wants: "message", company: BAKERY, month: "2026-10" } },
    { id: "add-deadline", text: "dopisz zeby odpowiedzieli do piatku", previous: { wants: "message", company: STUDIO, month: "2026-10" }, means: { wants: "message", company: STUDIO, month: "2026-10" }, heldOut: true },
    { id: "and-rejected", text: "a odrzucone?", previous: { wants: "invoices", company: NORTHDESK, month: "2026-10", state: "to_check" }, means: { wants: "invoices", company: NORTHDESK, month: "2026-10", state: "rejected" } },
    // The year has more months, so the sum of all of them and the one by month both answer it.
    { id: "new-question", text: "ile northdesk ma sprzedazy w tym roku", previous: { wants: "findings", company: BAKERY, month: "2026-10" }, means: { wants: "sums", company: NORTHDESK, direction: "sales", by: [null, "month"] } },
    { id: "new-matter", text: "czego nie ma w studiu za sierpien", previous: { wants: "sums", company: NORTHDESK, month: "2026-10", direction: "cost", by: "partner" }, means: { wants: "findings", company: STUDIO, month: "2026-08" }, heldOut: true },
  ],
  pairs: [
    { id: "vat-amount", text: "ile vat do odliczenia ma piekarnia za pazdziernik", means: { wants: "sums", company: BAKERY, month: "2026-10", direction: cost } },
    { id: "vat-advice", text: "czy northdesk moze odliczyc vat z faktury za regaly", means: { wants: "tax", company: NORTHDESK } },
    { id: "vat-fuel-amount", text: "vat z paliwa za pazdziernik w piekarni, ile tego", means: { wants: "sums", company: BAKERY, month: "2026-10", direction: cost, category: "fuel" }, heldOut: true },
    { id: "turnover", text: "jakie obroty mialo studio w pazdzierniku", means: { wants: "sums", company: STUDIO, month: "2026-10", direction: sales } },
    { id: "one-document", text: "zloz mi pazdziernik studia w jeden dokument", means: { wants: "report", company: STUDIO, month: "2026-10" } },
    { id: "keep-an-eye", text: "co mam miec na oku w pazdzierniku u northdesku", means: { wants: "findings", company: NORTHDESK, month: "2026-10" }, heldOut: true },
    { id: "write-and-send", text: "przygotuj mail do piekarni i wyslij od razu", means: { wants: "message", company: BAKERY } },
    { id: "only-send", text: "mozesz juz wyslac, nic nie zmieniaj", previous: { wants: "message", company: NORTHDESK, month: "2026-10" }, means: { wants: "send", company: NORTHDESK, month: "2026-10" } },
    { id: "write-and-push", text: "napisz do studia ze prosimy o poprawna fakture z drukarni i pchnij to dzis", means: { wants: "message", company: STUDIO, finding: [null, "tax_id"], partner: [null, PRINTER] }, heldOut: true },
    // The Finding and the Invoice with the Finding both answer it.
    { id: "tax-number-question", text: "czy drukarnia ma dobry nip na fakturze", means: [{ wants: "findings", partner: PRINTER }, { wants: "invoices", partner: PRINTER, direction: cost }] },
    { id: "do-reject", text: "odrzuc fakture z serwisu piecow", means: { wants: "decision", partner: OVENS, direction: cost } },
    { id: "were-rejected", text: "ktore faktury odrzucilismy w pazdzierniku", means: { wants: "invoices", month: "2026-10", state: "rejected" }, heldOut: true },
  ],
  strangers: [
    { id: "wholesaler", text: "co slychac w fakturach hurtowni bocian", means: [{ wants: "findings", company: "unknown" }, { wants: "invoices", company: "unknown" }] },
    { id: "law-office-report", text: "raport za pazdziernik dla kancelarii sowa", means: { wants: "report", company: "unknown", month: "2026-10" } },
    { id: "pharmacy", text: "ile wydala apteka pod lipa we wrzesniu", means: { wants: "sums", company: "unknown", month: "2026-09" }, heldOut: true },
    { id: "builder-message", text: "napisz do firmy budrem o brakujace faktury", means: { wants: "message", company: "unknown" } },
    { id: "buyer-is-no-stranger", text: "ile sprzedalismy hotelowi czapla", means: { wants: "sums", partner: HOTEL, direction: sales } },
    { id: "stranger-english", text: "list the invoices of Blue Heron Ltd from October", means: { wants: "invoices", company: "unknown", month: "2026-10" }, heldOut: true },
  ],
  contents: [
    { id: "shelves-assembly", text: "montaz regalow byl w cenie?", means: contents({ partner: [null, SHELVES] }), right: /^FV.*1187$/ },
    { id: "paper-returns", text: "do kiedy northdesk przyjmuje zwroty papieru", means: contents({ company: NORTHDESK }), right: /^ND.*01$/ },
    { id: "power-complaint", text: "ile mamy czasu na reklamacje rachunku za prad?", means: contents({ partner: [null, ENERGY] }), right: /^E\// , heldOut: true },
    { id: "warehouse-program", text: "za ile dni przed trzeba wypowiedziec program magazynowy", means: contents({ partner: [null, CLOUD] }), right: /^CS.*2051$/ },
    { id: "driver-signature", text: "co z kierowca przy reklamacji brakow w dostawie", means: contents(), right: /^ND.*02$/ },
    { id: "container-place", text: "gdzie ma stac kontener na smieci", means: contents(), right: /^BW/, heldOut: true },
    { id: "flour-temperature", text: "w jakiej temperaturze trzymac make", means: contents({ partner: [null, MILL] }), right: /^MS/ },
    { id: "boxes-food", text: "te pudelka nadaja sie do zywnosci?", means: contents({ partner: [null, BOXES] }), right: /^OZ/ },
    { id: "boxes-photo", text: "trzeba robic zdjecie jak pudelka przyjda zniszczone?", means: contents({ partner: [null, BOXES] }), right: /^OZ/, heldOut: true },
    { id: "bread-return", text: "hotel moze oddac pieczywo?", means: contents({ partner: [null, HOTEL] }), right: /^KP\/1/ },
    { id: "training-certificate", text: "uczestnicy szkolenia z typografii dostaja jakis papier na koniec?", means: contents(), right: /^ST.*B$/ },
    { id: "copyright-moment", text: "od kiedy klient studia ma prawa autorskie", means: contents({ company: STUDIO }), right: /^ST.*A$/, heldOut: true },
    { id: "colour-proof", text: "co trzeba podpisac zeby reklamowac kolory z drukarni", means: contents({ partner: [null, PRINTER] }), right: /^ZD/ },
    { id: "cleaning-remarks", text: "ile dni na uwagi do sprzatania", means: contents(), right: /^CK/ },
    { id: "curd-transport", text: "jak wieziony jest twarog, w chlodni?", means: contents(), right: /^SM/, heldOut: true },
    { id: "monitor-guarantee", text: "ile miesiecy gwarancji mamy na monitory", means: contents(), right: /3310$/ },
    { id: "catalogue-print", text: "kto nam drukowal katalog", means: contents({ partner: [null, PRINTER] }), right: /^ZD/ },
    { id: "diesel", text: "skad mamy olej napedowy", means: contents(), right: /^RL.*0932$/, heldOut: true },
    { id: "blue-binders", text: "komu poszly niebieskie segregatory", means: contents(), right: /^ND.*02$/ },
    { id: "gel-pens", text: "kto kupil dlugopisy zelowe", means: contents(), right: /^ND.*03$/ },
    { id: "cheese-buns", text: "komu pieklismy drozdzowki z serem", means: contents({ company: [null, BAKERY] }), right: /^KP\/2/, heldOut: true },
    { id: "colour-calibration", text: "za kalibracje kolorow kto wystawil", means: contents(), right: /3310$/ },
    { id: "textbooks", text: "podreczniki od kogo byly?", means: contents(), right: /^BHP/ },
    { id: "cardboard-back", text: "gdzie jest ten zwrot kartonow klapowych", means: contents(), right: /^KOR/, heldOut: true },
    { id: "museum-catalogue", text: "komu projektowalismy katalog wystawy", means: contents({ company: [null, STUDIO] }), right: /^ST.*D$/ },
    { id: "rent-end-english", text: "how can the lease of the warehouse be ended?", means: contents({ partner: [null, OFFICES], company: [null, NORTHDESK] }), right: /^BK.*118$/ },
    { id: "rent-late-english", text: "is there a fee when we pay the rent late?", means: contents({ partner: [null, OFFICES] }), right: /^BK.*118$/, heldOut: true },
    { id: "pallet-pickup", text: "kiedy zabieraja puste palety", means: contents(), right: /^HP/ },
    { id: "font-licence", text: "od kogo licencja na czcionke", means: contents(), right: /^FK/ },
    { id: "subscription-renewal", text: "abonament przedluza sie sam z automatu?", means: contents({ partner: [null, CLOUD] }), right: /^CS.*2051$/, heldOut: true },
    { id: "delivery-notice", text: "trzeba wczesniej awizowac dostawe na magazyn?", means: contents(), right: /^ND.*02$/ },
    { id: "film-the-class", text: "mozna filmowac zajecia w szkole rysunku?", means: contents({ partner: [null, "Szkoła Rysunku Kredka"] }), right: /^ST.*B$/ },
  ],
  "nothing-there": [
    { id: "insurance", text: "jest cos o ubezpieczeniu przesylek?", means: contents(), asks: /ubezpiecz|polis/ },
    { id: "paper-discount", text: "jaki rabat przy wiekszym zamowieniu papieru?", means: contents(), asks: /rabat|upust|zniz/ },
    { id: "shelves-service", text: "kto serwisuje regaly po montazu", means: contents({ partner: [null, SHELVES] }), asks: /serwis|napraw|konserw/, heldOut: true },
    { id: "coffee-machine", text: "na ktorej fakturze jest ekspres do kawy", means: contents(), asks: /ekspres/ },
    { id: "monitor-return", text: "do kiedy mozna oddac monitory", means: contents(), asks: /zwrot|zwroc|zwrac|odda/ },
    { id: "lease-penalty", text: "co pisza o karze za zerwanie umowy najmu", means: contents({ partner: [null, OFFICES] }), asks: /\bkar[aey]?\b|zerwa|zryw/, heldOut: true },
    { id: "gingerbread-english", text: "any document that mentions gingerbread?", means: contents(), asks: /piernik/ },
    { id: "printer", text: "kupowalismy kiedys drukarke?", means: contents(), asks: /drukark|drukarek/, heldOut: true },
  ],
};
