import { z } from "zod";
import { readBody, respond } from "@/lib/respond";
import { store } from "@/lib/store/db";
import { skillSettings, skillText } from "@/lib/store/skills";

export const dynamic = "force-dynamic";
export const GET = () => respond(() => store().skills.list());

const body = z.strictObject({ text: skillText, settings: skillSettings });
export const POST = (request: Request) =>
  respond(async () => {
    const { text, settings } = await readBody(request, body);
    return { id: store().skills.create(text, settings) };
  });
