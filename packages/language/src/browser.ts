import { isLanguage, type Language, LANGUAGE_COOKIE, languageInCookies } from "./index";

const YEAR_S = 365 * 24 * 60 * 60;

/** For a page that no server draws. */
export const browserLanguage = (): Language => languageInCookies(document.cookie) ?? (/^pl\b/i.test(navigator.language) ? "pl" : "en");

/** The page loads again, because the server also has to answer in the new language. */
export function chooseLanguage(language: Language): void {
  if (!isLanguage(language)) return;
  document.cookie = `${LANGUAGE_COOKIE}=${language}; path=/; max-age=${YEAR_S}; samesite=lax`;
  location.reload();
}
