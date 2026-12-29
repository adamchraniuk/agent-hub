import { z } from "zod";
import { readBody, respond } from "@/lib/server/respond";
import { revise } from "@/lib/server/service";
import { buildSchema, fixedSchema, myPricesSchema, needsSchema } from "@/lib/types";

const body = z.strictObject({ needs: needsSchema, fixed: fixedSchema, prices: myPricesSchema, current: buildSchema, name: z.string().max(80), request: z.string().trim().max(600) });
export const POST = (request: Request) =>
  respond(request, "user", async () => {
    const { needs, fixed, prices, current, name, request: words } = await readBody(request, body);
    return revise(needs, fixed, prices, current, name, words, request.signal);
  });
