import { z } from "zod";
import { readBody, respond } from "@/lib/server/respond";
import { countedOrWhy } from "@/lib/server/service";
import { buildSchema, fixedSchema, KINDS, myPricesSchema, needsSchema } from "@/lib/types";

const body = z.strictObject({ needs: needsSchema, fixed: fixedSchema, prices: myPricesSchema, build: buildSchema, name: z.string().max(80), reasons: z.partialRecord(z.enum(KINDS), z.string().max(2000)) });
export const POST = (request: Request) => respond(request, "user", async () => {
  const { needs, fixed, prices, build, name, reasons } = await readBody(request, body);
  return countedOrWhy({ needs, fixed, proposals: [{ name, build, reasons, summary: "", corrections: 0 }] }, name, prices);
});
