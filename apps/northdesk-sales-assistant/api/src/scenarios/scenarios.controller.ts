import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { Access } from "auth-client/nest";
import { BodyLimitMb } from "../core/body.interceptor.ts";
import { ScenariosService } from "./scenarios.service.ts";
import {
  type RunBody,
  runAllBody,
  runBody,
  scenarioDraft,
  scenarioPatch,
  type SuggestBody,
  suggestBody,
  type TranscriptImport,
  transcriptImport,
} from "./schema.ts";
import type { ScenarioDraft, ScenarioPatch } from "./types.ts";

@Access("admin")
@Controller("scenarios")
export class ScenariosController {
  constructor(private readonly scenarios: ScenariosService) {}

  @Get()
  list() {
    return this.scenarios.list();
  }

  @Post()
  create(@Body({ schema: scenarioDraft }) draft: ScenarioDraft) {
    return this.scenarios.create(draft);
  }

  // The fixed paths have to stay above ":id", which matches any word.
  @Get("config")
  config() {
    return this.scenarios.config();
  }

  @Post("suggest-expectations")
  @HttpCode(200)
  suggestExpectations(@Body({ schema: suggestBody }) body: SuggestBody) {
    return this.scenarios.suggestExpectations(body);
  }

  @Post("run-all")
  @HttpCode(200)
  runAll(@Body({ schema: runAllBody }) _body: unknown) {
    return this.scenarios.runAll();
  }

  @Get(":id")
  detail(@Param("id") id: string) {
    return this.scenarios.detail(id);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body({ schema: scenarioPatch }) patch: ScenarioPatch) {
    return this.scenarios.update(id, patch);
  }

  // The panel sends its edits with POST.
  @Post(":id")
  @HttpCode(200)
  updateFromPanel(@Param("id") id: string, @Body({ schema: scenarioPatch }) patch: ScenarioPatch) {
    return this.scenarios.update(id, patch);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.scenarios.remove(id);
  }

  @Post(":id/run")
  @HttpCode(200)
  run(@Param("id") id: string, @Body({ schema: runBody }) { mode }: RunBody) {
    return mode === "tools" ? this.scenarios.runTools(id) : this.scenarios.runModel(id);
  }

  @Post(":id/runs")
  @HttpCode(200)
  @BodyLimitMb(20)
  importTranscript(@Param("id") id: string, @Body({ schema: transcriptImport }) transcript: TranscriptImport) {
    return this.scenarios.importTranscript(id, transcript);
  }
}
