import { LANGUAGES } from "language";
import { z } from "zod";
import { readBody, respond } from "@/lib/server/respond";
import { forPerson } from "@/lib/server/places";
import { propose } from "@/lib/server/service";
import { fixedSchema, myPricesSchema, needsSchema } from "@/lib/types";

const body = z.strictObject({ needs: needsSchema, fixed: fixedSchema, prices: myPricesSchema, language: z.enum(LANGUAGES).optional() });
export const POST = (request: Request) =>
  respond(request, "user", async ({ id }) => {
    const { needs, fixed, prices, language } = await readBody(request, body);
    return forPerson(id, () => propose(needs, fixed, prices, request.signal, undefined, language));
  });
