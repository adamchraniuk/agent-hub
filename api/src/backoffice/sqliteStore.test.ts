import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { PRODUCTS, STOCK } from "../data.ts";
import { createMemoryInventory } from "./memory.ts";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Customer } from "../../../shared/types.ts";
import { countingBytes, CUSTOMERS } from "../agent/fixtures.ts";
import { createSqliteBackoffice, type BackofficeSnapshot } from "./sqliteStore.ts";
import type { OrderRequestDraft } from "./types.ts";

const NEW_CUSTOMER: Omit<Customer, "id"> = {
  company: "Lipowa Studio",
  taxId: "5261040828",
  city: "Kraków",
  contact: { name: "Jan Nowak", email: "jan.nowak@example.com", phone: "" },
  customerSince: "2026-12-15",
  createdFromChat: "2026-12-15T09:30:00.000Z",
};

function draft(customer: Customer): OrderRequestDraft {
  return {
    customer: { id: customer.id, company: customer.company, city: customer.city },
    contact: { name: customer.contact.name, email: customer.contact.email },
    verification: "new_customer",
    delivery: { recipient: customer.contact.name, street: "ul. Lipowa 12/3", postalCode: "15-001", city: "Białystok" },
    lines: [
      { sku: "PAP-A3-080", name: "Copy paper A3 80 g, white", namePl: "Papier ksero A3 80 g, biały", unitPl: "ryza (500 ark.)", quantity: 2, unitPrice: 38.9, fromStock: 2, toOrder: 0 },
    ],
    total: 77.8,
    totalGross: 95.69,
    expectedDate: "2026-12-15",
    deliveryDate: "2026-12-16",
  };
}

function withDatabase(run: (path: string) => void) {
  const folder = mkdtempSync(join(tmpdir(), "backoffice-test-"));
  try {
    run(join(folder, "state", "backoffice.sqlite"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test("accounts created in the chat and order requests survive a reopen; seed accounts are not stored", () => {
  withDatabase((path) => {
    const first = createSqliteBackoffice(path, CUSTOMERS, countingBytes());
    const second = createSqliteBackoffice(path, CUSTOMERS, countingBytes());
    let created: Customer;
    try {
      created = first.customers.add(NEW_CUSTOMER);
      expect(created.id).toBe("CUS-0004");
      expect(second.customers.search("lipowa", 5).map((customer) => customer.id)).toEqual(["CUS-0004"]);
      const request = second.orderRequests.add(draft(created), new Date("2026-12-15T09:30:00Z"));
      first.orderRequests.add(draft(CUSTOMERS[0]!), new Date("2026-12-15T09:31:00Z"));
      expect(first.orderRequests.decide(request.id, "accepted", new Date("2026-12-15T10:00:00Z")).ok).toBe(true);
    } finally {
      second.close();
      first.close();
    }

    expect(statSync(path).mode & 0o777).toBe(0o600);
    const reopened = createSqliteBackoffice(path, CUSTOMERS, countingBytes());
    try {
      expect(reopened.customers.get("CUS-0004")).toEqual(created);
      expect(reopened.customers.list()).toHaveLength(CUSTOMERS.length + 1);
      expect(reopened.orderRequests.list().map((request) => [request.customer.id, request.status, request.verification])).toEqual([
        ["CUS-0004", "accepted", "new_customer"],
        ["CUS-0001", "open", "new_customer"],
      ]);
      expect(reopened.customers.add({ ...NEW_CUSTOMER, taxId: "1111111111" }).id).toBe("CUS-0005");
    } finally {
      reopened.close();
    }

    const database = new Database(path, { readonly: true });
    try {
      const row = database.query<{ snapshot: string }, []>("SELECT snapshot FROM backoffice_state WHERE id = 1").get();
      const snapshot: BackofficeSnapshot = JSON.parse(row?.snapshot ?? "{}");
      expect(snapshot.customers.map((customer) => customer.id)).toEqual(["CUS-0004", "CUS-0005"]);
      expect(snapshot.orderRequests).toHaveLength(2);
    } finally {
      database.close();
    }
  });
});

test("seed accounts come from the data on every start, so a fix there reaches a saved database", () => {
  withDatabase((path) => {
    const first = createSqliteBackoffice(path, CUSTOMERS);
    first.customers.add(NEW_CUSTOMER);
    first.close();

    const renamed = CUSTOMERS.map((customer) => (customer.id === "CUS-0001" ? { ...customer, city: "Sopot" } : customer));
    const reopened = createSqliteBackoffice(path, renamed);
    try {
      expect(reopened.customers.get("CUS-0001")?.city).toBe("Sopot");
      expect(reopened.customers.get("CUS-0004")?.company).toBe("Lipowa Studio");
    } finally {
      reopened.close();
    }

    const clashing = [...CUSTOMERS, { ...CUSTOMERS[0]!, id: "CUS-0004", taxId: "2222222222" }];
    expect(() => createSqliteBackoffice(path, clashing)).toThrow("Two customers have the id CUS-0004");
  });
});

test("an in-memory database starts from the seed alone", () => {
  const store = createSqliteBackoffice(":memory:", CUSTOMERS, countingBytes());
  try {
    expect(store.customers.list()).toEqual(CUSTOMERS);
    expect(store.orderRequests.list()).toEqual([]);
    const request = store.orderRequests.add(draft(CUSTOMERS[2]!), new Date("2026-12-15T09:30:00Z"));
    expect(request.id).toBe("OR-AAAAAA");
    expect(store.orderRequests.cancel("or-aaaaaa", new Date("2026-12-15T09:40:00Z"))).toMatchObject({ ok: true, request: { status: "cancelled" } });
    expect(store.orderRequests.get(request.id)?.status).toBe("cancelled");
  } finally {
    store.close();
  }
});

test("a stock recount survives a restart, next to accounts and order requests, until the seed has a newer count", () => {
  withDatabase((path) => {
    const now = () => new Date("2026-12-16T09:00:00Z");
    const open = () => {
      const store = createSqliteBackoffice(path, CUSTOMERS);
      const inventory = (stock = STOCK) =>
        createMemoryInventory(PRODUCTS, stock, now, { saved: store.stockRequests.load(), onChange: store.stockRequests.save });
      return { store, inventory };
    };
    const first = open();
    const counted = first.inventory();
    const request = counted.requestUpdate("DSK-PCH-30", "Różnica na półce");
    counted.resolveRequest(request.id, 7);
    first.store.customers.add(NEW_CUSTOMER);
    first.store.close();

    const { store, inventory } = open();
    try {
      expect(inventory().get("DSK-PCH-30")).toMatchObject({ onHand: 7, lastCountedAt: "2026-12-16" });
      expect(inventory().listRequests()).toMatchObject([{ id: request.id, status: "resolved" }]);
      expect(store.customers.get("CUS-0004")?.company).toBe("Lipowa Studio");
      const newer = STOCK.map((record) => (record.sku === "DSK-PCH-30" ? { ...record, onHand: 90, lastCountedAt: "2026-12-20" } : record));
      expect(inventory(newer).get("DSK-PCH-30")?.onHand).toBe(90);
    } finally {
      store.close();
    }
  });
});
