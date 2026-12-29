import { AsyncLocalStorage } from "node:async_hooks";
import { type Language, READER, spoken } from "./index";

const shared = globalThis as typeof globalThis & { [READER]?: AsyncLocalStorage<Language> };
const reader = (shared[READER] ??= new AsyncLocalStorage<Language>());

/** Everything that the work says, also later and in the functions it calls, is in this language. */
export const inLanguage = <T>(language: Language, work: () => T): T => reader.run(language, work);
/** Tells another app which language to answer in. */
export const languageHeaders = () => ({ "accept-language": spoken() });
