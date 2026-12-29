import { Module } from "@nestjs/common";
import type { Database } from "database";
import { DATABASE } from "../core/tokens.ts";
import { BatchesController } from "./batches.controller.ts";
import { BatchesService } from "./batches.service.ts";
import { openScenarioStore } from "./databaseStore.ts";
import { ScenariosController } from "./scenarios.controller.ts";
import { ScenariosService } from "./scenarios.service.ts";
import { loadSeedScenarios } from "./seed.ts";
import { SCENARIO_STORE } from "./tokens.ts";

@Module({
  // BatchesController comes first: its /scenarios/batches would otherwise be read as the scenario "batches".
  controllers: [BatchesController, ScenariosController],
  providers: [
    BatchesService,
    ScenariosService,
    {
      provide: SCENARIO_STORE,
      useFactory: (database: Database) => openScenarioStore(database, loadSeedScenarios()),
      inject: [DATABASE],
    },
  ],
})
export class ScenariosModule {}
