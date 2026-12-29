import type { Language } from "language";
import { withoutBuildNames } from "./buildNames";

const POLISH = /[ąćęłńóśźż]|\bdo(?=\s*\d)|\b(?:w|z|na|jest|nie|mam|mi|jak|co|czy|ile|sie|chce|chcialbym|dla|bez|albo|tylko|oraz|komputer|gier|gierki|gry|dysk|karta|karte|zestaw|wersja|dobry|taniej|ciszej|cichy|mocniejsz[ay]|tys|tysiecy|biore|zrob|zmien|daj|budzet|cos|tego|biura|pracy|nauki|szkoly|domu|internetu|grania|filmow|grafiki|montazu|programowania|lepsz[aey]|tansz[aey]|szybsz[aey]|wiecej|mniej|prosze)\b/gi;
const ENGLISH = /\b(?:the|and|for|with|without|is|are|it|not|go|over|get|they|fit|i'm|i'll|i've|i'd|you|want|need|have|make|give|can|could|what|which|how|much|please|yes|up|under|computer|games?|quiet|quieter|cheaper|stronger|budget|build|change|take|this|that|card|disk|more|less|new)\b/gi;

/** The language of a person's message. Undefined when nothing in it tells, as in "RTX 5070, 9000". */
export function languageOfText(text: string): Language | undefined {
  // "850 W" is a unit and not the Polish word.
  const words = withoutBuildNames(text).replace(/zł|\d\s?w\b/gi, " ").replaceAll("’", "'");
  const [pl, en] = [words.match(POLISH)?.length ?? 0, words.match(ENGLISH)?.length ?? 0];
  return pl === en ? undefined : pl > en ? "pl" : "en";
}
