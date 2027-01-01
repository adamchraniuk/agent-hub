import { localeOf, spoken } from "language";

/** A day, or the day of a moment, as in Poland. */
export const dayOf = (at: string) => new Date(at).toLocaleDateString(localeOf(spoken()), { day: "numeric", month: "long", timeZone: "Europe/Warsaw" });
