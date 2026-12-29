import { Controller, Get, Inject } from "@nestjs/common";
import { Access } from "auth-client/nest";
import type { AppConfig } from "../../../shared/types.ts";
import { acceptsSkills } from "../agent/agent.ts";
import type { ResolvedModel } from "../llm.ts";
import { CHAT_MODEL, ENV, type Env } from "./tokens.ts";

@Access("agent")
@Controller("config")
export class ConfigController {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(CHAT_MODEL) private readonly model: ResolvedModel,
  ) {}

  @Get()
  config(): AppConfig {
    return { chatAvailable: this.model.ok, acceptsSkills: acceptsSkills(this.env) };
  }
}
