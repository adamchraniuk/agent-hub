import { test } from "bun:test";
import { inLanguage } from "language/server";

/** A test of texts for a person who chose English. */
export const englishTest = (name: string, work: () => void | Promise<void>) => test(name, () => inLanguage("en", work));
