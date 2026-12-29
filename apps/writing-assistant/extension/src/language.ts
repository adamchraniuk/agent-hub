import { type Language, sayIn } from "language";

export const languageOfBrowser = (preferred: string): Language => (/^pl\b/i.test(preferred) ? "pl" : "en");

/** The browser's language and not the choice in the hub: we agreed to ask for no new permission, and reading that cookie needs one. */
export const LANGUAGE = languageOfBrowser(navigator.language);
export const say = sayIn(LANGUAGE);
