import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { say } from "language";
import type { CustomerDetail, CustomerRef } from "../../../shared/types.ts";
import type { AgentDeps } from "../agent/tools.ts";
import { fold } from "../backoffice/catalogueText.ts";
import { toCustomerRef } from "../backoffice/identity.ts";
import { PAGE_SIZE } from "../core/page.ts";
import { BACKOFFICE } from "../backoffice/tokens.ts";

const MAX_LISTED = 100;
const polish = new Intl.Collator("pl");

@Injectable()
export class CustomersService {
  constructor(@Inject(BACKOFFICE) private readonly stores: Pick<AgentDeps, "customers" | "orders" | "orderRequests">) {}

  /** Every word has to appear in the company's name or city. At most `MAX_LISTED`; a longer query finds the rest. */
  async list(query = ""): Promise<CustomerRef[]> {
    const words = fold(query).split(/\s+/).filter(Boolean);
    return (await this.stores.customers.list())
      .map(toCustomerRef)
      .filter(({ company, city }) => {
        const text = fold(`${company} ${city}`);
        return words.every((word) => text.includes(word));
      })
      .sort((a, b) => polish.compare(a.company, b.company))
      .slice(0, MAX_LISTED);
  }

  async detail(id: string, after?: string): Promise<CustomerDetail> {
    const customer = await this.stores.customers.get(id);
    if (!customer) throw new NotFoundException(say(`Nie znaleziono: klient ${id}`, `Not found: customer ${id}`));
    const requests = await this.stores.orderRequests.pageOfCustomer(customer.id, { limit: PAGE_SIZE, after });
    return {
      customer,
      orders: this.stores.orders.recent(customer.id, Number.POSITIVE_INFINITY),
      orderRequests: requests.items,
      ...(requests.next && { nextRequests: requests.next }),
    };
  }
}
