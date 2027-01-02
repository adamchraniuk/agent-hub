import { EVENTS, KEPT_MONTHS } from "audit-log";
import { say } from "language";
import { z } from "zod";
import { person } from "@/lib/access";
import { auditLog } from "@/lib/auditLog";
import { zoneAsked } from "@/lib/period";
import { BadRequest, respond } from "@/lib/respond";

const query = z.object({ event: z.enum(EVENTS).optional(), person: z.string().min(1).max(100).optional(), day: z.iso.date().optional(), zone: zoneAsked, before: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional() });

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, async () => {
  await person(request, "admin");
  const asked = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!asked.success) throw new BadRequest(say("Nieprawidłowy filtr.", "Invalid filter."));
  const [events, people] = await Promise.all([auditLog().list(asked.data), auditLog().people()]);
  return { events, people, months: KEPT_MONTHS };
});
