import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { AgentDeps } from "../agent/tools.ts";
import { CLOCK, type Clock } from "../core/tokens.ts";
import type { DecisionBody, StockRequestBody } from "./schema.ts";
import { BACKOFFICE } from "./tokens.ts";

@Injectable()
export class BackofficeService {
  constructor(
    @Inject(BACKOFFICE) private readonly stores: Pick<AgentDeps, "inventory" | "orderRequests">,
    @Inject(CLOCK) private readonly now: Clock,
  ) {}

  stock() {
    return this.stores.inventory.list();
  }

  stockRequests() {
    return this.stores.inventory.listRequests();
  }

  requestCount({ sku, reason }: StockRequestBody) {
    if (!this.stores.inventory.get(sku)) throw new NotFoundException(`Not found: product ${sku}`);
    return this.stores.inventory.requestUpdate(sku, reason);
  }

  resolveCount(id: string, countedOnHand: number) {
    const known = this.stockRequests().some((item) => item.id === id.trim().toUpperCase());
    if (!known) throw new NotFoundException(`Not found: stock request ${id}`);
    return this.stores.inventory.resolveRequest(id, countedOnHand);
  }

  orderRequests() {
    return this.stores.orderRequests.list();
  }

  decide(id: string, decision: DecisionBody["decision"]) {
    const result = this.stores.orderRequests.decide(id, decision, this.now());
    if (result.ok) return result.request;
    if (result.reason === "not_found") throw new NotFoundException(`Not found: order request ${id}`);
    throw new ConflictException(`Order request ${id.trim().toUpperCase()} has already been decided`);
  }
}
