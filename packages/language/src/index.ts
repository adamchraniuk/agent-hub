export const LANGUAGES = ["pl", "en"] as const;
export type Language = (typeof LANGUAGES)[number];
/** The same thing in both languages. */
export type Both<T = string> = Record<Language, T>;
/** Gives the text in the language of the reader. Both stand in the code side by side, so neither can be forgotten. */
export type Say = (pl: string, en: string) => string;

/** Every app reads it: the browser sends one cookie to all ports of a host. */
export const LANGUAGE_COOKIE = "agent-hub.language";

export const isLanguage = (value: unknown): value is Language => LANGUAGES.includes(value as Language);
export const sayIn = (language: Language): Say => (pl, en) => (language === "pl" ? pl : en);
/** For dates and numbers. */
export const localeOf = (language: Language) => (language === "pl" ? "pl-PL" : "en-GB");

export function languageInCookies(cookies: string | null | undefined): Language | undefined {
  const value = cookies?.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${LANGUAGE_COOKIE}=`))?.slice(LANGUAGE_COOKIE.length + 1);
  return isLanguage(value) ? value : undefined;
}

/** What the person chose, or else what their browser asks for. A program that asks for nothing gets Polish. */
export function languageOf(headers: Pick<Headers, "get">): Language {
  const chosen = languageInCookies(headers.get("cookie"));
  if (chosen) return chosen;
  const first = headers.get("accept-language")?.split(",")[0]?.trim().toLowerCase();
  return !first || first === "*" || /^pl\b/.test(first) ? "pl" : "en";
}

// Next.js puts a copy of this module into each bundle, and all of them must see one language.
export const READER = Symbol.for("agent-hub.language");
const shared = globalThis as { [READER]?: { getStore(): Language | undefined }; document?: { documentElement: { lang: string } } };

/** The language of the person for whom this code works now: on a server that of the request or the task, in a browser that of the page. */
export const spoken = (): Language => shared[READER]?.getStore() ?? (shared.document?.documentElement.lang === "en" ? "en" : "pl");
/** In a component that a server draws first, use `useSay` instead. */
export const say: Say = (pl, en) => sayIn(spoken())(pl, en);
export const inSpoken = <T>(both: Both<T>): T => both[spoken()];
