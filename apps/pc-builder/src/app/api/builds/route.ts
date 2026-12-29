import { z } from "zod";
import { readBody, respond } from "@/lib/server/respond";
import { propose } from "@/lib/server/service";
import { fixedSchema, myPricesSchema, needsSchema } from "@/lib/types";

const body = z.strictObject({ needs: needsSchema, fixed: fixedSchema, prices: myPricesSchema });
export const POST = (request: Request) =>
  respond(request, "user", async () => {
    const { needs, fixed, prices } = await readBody(request, body);
    return propose(needs, fixed, prices, request.signal);
  });
