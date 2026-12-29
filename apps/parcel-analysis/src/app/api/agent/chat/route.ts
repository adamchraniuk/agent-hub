import { createUIMessageStreamResponse } from "ai";
import { chatRequest, chatTurn } from "@/lib/chat/turn";
import { readBody, respond } from "@/lib/server/respond";

/** Ten skills of the hub at their full length. */
const MAX_BODY = 500_000;

export const POST = (request: Request) =>
  respond(request, "agent", async () => createUIMessageStreamResponse({ stream: chatTurn(await readBody(request, chatRequest, MAX_BODY), request.signal) }));
