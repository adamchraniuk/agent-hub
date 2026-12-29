import { Module } from "@nestjs/common";
import { ENV, type Env } from "../core/tokens.ts";
import { BatchesController } from "./batches.controller.ts";
import { BatchesService } from "./batches.service.ts";
import { ScenariosController } from "./scenarios.controller.ts";
import { ScenariosService } from "./scenarios.service.ts";
import { loadSeedScenarios } from "./seed.ts";
import { createSqliteScenarioStore, scenariosDbPath } from "./sqliteStore.ts";
import { SCENARIO_STORE } from "./tokens.ts";

@Module({
  // BatchesController comes first: its /scenarios/batches would otherwise be read as the scenario "batches".
  controllers: [BatchesController, ScenariosController],
  providers: [
    BatchesService,
    ScenariosService,
    {
      provide: SCENARIO_STORE,
      useFactory: (env: Env) => createSqliteScenarioStore(scenariosDbPath(env), loadSeedScenarios()),
      inject: [ENV],
    },
  ],
})
export class ScenariosModule {}
