import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { say } from "language";
import type { Page, SalesInvoice } from "../../../shared/types.ts";
import type { AgentDeps } from "../agent/tools.ts";
import { CLOCK, type Clock } from "../core/tokens.ts";
import { PAGE_SIZE } from "../core/page.ts";
import { salesInvoice } from "./salesInvoices.ts";
import type { DecisionBody, PageOnly, StockRequestBody } from "./schema.ts";
import { BACKOFFICE } from "./tokens.ts";

@Injectable()
export class BackofficeService {
  constructor(
    @Inject(BACKOFFICE) private readonly stores: Pick<AgentDeps, "inventory" | "orderRequests" | "customers">,
    @Inject(CLOCK) private readonly now: Clock,
  ) {}

  async stock() {
    return (await this.stores.inventory.stock()).list();
  }

  stockRequests() {
    return this.stores.inventory.listRequests();
  }

  async requestCount({ sku, reason }: StockRequestBody) {
    if (!(await this.stores.inventory.stock()).get(sku)) throw new NotFoundException(say(`Nie znaleziono: produkt ${sku}`, `Not found: product ${sku}`));
    return this.stores.inventory.requestUpdate(sku, reason);
  }

  async resolveCount(id: string, countedOnHand: number) {
    const known = (await this.stockRequests()).some((item) => item.id === id.trim().toUpperCase());
    if (!known) throw new NotFoundException(say(`Nie znaleziono: prośba o przeliczenie ${id}`, `Not found: stock request ${id}`));
    return this.stores.inventory.resolveRequest(id, countedOnHand);
  }

  openOrderRequests() {
    return this.stores.orderRequests.open();
  }

  decidedOrderRequests({ after }: PageOnly) {
    return this.stores.orderRequests.decidedPage({ limit: PAGE_SIZE, after });
  }

  async salesInvoices({ after }: PageOnly): Promise<Page<SalesInvoice>> {
    const { items, next } = await this.stores.orderRequests.invoicedPage({ limit: PAGE_SIZE, after });
    const invoices = await Promise.all(
      items.map(async (request) => {
        const customer = await this.stores.customers.get(request.customer.id);
        return customer?.taxId.trim() ? [salesInvoice(request, customer)] : [];
      }),
    );
    return { items: invoices.flat(), ...(next && { next }) };
  }

  async decide(id: string, { decision, version }: DecisionBody) {
    const result = await this.stores.orderRequests.decide(id, decision, this.now(), version);
    if (result.ok) return result.request;
    if (result.reason === "not_found") throw new NotFoundException(say(`Nie znaleziono: prośba o zamówienie ${id}`, `Not found: order request ${id}`));
    const number = id.trim().toUpperCase();
    if (result.reason === "changed") {
      throw new ConflictException(
        say(
          `Klient zmienił prośbę ${number} po jej wczytaniu. Sprawdź ją jeszcze raz i zdecyduj ponownie.`,
          `The customer changed order request ${number} after it was loaded. Check it again and decide again.`,
        ),
      );
    }
    throw new ConflictException(say(`Decyzja w sprawie prośby ${number} już zapadła`, `Order request ${number} has already been decided`));
  }
}
