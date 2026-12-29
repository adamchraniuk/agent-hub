import { z } from "zod";
import { readBody, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";
import { skillSettings, skillText } from "@/lib/store/skills";

type Params = { params: Promise<{ id: string }> };
export const GET = (_: Request, { params }: Params) => respond(async () => store().skills.get((await params).id));

const body = z.strictObject({ base: z.number().int(), text: skillText });
/** Adds a version. */
export const POST = (request: Request, { params }: Params) =>
  respond(async () => {
    const { base, text } = await readBody(request, body);
    return { version: store().skills.publish((await params).id, base, text) };
  });

export const PATCH = (request: Request, { params }: Params) =>
  respond(async () => {
    const settings = await readBody(request, skillSettings);
    store().skills.set((await params).id, settings);
    return {};
  });
