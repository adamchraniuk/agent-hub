const PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** The day and the minute in Poland, whatever the time zone of the computer: YYYY-MM-DD HH:mm. */
export function warsawMinute(at: Date): string {
  const part = Object.fromEntries(PARTS.formatToParts(at).map(({ type, value }) => [type, value]));
  return `${part.year}-${part.month}-${part.day} ${part.hour}:${part.minute}`;
}

/** YYYY-MM-DD */
export const warsawDay = (at: Date): string => warsawMinute(at).slice(0, 10);
