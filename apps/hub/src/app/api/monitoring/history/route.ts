import { say } from "language";
import { z } from "zod";
import { person } from "@/lib/access";
import { BadRequest, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

const isZone = (zone: string) => {
  try {
    return !!new Intl.DateTimeFormat("en", { timeZone: zone });
  } catch {
    return false;
  }
};
const query = z.object({ days: z.enum(["1", "7", "30"]).default("7").transform(Number), zone: z.string().max(60).regex(/^[A-Za-z]/).refine(isZone).default("UTC") });

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, async () => {
  await person(request, "admin");
  const asked = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!asked.success) throw new BadRequest(say("Nieprawidłowy okres.", "Invalid period."));
  return store().monitoring.history(asked.data.days, asked.data.zone);
});
