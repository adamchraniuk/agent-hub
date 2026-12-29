import { Body, Controller, Post, Res } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import { pipeUIMessageStreamToResponse } from "ai";
import type { Response } from "express";
import { ChatService } from "./chat.service.ts";
import { type ChatBody, chatBody } from "./schema.ts";

@Access("agent")
@Controller("chat")
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  /** Skills come only from the hub, which knows whose they are. Nest leaves the response alone because of `@Res()`: the AI SDK writes the answer as the model produces it. */
  @Post()
  async answer(@Body({ schema: chatBody }) body: ChatBody, @Who() who: Identity, @Res() response: Response): Promise<void> {
    const gone = new AbortController();
    response.on("close", () => gone.abort());
    const stream = await this.chat.answer({ ...body, skills: who.viaHub ? body.skills : [] }, who, gone.signal);
    pipeUIMessageStreamToResponse({ response, stream });
  }
}
