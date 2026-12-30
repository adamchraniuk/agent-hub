import { Body, Controller, Get, Post, Query, Req, Res } from "@nestjs/common";
import { pipeUIMessageStreamToResponse } from "ai";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import type { Request, Response } from "express";
import { asUsage, fromRequest } from "model-usage";
import { AgentService } from "./agent.service.ts";
import { type ChatRequest, chatRequest, type ResultQuery, resultQuery } from "./schema.ts";

/** The hub's protocol, which the app's own screen speaks as well. */
@Access("agent")
@Controller("agent")
export class AgentController {
  constructor(private readonly agent: AgentService) {}

  @Get()
  about() {
    return this.agent.about();
  }

  @Get("artifact")
  artifact(@Who() { id }: Identity, @Query({ schema: resultQuery }) { kind, key }: ResultQuery) {
    return this.agent.result(id, kind, key);
  }

  @Post("chat")
  chat(@Who() who: Identity, @Body({ schema: chatRequest }) body: ChatRequest, @Req() request: Request, @Res() response: Response) {
    const gone = new AbortController();
    response.on("close", () => gone.abort());
    const work = fromRequest(who, { get: (name) => request.header(name) ?? null });
    pipeUIMessageStreamToResponse({ response, stream: asUsage(work, () => this.agent.turn(who.id, body, gone.signal)) });
  }
}
