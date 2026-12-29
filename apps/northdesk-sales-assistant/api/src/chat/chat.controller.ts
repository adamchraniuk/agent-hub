import { Body, Controller, Post, Res } from "@nestjs/common";
import { pipeUIMessageStreamToResponse } from "ai";
import type { Response } from "express";
import { ChatService } from "./chat.service.ts";
import { type ChatBody, chatBody } from "./schema.ts";

@Controller("chat")
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  /** Nest leaves the response alone because of `@Res()`: the AI SDK writes the answer as the model produces it. */
  @Post()
  async answer(@Body({ schema: chatBody }) body: ChatBody, @Res() response: Response): Promise<void> {
    const gone = new AbortController();
    response.on("close", () => gone.abort());
    const stream = await this.chat.answer(body, gone.signal);
    pipeUIMessageStreamToResponse({ response, stream });
  }
}
