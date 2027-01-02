import { say } from "language";
import { usageReport } from "model-usage";
import { z } from "zod";
import { person } from "@/lib/access";
import { daysAsked, zoneAsked } from "@/lib/period";
import { BadRequest, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

const query = z.object({ days: daysAsked.default(7), zone: zoneAsked, evals: z.literal("1").optional() });

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, async () => {
  const { id: me } = await person(request, "admin");
  const asked = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!asked.success) throw new BadRequest(say("Nieprawidłowy okres.", "Invalid period."));
  const { days, zone, evals } = asked.data;
  const history = await store().monitoring.history(days, zone);
  return { ...history, usage: await usageReport({ from: history.from, zone, evals: !!evals }), me };
});
