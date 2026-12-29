import { Module } from "@nestjs/common";
import type { Database } from "database";
import { DATABASE, ENV, type Env } from "../core/tokens.ts";
import { QUALITY } from "../data.ts";
import { RULE_RUNS_DIR } from "../eval/rulesStore.ts";
import { openQualityStore } from "./databaseStore.ts";
import { QualityController } from "./quality.controller.ts";
import { QualityService } from "./quality.service.ts";
import { createRuleJudges } from "./ruleJudge.ts";
import { JUDGE_RUNS_DIR, QUALITY_STORE, RULE_JUDGES } from "./tokens.ts";

@Module({
  controllers: [QualityController],
  providers: [
    QualityService,
    {
      provide: QUALITY_STORE,
      useFactory: (database: Database) => openQualityStore(database, QUALITY),
      inject: [DATABASE],
    },
    {
      provide: RULE_JUDGES,
      useFactory: (env: Env) =>
        createRuleJudges(env, (failure) => console.warn(`rule judge gave no answer: ${failure.questionId} (${failure.reason})`)),
      inject: [ENV],
    },
    { provide: JUDGE_RUNS_DIR, useValue: RULE_RUNS_DIR },
  ],
  exports: [QUALITY_STORE],
})
export class QualityModule {}
