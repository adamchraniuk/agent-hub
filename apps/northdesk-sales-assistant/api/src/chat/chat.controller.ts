import { PlaceRefused } from "agent-models/places";
import { Body, Controller, HttpException, Post, Res } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import { pipeUIMessageStreamToResponse } from "ai";
import type { Response } from "express";
import { say } from "language";
import { asUsage } from "model-usage";
import { places } from "../core/places.ts";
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
    const leave = enter(who.id);
    const end = () => {
      gone.abort();
      leave();
    };
    response.on("close", end);
    // Whoever left while the session was checked closes nothing any more.
    if (response.destroyed) return end();
    await asUsage({ purpose: "answer" }, async () => {
      const stream = await this.chat.answer({ ...body, skills: who.viaHub ? body.skills : [] }, who, gone.signal);
      pipeUIMessageStreamToResponse({ response, stream });
    });
  }
}

/** The customer keeps the place until the answer has ended, so an answer that has started is never refused half-way. */
function enter(id: string): () => void {
  try {
    return places.enter(id);
  } catch (error) {
    if (!(error instanceof PlaceRefused)) throw error;
    const message = error.reason === "person"
      ? say("Asystent pisze już dla Ciebie odpowiedź. Poczekaj, aż skończy.", "The assistant is already writing an answer for you. Wait until it is done.")
      : say("Z asystenta korzysta teraz wiele osób. Spróbuj ponownie za chwilę.", "Many people are using the assistant now. Try again in a moment.");
    throw new HttpException(message, 429);
  }
}
