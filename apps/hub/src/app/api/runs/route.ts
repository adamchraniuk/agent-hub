import { say } from "language";
import { z } from "zod";
import { person } from "@/lib/access";
import { daysAsked, zoneAsked } from "@/lib/period";
import { BadRequest, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";

const filter = z.object({ days: daysAsked.optional(), zone: zoneAsked });

export const dynamic = "force-dynamic";
export const GET = (request: Request) =>
  respond(request, async () => {
    const query = new URL(request.url).searchParams;
    const conversation = query.get("conversation");
    // The chat shows the owner's marks. The log of everybody's work is for admins.
    const who = await person(request, conversation && !query.has("fix") ? "guest" : "admin");
    if (conversation && who.role !== "admin") await store().mustOwn(conversation, who.id);
    if (query.has("fix")) return store().toFix();
    const asked = filter.safeParse({ days: query.get("days") ?? undefined, zone: query.get("zone") ?? undefined });
    if (!asked.success) throw new BadRequest(say("Nieprawidłowy okres.", "Invalid period."));
    const { days, zone } = asked.data;
    return store().runs({ agentId: query.get("agent") ?? undefined, conversationId: conversation ?? undefined, wrong: query.has("wrong"), period: days ? { days, zone } : undefined });
  });
