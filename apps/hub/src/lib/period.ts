import { z } from "zod";

const isZone = (zone: string) => {
  try {
    return !!new Intl.DateTimeFormat("en", { timeZone: zone });
  } catch {
    return false;
  }
};
export const daysAsked = z.enum(["1", "7", "30"]).transform(Number);
export const zoneAsked = z.string().max(60).regex(/^[A-Za-z]/).refine(isZone).default("UTC");

/** SQL for the start of the last days, today included, as the calendar of the time zone counts them. Both are numbers of parameters. */
export const startOf = (days: string, zone: string) => `(date_trunc('day', now() AT TIME ZONE ${zone}) - (${days}::int - 1) * interval '1 day') AT TIME ZONE ${zone}`;
