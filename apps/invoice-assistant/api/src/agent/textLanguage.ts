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

const LITTLE: Record<Language, RegExp> = {
  pl: /(?<!\p{L})(?:jest|są|nie|się|na|od|za|że|w|z|ze|dla|po|przy|czy|oraz|jej|jego|który\p{L}*|faktur\p{L}*|spraw\p{L}*|prosi\p{L}*|piszemy|mamy|nam|nas|firm\p{L}*|brakuje|razem|został\p{L}*|państw\p{L}*)(?!\p{L})/giu,
  en: /(?<!\p{L})(?:the|is|are|not|from|for|that|in|of|and|with|which|has|have|been|whether|invoices?|please|we|us|you|your|it|its|missing|check|issuer)(?!\p{L})/giu,
};
const many = (text: string, language: Language) => text.match(LITTLE[language])?.length ?? 0;

/** The first sentence that is not in this language, or null. Told by the little words: names are Polish in every language, and so are quotes of documents. */
export function strangeSentence(text: string, language: Language, names: Iterable<string> = []): string | null {
  const known = [...names].filter((name) => name.length > 2).sort((a, b) => b.length - a.length);
  for (const sentence of text.split(/\n+|(?<=[.!?])\s+/)) {
    const bare = known.reduce((rest, name) => rest.replaceAll(name, " "), sentence).replace(/[„“"«][^„“”"»]*[”“"»]/gu, " ").replace(/\bsp\.? z o\. ?o\.?/gi, " ").replace(/\*\*/g, "");
    const other = many(bare, language === "pl" ? "en" : "pl");
    if (other > 1 && other > many(bare, language)) return sentence.trim();
  }
  return null;
}
