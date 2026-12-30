const DAY = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" });

/** The day in Poland, whatever the time zone of the computer: YYYY-MM-DD. */
export const polishDay = (at: Date): string => DAY.format(at);
