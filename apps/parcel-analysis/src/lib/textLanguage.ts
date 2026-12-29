import { type Language, spoken } from "language";

const words = (list: string) => new Set(list.split(/\s+/));
const POLISH = words(`w z ze na nie jest są czy jak jaka jaki jakie jaką ile gdzie który która które mi mam mnie chcę chce chciałbym chciałabym proszę prosze dla bez albo lub oraz tylko przy od się sie co dzięki
  pokaż pokaz znajdź znajdz ułóż uloz zaprojektuj zrób zrob zmień zmien dodaj usuń usun przesuń przesun powiększ powieksz zmniejsz przenieś przenies odczytaj zastąp daj może można
  działka działki działkę działce dzialka dzialki dzialke obręb obreb adres dom domu domem domek ogród ogrod ogrodu ogrodem taras tarasu tarasem garaż garaz garażu garażem budynek budynku drzewo drzewa podjazd
  wariant wariantu wariancie warianty drugi drugim pierwszy pierwszym układ mniejszy większy szerszy`);
const ENGLISH = words(`the and for with without is are it i'm i'll i've i'd you want need have make give can could what which how where please yes in at of from my me this that not don't would should
  show find open lay design change add remove move read replace start put thanks thank more less bigger smaller wider much many wide big
  plot parcel address precinct district street house garden terrace garage building tree driveway variant variants second first layout`);

/**
 * The language of a person's message. Undefined when nothing in it tells, as in an address or a plot number.
 * Polish letters in a word with a capital do not count, because an English message has them in place names.
 */
export function languageOfText(text: string): Language | undefined {
  let [pl, en] = [0, 0];
  for (const word of text.replaceAll("’", "'").match(/\p{L}+(?:'\p{L}+)?/gu) ?? []) {
    const plain = word.toLowerCase();
    if (POLISH.has(plain) || /^\p{Ll}.*[ąćęłńóśźż]|^[ąćęłńóśźż]/u.test(word)) pl++;
    else if (ENGLISH.has(plain)) en++;
  }
  return pl === en ? undefined : pl > en ? "pl" : "en";
}
export const replyLanguage = (text: string): Language => languageOfText(text) ?? spoken();
