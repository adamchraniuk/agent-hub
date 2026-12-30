import { type Language, spoken } from "language";

const words = (list: string) => new Set(list.split(/\s+/));
const POLISH = words(`w z ze na nie jest są czy co jak jaka jaki jakie ile kto gdzie który która które mi mam dla bez albo lub oraz tylko od do za się sie pokaż pokaz proszę prosze brakuje brak
  faktura faktury faktur fakturę fakture koszt koszty kosztów sprzedaż sprzedaży firma firmy miesiąc miesiącu miesiac dostawca dostawcy dostawców kategorii wydała wydał wydano zatwierdź zatwierdz odrzuć odrzuc
  styczeń styczniu luty lutym marzec marcu kwiecień kwietniu maj maju czerwiec czerwcu lipiec lipcu sierpień sierpniu wrzesień wrześniu październik październiku listopad listopadzie grudzień grudniu a teraz podatek
  napisz przygotuj wyślij wyslij popraw skróć skroc zrób zrob wiadomość wiadomości wiadomosc szkic`);
const ENGLISH = words(`the and for of in is are what which how much many show me my it by from to with without missing invoice invoices cost costs sales company month supplier suppliers category approve reject
  please can could do does did i we you this that last now january february march april may june july august september october november december`);

/** The language of a person's message. Polish letters in a word with a capital do not count: an English message has them in names of Companies. */
export function answerLanguage(text: string): Language {
  let [pl, en] = [0, 0];
  for (const word of text.match(/\p{L}+/gu) ?? []) {
    const plain = word.toLowerCase();
    if (POLISH.has(plain) || /^\p{Ll}.*[ąćęłńóśźż]|^[ąćęłńóśźż]/u.test(word)) pl++;
    else if (ENGLISH.has(plain)) en++;
  }
  return pl === en ? spoken() : pl > en ? "pl" : "en";
}
