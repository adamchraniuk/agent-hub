import { Controller, Get, Inject, NotFoundException, Param } from "@nestjs/common";
import { Access } from "auth-client/nest";
import { say } from "language";
import type { FlowGraph } from "../../../shared/types.ts";
import { type AgentDeps, createTools, TOOL_APPROVAL } from "../agent/tools.ts";
import { BACKOFFICE } from "../backoffice/tokens.ts";
import type { QualityStore } from "../quality/store.ts";
import { QUALITY_STORE } from "../quality/tokens.ts";
import { buildFlowGraph } from "./graph.ts";
import { replayConversation } from "./replay.ts";

@Access("admin")
@Controller("flow")
export class FlowController {
  constructor(
    @Inject(BACKOFFICE) private readonly backoffice: AgentDeps,
    @Inject(QUALITY_STORE) private readonly quality: QualityStore,
  ) {}

  @Get()
  graph(): FlowGraph {
    return buildFlowGraph(createTools(this.backoffice), TOOL_APPROVAL);
  }

  @Get("conversations/:id")
  async replay(@Param("id") id: string) {
    const conversation = await this.quality.getConversation(id);
    if (!conversation) throw new NotFoundException(say(`Nie znaleziono: rozmowa ${id}`, `Not found: conversation ${id}`));
    return replayConversation(conversation);
  }
}
