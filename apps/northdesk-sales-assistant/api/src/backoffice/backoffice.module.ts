import { Module } from "@nestjs/common";
import type { Database } from "database";
import type { AgentDeps } from "../agent/tools.ts";
import { DATABASE } from "../core/tokens.ts";
import { CUSTOMERS, ORDER_ARCHIVE, ORDERS, PRODUCTS, STOCK, SUBSTITUTES, SUPPLY } from "../data.ts";
import { BackofficeController } from "./backoffice.controller.ts";
import { BackofficeService } from "./backoffice.service.ts";
import { openBackofficeStore } from "./databaseStore.ts";
import { createMemoryOrders, createMemorySupply } from "./memory.ts";
import { OrderStateController } from "./orderState.controller.ts";
import { createMemoryPurchasePatterns } from "./patterns.ts";
import { BACKOFFICE } from "./tokens.ts";

// Accounts created in the chat, order requests and stock recounts outlive a restart; the rest is reseeded from data/.
async function openBackoffice(database: Database): Promise<AgentDeps> {
  return {
    ...(await openBackofficeStore(database, { customers: CUSTOMERS, products: PRODUCTS, stock: STOCK })),
    orders: createMemoryOrders(ORDERS),
    patterns: createMemoryPurchasePatterns([...ORDERS, ...ORDER_ARCHIVE]),
    supply: createMemorySupply(SUPPLY, SUBSTITUTES),
  };
}

@Module({
  controllers: [BackofficeController, OrderStateController],
  providers: [BackofficeService, { provide: BACKOFFICE, useFactory: openBackoffice, inject: [DATABASE] }],
  exports: [BACKOFFICE],
})
export class BackofficeModule {}
