import { Module } from "@nestjs/common";
import type { AgentDeps } from "../agent/tools.ts";
import { ENV, type Env } from "../core/tokens.ts";
import { CUSTOMERS, ORDER_ARCHIVE, ORDERS, PRODUCTS, STOCK, SUBSTITUTES, SUPPLY } from "../data.ts";
import { BackofficeController } from "./backoffice.controller.ts";
import { BackofficeService } from "./backoffice.service.ts";
import { createMemoryInventory, createMemoryOrders, createMemorySupply } from "./memory.ts";
import { createMemoryPurchasePatterns } from "./patterns.ts";
import { createSqliteBackoffice, DEFAULT_BACKOFFICE_DB_PATH } from "./sqliteStore.ts";
import { BACKOFFICE } from "./tokens.ts";

// Accounts created in the chat, order requests and stock recounts outlive a restart; the rest is reseeded from data/.
function openBackoffice(env: Env): AgentDeps {
  const stored = createSqliteBackoffice(env.BACKOFFICE_DB_PATH || DEFAULT_BACKOFFICE_DB_PATH, CUSTOMERS);
  return {
    inventory: createMemoryInventory(PRODUCTS, STOCK, undefined, {
      saved: stored.stockRequests.load(),
      onChange: stored.stockRequests.save,
    }),
    customers: stored.customers,
    orders: createMemoryOrders(ORDERS),
    patterns: createMemoryPurchasePatterns([...ORDERS, ...ORDER_ARCHIVE]),
    supply: createMemorySupply(SUPPLY, SUBSTITUTES),
    orderRequests: stored.orderRequests,
  };
}

@Module({
  controllers: [BackofficeController],
  providers: [BackofficeService, { provide: BACKOFFICE, useFactory: openBackoffice, inject: [ENV] }],
  exports: [BACKOFFICE],
})
export class BackofficeModule {}
