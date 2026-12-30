import { z } from "zod";
import { FORMS, LIGHTS, MOISTURES, POISONOUS, REACTIONS, SOILS } from "@/lib/garden/speciesDraft";
import { keepPhoto } from "@/lib/server/pictures";
import { readBody, respond } from "@/lib/server/respond";
import { store } from "@/lib/server/store";

const MAX_BODY = 100_000;
const text = z.string().max(5000);
const both = z.object({ pl: text, en: text });
const number = z.number().nullable();
/** Only the kinds of values. What they may be is said by `problemsOf`, at the field. */
const draft = z.object({
  name: both, latin: text, form: z.enum(FORMS).nullable(), spread: number, height: number, light: z.array(z.enum(LIGHTS)).max(3), evergreen: z.boolean(),
  bloom: z.object({ from: number, to: number, colour: text }), leaf: text, autumn: text, words: z.array(z.array(text).max(50)).max(100),
  look: z.object({ shape: text, settings: z.record(z.string().max(100), z.union([z.number(), z.string().max(100), z.boolean()])) }).nullable(),
  care: z.object({
    soil: z.array(z.enum(SOILS)).max(5), ph: z.array(z.enum(REACTIONS)).max(3), moisture: z.array(z.enum(MOISTURES)).max(3), feeding: both, pruning: both, hardiness: number,
    people: z.enum(POISONOUS), pets: z.enum(POISONOUS), note: both, sources: z.array(z.object({ title: text, url: text })).max(100),
  }),
  description: text, photo: text.nullable(),
});
const added = z.object({ draft });
const edited = z.object({ id: z.string().max(100), version: z.string().max(100), draft });

export const dynamic = "force-dynamic";
export const GET = (request: Request) => respond(request, "admin", async () => ({ species: await store().desk.all() }));

export const POST = (request: Request) => respond(request, "admin", async (who) => store().desk.add((await readBody(request, added, MAX_BODY)).draft, who.name || who.id, keepPhoto));

export const PUT = (request: Request) =>
  respond(request, "admin", async (who) => {
    const { id, version, draft: next } = await readBody(request, edited, MAX_BODY);
    return store().desk.save(id, version, next, who.name || who.id, keepPhoto);
  });
