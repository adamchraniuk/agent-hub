import { createUIMessageStreamResponse } from "ai";
import { chatRequest, chatTurn } from "@/lib/chat/turn";
import { readBody, respond } from "@/lib/server/respond";

/** The last card comes back with each message, with all its texts, and so do the skills. */
const MAX_BODY = 200_000;

export async function POST(request: Request): Promise<Response> {
  let stream: Response | undefined;
  const refusal = await respond(request, "agent", async ({ id }) => {
    const body = await readBody(request, chatRequest, MAX_BODY);
    stream = createUIMessageStreamResponse({ stream: chatTurn(body, request.signal, id) });
    return {};
  });
  return stream ?? refusal;
}
