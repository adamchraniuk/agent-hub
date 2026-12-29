import { createUIMessageStreamResponse } from "ai";
import { chatRequest, chatTurn } from "@/lib/chat/turn";
import { readBody, respond } from "@/lib/server/respond";

export const POST = (request: Request) =>
  respond(request, "agent", async () => createUIMessageStreamResponse({ stream: chatTurn(await readBody(request, chatRequest), request.signal) }));
