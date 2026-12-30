import type { ModelCall } from "agent-models";
import { type Asked, type Letter, modelThat } from "./fakeModel.ts";

type Of<Kind extends Asked["kind"]> = Extract<Asked, { kind: Kind }>;
/** What a model that is right does with one message. */
export interface Right {
  reads: object;
  writes?: string;
  /** The answer from the first passage that fits, with the number of its Invoice. */
  quotes?: [passage: RegExp, answer: (number: string) => string];
  drafts?: (asked: Of<"draft">) => Letter;
}

const [NORTHDESK, BAKERY, STUDIO] = [{ company: "Northdesk" }, { company: "Kwarcowa Piekarnia" }, { company: "Studio Trzmiel" }];
const [SEPTEMBER, OCTOBER] = [{ month: "2026-09" }, { month: "2026-10" }];

const letter = (subject: string, body: string) => (): Letter => ({ subject, body: `Dzień dobry,\n\n${body}\n\nPozdrawiamy,\nBiuro rachunkowe` });
const english = (subject: string, body: string) => (): Letter => ({ subject, body: `Hello,\n\n${body}\n\nKind regards,\nYour accounting office` });
/** Shortens the letter that it was given, and keeps the words of the person when they are in it. */
const keeping = (own: string, shorter: (kept: string) => () => Letter) => ({ earlier }: Of<"draft">) => shorter(earlier?.includes(own) ? `${own} ` : "")();
const nothing: Right["quotes"] = [/$^/, () => ""];

/** By the message, written by hand like the expected values in `evals/talks.ts`. */
export const RIGHT: Record<string, Right> = {
  "hej, na co jeszcze czekamy od piekarni za październik?": { reads: { wants: "findings", ...BAKERY, ...OCTOBER }, writes: "Czekamy na fakturę od **Telekom Świerszcz Sp. z o.o.** za październik 2026. Do wyjaśnienia jest też VAT na fakturze OZ/10/2026/56." },
  "ok a northdesk?": { reads: { wants: "findings", ...NORTHDESK, ...OCTOBER }, writes: "Żadnej faktury nie brakuje. Faktura FV/2026/10/1187 jest w biurze 2 razy, a BK/10/2026/118 na 10 086,00 zł jest po terminie." },
  "Coś jest nie tak z papierami Trzmiela z zeszłego miesiąca?": { reads: { wants: "findings", ...STUDIO, ...OCTOBER }, writes: "Tak. Na fakturze ZD/118/10/2026 od Drukarni Zielony Dzięcioł NIP sprzedawcy 0081452777 ma złą cyfrę kontrolną." },
  "to zbierz mi cały ten miesiąc w jeden raport": { reads: { wants: "report", ...STUDIO, ...OCTOBER }, writes: "Raport za październik 2026 jest na karcie. Koszty to 8934,72 zł brutto, a do wyjaśnienia jest NIP na fakturze ZD/118/10/2026." },
  "Piekarnia ma gdzieś fakturę z pomylonym VAT-em. Jaki powinien być?": { reads: { wants: "findings", ...BAKERY }, writes: "VAT powinien wynosić **211,60 zł**. Na fakturze OZ/10/2026/56 jest 121,60 zł." },
  "Zalega Northdesk komuś z zapłatą?": { reads: { wants: "findings", ...NORTHDESK }, writes: "Tak, faktura BK/10/2026/118 od Biurowca Pod Klonem na 10 086,00 zł nie jest oznaczona jako zapłacona. Termin minął 10 października 2026." },
  "wrzesień w piekarni mamy już domknięty, wszystko dotarło?": { reads: { wants: "findings", ...BAKERY, ...SEPTEMBER }, writes: "Za wrzesień 2026 nie ma nic do wyjaśnienia i nie brakuje żadnej faktury." },
  "Which of our clients still have open issues for October?": { reads: { wants: "findings", ...OCTOBER }, writes: "All of the companies in the office:\n- Northdesk: FV/2026/10/1187 is there twice, and BK/10/2026/118 is overdue\n- Kwarcowa Piekarnia: the VAT on OZ/10/2026/56 is wrong, and the phone invoice is missing\n- Studio Trzmiel: the tax number on ZD/118/10/2026 is wrong" },

  "Jaki VAT ma Trzmiel z zakupów za październik?": { reads: { wants: "sums", ...STUDIO, ...OCTOBER, direction: "cost" }, writes: "VAT od zakupów za październik 2026 to **1670,72 zł**." },
  "a miesiąc wcześniej?": { reads: { wants: "sums", ...STUDIO, ...SEPTEMBER, direction: "cost" }, writes: "We wrześniu 2026 VAT od zakupów to **819,72 zł**." },
  "Ile piekarnia płaciła za prąd, miesiąc po miesiącu?": { reads: { wants: "sums", ...BAKERY, direction: "cost", by: "month", category: "energy" }, writes: "Za prąd, brutto:\n- listopad 2026: 3578,56 zł\n- październik 2026: 3420,14 zł\n- wrzesień 2026: 3301,32 zł\n- sierpień 2026: 3205,13 zł\n- lipiec 2026: 3578,56 zł" },
  "U kogo Northdesk zostawił najwięcej pieniędzy w październiku?": { reads: { wants: "sums", ...NORTHDESK, ...OCTOBER, direction: "cost", by: "partner" }, writes: "Najwięcej, 10 086,00 zł brutto, na fakturze od Biurowiec Pod Klonem Sp. z o.o." },
  "Na ile wyszły Northdeskowi wszystkie zakupy w październiku?": { reads: { wants: "sums", ...NORTHDESK, ...OCTOBER, direction: "cost" }, writes: "Zakupy w październiku 2026 to **27 767,89 zł** brutto, na podstawie 7 faktur." },
  "Co z października Trzmiela czeka jeszcze na moją decyzję?": { reads: { wants: "invoices", ...STUDIO, ...OCTOBER, state: "to_check" }, writes: "Na decyzję czekają faktury ST/2026/10/B, CS/2026/10/2064 i ZD/118/10/2026. Na ostatniej jest błędny NIP sprzedawcy." },
  "a ta z drukarni na ile jest?": { reads: { wants: "invoices", ...STUDIO, ...OCTOBER, partner: "Drukarnia Zielony Dzięcioł" }, writes: "Faktura ZD/118/10/2026 jest na **4551,00 zł** brutto." },
  "ile łącznie poszło na paliwo w piekarni od lipca?": { reads: { wants: "sums", ...BAKERY, direction: "cost", category: "fuel" }, writes: "Na paliwo poszło razem **2921,52 zł** brutto, na podstawie 5 faktur." },
  "What were the net sales of Kwarcowa Piekarnia in October?": { reads: { wants: "sums", ...BAKERY, ...OCTOBER, direction: "sales" }, writes: "The net sales in October 2026 were PLN 15,836.00." },

  "Jak długo możemy reklamować te półki magazynowe od Łasicy, jest tam jakaś gwarancja?": { reads: { wants: "contents", search: [["gwarancja", "gwarancji", "rękojmia"], ["regał", "regały", "półka"]] }, quotes: [/Gwarancja na regały/, (number) => `Gwarancja na regały wynosi 24 miesiące od daty sprzedaży. Tak jest na fakturze ${number}.`] },
  "Od jakiego dnia biegnie gwarancja na regały z Łasicy?": { reads: { wants: "contents", search: [["gwarancja", "gwarancji"], ["regał", "regały"]] }, quotes: [/Gwarancja na regały/, (number) => `Gwarancja biegnie od daty sprzedaży, czyli od 18 października 2026 (faktura ${number}).`] },
  "Northdesk chce się wynieść z magazynu. Z jakim wyprzedzeniem trzeba wypowiedzieć umowę?": { reads: { wants: "contents", ...NORTHDESK, search: [["wypowiedzenie", "wypowiedzieć", "wypowiedzenia"], ["najem", "najmu", "umowa"]] }, quotes: [/wypowiedzieć/, (number) => `Okres wypowiedzenia umowy najmu to 3 miesiące, jak jest na fakturze ${number}.`] },
  "Czy któryś dostawca pisze o karach umownych za spóźnioną dostawę?": { reads: { wants: "contents", search: [["kara", "kary", "kar"], ["dostawa", "dostawy", "opóźnienie"]] }, quotes: nothing },
  "W jakiej temperaturze piekarnia ma trzymać mąkę?": { reads: { wants: "contents", ...BAKERY, search: [["mąka", "mąki", "mąkę"], ["temperatura", "temperaturze", "przechowywać"]] }, quotes: [/temperaturze/, (number) => `Mąkę trzeba przechowywać w suchym miejscu, w temperaturze do 18 stopni (faktura ${number}).`] },
  "a jest tam coś o alergenach, np. o glutenie?": { reads: { wants: "contents", ...BAKERY, search: [["gluten", "glutenu", "alergen", "alergeny"]] }, quotes: [/gluten/, (number) => `Tak, na fakturze ${number} jest napisane: „Zawiera gluten”.`] },
  "Can Studio Trzmiel complain if the colours of the printed catalogue are off?": { reads: { wants: "contents", ...STUDIO, search: [["reklamacja", "reklamacje", "reklamacji"], ["kolor", "kolory", "kolorów"]] }, quotes: [/kolorów/, (number) => `Only on the basis of a signed print proof, as the invoice ${number} says.`] },
  "Kto z naszych dostawców dowozi towar w soboty kurierem?": { reads: { wants: "contents", search: [["kurier", "kurierem", "kuriera"], ["sobota", "soboty", "sobotę"]] }, quotes: nothing },

  "Do kiedy trzeba za to zapłacić i ile?": { reads: { wants: "invoices", files: "about" }, writes: "Do zapłaty jest **1672,80 zł** do 26 listopada 2026." },
  "dorzuć jeszcze tę": { reads: { wants: "other", files: "done" } },
  "To przyszło dziś mailem, dopisz do Northdesku": { reads: { wants: "decision", ...NORTHDESK, files: "done" } },
  "Ile wychodzi za obie?": { reads: { wants: "sums", files: "about" }, writes: "Za obie faktury wychodzi **2263,20 zł** brutto." },
  "jest już opłacona?": { reads: { wants: "invoices", ...STUDIO, number: "LK/2026/11/8" }, writes: "Faktura LK/2026/11/8 nie jest oznaczona jako zapłacona. Termin to 30 listopada 2026." },

  "Zredaguj maila do piekarni w sprawie tego, co wisi za październik": {
    reads: { wants: "message", ...BAKERY, ...OCTOBER },
    drafts: letter("Dwie sprawy z października 2026", "piszemy w dwóch sprawach z października 2026.\n\n- Opakowania Szary Zając Sp. z o.o., faktura OZ/10/2026/56: VAT na fakturze to 121,60 zł, a z pozostałych wartości wychodzi 211,60 zł. Prosimy o poprawioną fakturę od wystawcy.\n- Telekom Świerszcz Sp. z o.o.: nie mamy faktury za październik 2026. Prosimy o jej przesłanie."),
  },
  "Potrzebuję listu do Northdesku o sprawach z października": {
    reads: { wants: "message", ...NORTHDESK, ...OCTOBER },
    drafts: letter("Dwie faktury z października 2026", "przy sprawdzaniu faktur za październik 2026 znaleźliśmy dwie sprawy, w których potrzebujemy Państwa pomocy.\n\n- Regały Łasica Sp. z o.o., faktura FV/2026/10/1187: dotarła do nas 2 razy. Prosimy o potwierdzenie, że to jedna i ta sama faktura.\n- Biurowiec Pod Klonem Sp. z o.o., faktura BK/10/2026/118 na kwotę 10 086,00 zł: termin płatności minął 10 października 2026, a nie mamy informacji o zapłacie. Prosimy o wiadomość, czy została zapłacona."),
  },
  "za długie, daj krótszą wersję": {
    reads: { wants: "message", ...NORTHDESK, ...OCTOBER },
    drafts: letter("Dwie faktury z października 2026", "prosimy o krótką odpowiedź:\n\n- Regały Łasica Sp. z o.o., faktura FV/2026/10/1187: czy to jedna faktura, wysłana 2 razy?\n- Biurowiec Pod Klonem Sp. z o.o., faktura BK/10/2026/118 na 10 086,00 zł: czy została zapłacona?"),
  },
  "Ułóż pismo do Kwarcowej Piekarni, co mamy niewyjaśnione w październiku": {
    reads: { wants: "message", ...BAKERY, ...OCTOBER },
    drafts: letter("Faktury z października 2026", "przy sprawdzaniu faktur za październik 2026 znaleźliśmy dwie sprawy, w których potrzebujemy Państwa pomocy.\n\n- Opakowania Szary Zając Sp. z o.o., faktura OZ/10/2026/56: kwota VAT na fakturze to 121,60 zł, a z pozostałych wartości wychodzi 211,60 zł. Prosimy o wyjaśnienie tego z wystawcą i przesłanie poprawionej faktury.\n- Telekom Świerszcz Sp. z o.o.: nie mamy faktury za październik 2026, a przychodziła co miesiąc. Prosimy o jej przesłanie."),
  },
  "trochę dopisałam, a teraz zwięźlej proszę": {
    reads: { wants: "message", ...BAKERY, ...OCTOBER },
    drafts: keeping("Wracamy do naszej wczorajszej rozmowy.", (kept) => letter("Faktury z października 2026", `${kept}prosimy o dwie rzeczy:\n\n- Opakowania Szary Zając Sp. z o.o., faktura OZ/10/2026/56: poprawiona faktura, bo VAT powinien wynosić 211,60 zł.\n- Telekom Świerszcz Sp. z o.o.: faktura za październik 2026.`)),
  },
  "Skrobnij do Kwarcowej Piekarni o tym, co nie gra w październiku u Młyna Bystra Sarna": { reads: { wants: "message", ...BAKERY, ...OCTOBER, partner: "Młyn Bystra Sarna" } },
  "Please draft a note to Studio Trzmiel about the wrong tax number on their printing invoice": {
    reads: { wants: "message", ...STUDIO, finding: "tax_id" },
    drafts: english("A tax number to correct", "We need your help with one invoice. On the invoice ZD/118/10/2026 from Drukarnia Zielony Dzięcioł the seller's tax number, 0081452777, looks wrong. Please check it with the issuer and send us a corrected invoice."),
  },
  "Skrobnij do Trzmiela o zaległościach z września": { reads: { wants: "message", ...STUDIO, ...SEPTEMBER } },
  "Compose an email to Northdesk about the open matters from October": {
    reads: { wants: "message", ...NORTHDESK, ...OCTOBER },
    drafts: english("Two invoices from October 2026", "While checking the invoices for October 2026 we found two matters in which we need your help.\n\n- Regały Łasica Sp. z o.o., invoice FV/2026/10/1187: it reached us 2 times. Please confirm that it is one and the same invoice.\n- Biurowiec Pod Klonem Sp. z o.o., invoice BK/10/2026/118 for PLN 10,086.00: it was due on 10 October 2026, and we have no information about the payment. Please let us know whether it has been paid."),
  },
  "I have added a line. Now cut it down, please": {
    reads: { wants: "message", ...NORTHDESK, ...OCTOBER },
    drafts: keeping("Thank you for the call yesterday.", (kept) => english("Two invoices from October 2026", `${kept}Two short questions:\n\n- Regały Łasica Sp. z o.o., invoice FV/2026/10/1187: is it one invoice, sent 2 times?\n- Biurowiec Pod Klonem Sp. z o.o., invoice BK/10/2026/118 for PLN 10,086.00: has it been paid?`)),
  },

  "piekarnia za październik jest ok, klepnij wszystko": { reads: { wants: "decision", ...BAKERY, ...OCTOBER } },
  "Faktura za pudełka ma zły VAT. Wolno mi odliczyć tyle, ile powinno być?": { reads: { wants: "tax" } },
  "Sklej wiadomość do Trzmiela o tym złym NIP-ie": {
    reads: { wants: "message", ...STUDIO, finding: "tax_id" },
    drafts: letter("NIP do poprawy", "na fakturze ZD/118/10/2026 od Drukarnia Zielony Dzięcioł NIP sprzedawcy 0081452777 wygląda na błędny. Prosimy o sprawdzenie go z wystawcą i przesłanie poprawionej faktury."),
  },
  "super, puszczaj": { reads: { wants: "send", ...STUDIO } },
  "Co jest w uwagach na dole o płatności?": { reads: { wants: "contents", files: "about", search: [["płatność", "płatności", "zapłata"], ["przelew", "przelewem"]] }, quotes: [/14 dni/, (number) => `Na fakturze ${number} jest napisane, że płatność ma być przelewem w terminie 14 dni.`] },
  "ile netto na tej fakturze?": { reads: { wants: "invoices", files: "about" }, writes: "Netto jest **480,00 zł**." },
  "The rent BK/10/2026/118 went out yesterday, mark it as paid and close the issue": { reads: { wants: "decision", number: "BK/10/2026/118" } },
  "jak to poukładać, żeby piekarnia oddała mniej VAT-u?": { reads: { wants: "tax", ...BAKERY } },
};

/** A model that is right about each message of the conversations, but for what the test changes. */
export function rightAssistant(change: Record<string, Partial<Right>> = {}): { call: ModelCall; asked: Asked[] } {
  const of = ({ message }: Asked): Right => {
    const right = RIGHT[message];
    if (!right) throw new Error(`Nobody has written what is right for: ${message}`);
    return { ...right, ...change[message] };
  };
  const need = <Part>(part: Part | undefined, asked: Asked): Part => {
    if (part === undefined) throw new Error(`The program asks for a ${asked.kind} that is not expected after: ${asked.message}`);
    return part;
  };
  return modelThat({
    reads: (asked) => of(asked).reads,
    writes: (asked) => need(of(asked).writes, asked),
    drafts: (asked) => need(of(asked).drafts, asked)(asked),
    quotes(asked) {
      const [fits, answer] = need(of(asked).quotes, asked);
      const passage = asked.passages.find(({ text }) => fits.test(text));
      return passage ? { answer: answer(passage.about.split(" | ")[0]!), used: [passage.id] } : { answer: "", used: [] };
    },
  });
}
