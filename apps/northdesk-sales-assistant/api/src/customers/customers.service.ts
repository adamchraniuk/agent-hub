import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { say } from "language";
import type { CustomerDetail, CustomerRef } from "../../../shared/types.ts";
import type { AgentDeps } from "../agent/tools.ts";
import { fold } from "../backoffice/catalogueText.ts";
import { toCustomerRef } from "../backoffice/identity.ts";
import { BACKOFFICE } from "../backoffice/tokens.ts";

@Injectable()
export class CustomersService {
  constructor(@Inject(BACKOFFICE) private readonly stores: Pick<AgentDeps, "customers" | "orders" | "orderRequests">) {}

  /** Every word has to appear in the company's name or city. */
  list(query = ""): CustomerRef[] {
    const words = fold(query).split(/\s+/).filter(Boolean);
    return this.stores.customers
      .list()
      .map(toCustomerRef)
      .filter(({ company, city }) => {
        const text = fold(`${company} ${city}`);
        return words.every((word) => text.includes(word));
      })
      .sort((a, b) => a.company.localeCompare(b.company, "pl"));
  }

  detail(id: string): CustomerDetail {
    const customer = this.stores.customers.get(id);
    if (!customer) throw new NotFoundException(say(`Nie znaleziono: klient ${id}`, `Not found: customer ${id}`));
    return {
      customer,
      orders: this.stores.orders.recent(customer.id, Number.POSITIVE_INFINITY),
      orderRequests: this.stores.orderRequests
        .list()
        .filter((request) => request.customer.id === customer.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  }
}
