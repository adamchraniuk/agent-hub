import { person } from "@/lib/access";
import { z } from "zod";
import { readBody, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";
import { skillSettings, skillText } from "@/lib/store/skills";

type Params = { params: Promise<{ id: string }> };
export const GET = (request: Request, { params }: Params) => respond(request, async () => store().skills.get((await params).id, await person(request, "user")));

const body = z.strictObject({ base: z.number().int(), text: skillText });
/** Adds a version. */
export const POST = (request: Request, { params }: Params) =>
  respond(request, async () => {
    const who = await person(request, "user");
    const { base, text } = await readBody(request, body);
    return { version: await store().skills.publish((await params).id, base, text, who) };
  });

export const PATCH = (request: Request, { params }: Params) =>
  respond(request, async () => {
    const who = await person(request, "user");
    const settings = await readBody(request, skillSettings);
    await store().skills.set((await params).id, settings, who);
    return {};
  });
