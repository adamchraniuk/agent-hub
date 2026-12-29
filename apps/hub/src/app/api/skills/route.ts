import { person } from "@/lib/access";
import { z } from "zod";
import { readBody, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";
import { skillSettings, skillText } from "@/lib/store/skills";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, async () => store().skills.list(await person(request, "user")));

const body = z.strictObject({ text: skillText, settings: skillSettings });
export const POST = (request: Request) =>
  respond(request, async () => {
    const who = await person(request, "user");
    const { text, settings } = await readBody(request, body);
    return { id: await store().skills.create(text, settings, who) };
  });
