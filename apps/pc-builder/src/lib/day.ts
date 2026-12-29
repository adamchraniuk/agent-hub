import { localeOf, spoken } from "language";

export const day = (iso: string, year = true) =>
  new Date(iso).toLocaleDateString(localeOf(spoken()), { day: "2-digit", month: "2-digit", ...(year && { year: "numeric" }), timeZone: "UTC" });
