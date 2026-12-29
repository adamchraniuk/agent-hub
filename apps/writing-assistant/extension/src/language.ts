import { type Language, sayIn } from "language";

export const languageOfBrowser = (preferred: string): Language => (/^pl\b/i.test(preferred) ? "pl" : "en");

/** Chrome's own language, which also decides the texts of the manifest, and not the choice in the hub: we agreed to ask for no new permission, and reading that cookie needs one. */
export const LANGUAGE = languageOfBrowser(globalThis.chrome?.i18n?.getUILanguage() ?? navigator.language);
export const say = sayIn(LANGUAGE);
