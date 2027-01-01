import { z } from "zod";
import { chatState } from "@/lib/chat/cards";
import { readBody, respond } from "@/lib/server/respond";
import { countedOrWhy } from "@/lib/server/service";
import { myPricesSchema } from "@/lib/types";

const MAX_BODY = 100_000;
const body = z.strictObject({
  /** The data of a card with builds, as the agent sent it. */
  last: chatState,
  /** The build to begin from. */
  name: z.string().max(80),
  prices: myPricesSchema.default({}),
});
/** No model works here, so nobody waits for a place and nothing is saved. */
export const POST = (request: Request) => respond(request, "agent", async () => {
  const { last, name, prices } = await readBody(request, body, MAX_BODY);
  return (await countedOrWhy(last, name, prices)).trial;
});
