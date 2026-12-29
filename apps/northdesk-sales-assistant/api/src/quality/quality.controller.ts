import { Body, Controller, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { Access } from "auth-client/nest";
import { QualityService } from "./quality.service.ts";
import {
  type ConversationsQuery,
  conversationsQuery,
  type CreateBody,
  createBody,
  type EvaluateBody,
  evaluateBody,
  type LabelBody,
  labelBody,
  type MarkBody,
  markBody,
  suggestBody,
  type UpdateBody,
  updateBody,
} from "./schema.ts";

@Access("admin")
@Controller("quality")
export class QualityController {
  constructor(private readonly quality: QualityService) {}

  @Get("config")
  config() {
    return this.quality.config();
  }

  @Get("rules")
  rules() {
    return this.quality.rules();
  }

  @Post("rules")
  @HttpCode(200)
  createRule(@Body({ schema: createBody }) body: CreateBody) {
    return this.quality.createRule(body);
  }

  @Post("rules/:id")
  @HttpCode(200)
  updateRule(@Param("id") id: string, @Body({ schema: updateBody }) body: UpdateBody) {
    return this.quality.updateRule(id, body);
  }

  @Post("rules/:id/discard")
  @HttpCode(200)
  discardRule(@Param("id") id: string) {
    return this.quality.discardRule(id);
  }

  @Get("conversations")
  conversations(@Query({ schema: conversationsQuery }) query: ConversationsQuery) {
    return this.quality.conversations(query);
  }

  @Get("conversations/:id")
  conversation(@Param("id") id: string) {
    return this.quality.conversation(id);
  }

  @Post("conversations/:id/evaluate")
  @HttpCode(200)
  evaluate(@Param("id") id: string, @Body({ schema: evaluateBody }) body: EvaluateBody) {
    return this.quality.evaluate(id, body.provider);
  }

  @Post("conversations/:id/labels")
  @HttpCode(200)
  label(@Param("id") id: string, @Body({ schema: labelBody }) body: LabelBody) {
    return this.quality.label(id, body);
  }

  @Post("conversations/:id/mark")
  @HttpCode(200)
  mark(@Param("id") id: string, @Body({ schema: markBody }) body: MarkBody) {
    return this.quality.mark(id, body);
  }

  @Post("suggestions")
  @HttpCode(200)
  suggestRules(@Body({ schema: suggestBody }) _body: unknown) {
    return this.quality.suggestRules();
  }

  @Get("runs")
  judgeRuns() {
    return this.quality.judgeRuns();
  }

  @Get("agreement")
  agreement() {
    return this.quality.agreement();
  }
}
