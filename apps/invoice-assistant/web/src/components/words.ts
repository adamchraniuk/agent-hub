import { type Language, localeOf } from "language";
import { formatsIn } from "../../../shared/formats";

export * from "../../../shared/words";

export const formats = (language: Language) => formatsIn(localeOf(language));
