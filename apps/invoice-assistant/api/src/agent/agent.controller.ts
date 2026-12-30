import { Body, Controller, Get, Post, Res } from "@nestjs/common";
import { pipeUIMessageStreamToResponse } from "ai";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import type { Response } from "express";
import { AgentService } from "./agent.service.ts";
import { type ChatRequest, chatRequest } from "./schema.ts";

/** The hub's protocol, which the app's own screen speaks as well. */
@Access("agent")
@Controller("agent")
export class AgentController {
  constructor(private readonly agent: AgentService) {}

  @Get()
  about() {
    return this.agent.about();
  }

  @Post("chat")
  chat(@Who() { id }: Identity, @Body({ schema: chatRequest }) body: ChatRequest, @Res() response: Response) {
    const gone = new AbortController();
    response.on("close", () => gone.abort());
    pipeUIMessageStreamToResponse({ response, stream: this.agent.turn(id, body, gone.signal) });
  }
}
