import { LANGUAGES } from "language";
import { z } from "zod";
import { readBody, respond } from "@/lib/server/respond";
import { forPerson } from "@/lib/server/places";
import { revise } from "@/lib/server/service";
import { buildSchema, fixedSchema, myPricesSchema, needsSchema } from "@/lib/types";

const body = z.strictObject({ needs: needsSchema, fixed: fixedSchema, prices: myPricesSchema, current: buildSchema, name: z.string().max(80), request: z.string().trim().max(600), language: z.enum(LANGUAGES).optional() });
export const POST = (request: Request) =>
  respond(request, "user", async ({ id }) => {
    const { needs, fixed, prices, current, name, request: words, language } = await readBody(request, body);
    return forPerson(id, () => revise(needs, fixed, prices, current, name, words, request.signal, undefined, language));
  });
