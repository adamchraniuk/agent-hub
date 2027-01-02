import { type Database, json, type Queries } from "database";
import type { Customer, OrderRequest, Product, StockRecord, StockRequest } from "../../../shared/types.ts";
import { hold } from "../core/database.ts";
import { inTurn } from "../core/inTurn.ts";
import { newestFirst, type PageQuery, placeOf } from "../core/page.ts";
import { byCreation, byDecision, createMemoryCustomers, createMemoryInventory, createMemoryOrderRequests, type RandomBytes } from "./memory.ts";
import { alreadySent } from "./orderRequests.ts";
import type { CustomerBook, Customers, Desk, Inventory, OpeningAccount, OrderRequestBook, OrderRequests } from "./types.ts";

type Row<Data> = { data: Data };

const key = (id: string) => id.trim().toUpperCase();
const records = async <Data>(db: Queries, sql: string, values?: unknown[]) => (await db.all<Row<Data>>(sql, values)).map((row) => row.data);

// Seed accounts always come from data/customers.json, so a fix there reaches a database saved earlier;
// only the accounts created in the chat are stored.
function customersIn(db: Queries, seed: Customer[]) {
  const list = async () => [...structuredClone(seed), ...(await records<Customer>(db, "SELECT data FROM customers ORDER BY number"))];
  const book = async () => createMemoryCustomers(await list());
  const seeded = createMemoryCustomers(seed);
  return {
    book,
    get: async (id: string) => seeded.get(id) ?? (await records<Customer>(db, "SELECT data FROM customers WHERE id = $1", [key(id)]))[0],
    list,
    search: async (...args: Parameters<CustomerBook["search"]>) => (await book()).search(...args),
  };
}

/** Without `sentBy`, which only its own question reads. */
const REQUEST = "data - 'sentBy' AS data";

function orderRequestsIn(db: Queries) {
  /** `at`: the column or expression that orders the list. */
  const page = async (at: string, where: string, { limit, after }: PageQuery, values: unknown[] = []) => {
    const start = after === undefined ? undefined : placeOf(after);
    return records<OrderRequest>(
      db,
      `SELECT ${REQUEST} FROM order_requests WHERE ${where} AND ($1::text IS NULL OR (${at}, id COLLATE "C") < ($1, $2)) ORDER BY ${at} DESC, id COLLATE "C" DESC LIMIT $3`,
      [start?.at, start?.id, limit + 1, ...values],
    );
  };
  return {
    list: () => records<OrderRequest>(db, `SELECT ${REQUEST} FROM order_requests ORDER BY number`),
    ofCustomer: (id: string) => records<OrderRequest>(db, `SELECT ${REQUEST} FROM order_requests WHERE customer_id = $1 ORDER BY number`, [key(id)]),
    open: (customerId?: string) =>
      customerId === undefined
        ? records<OrderRequest>(db, `SELECT ${REQUEST} FROM order_requests WHERE status = 'open' ORDER BY number`)
        : records<OrderRequest>(db, `SELECT ${REQUEST} FROM order_requests WHERE status = 'open' AND customer_id = $1 ORDER BY number`, [key(customerId)]),
    decidedPage: async (query: PageQuery) => newestFirst(await page("decided_at", "status <> 'open'", query), byDecision, query),
    invoicedPage: async (query: PageQuery) =>
      newestFirst(await page("decided_at", "status = 'accepted' AND data->'receipt' IS DISTINCT FROM 'true'", query), byDecision, query),
    pageOfCustomer: async (id: string, query: PageQuery) =>
      newestFirst(await page(`(data->>'createdAt') COLLATE "C"`, "customer_id = $4", query, [key(id)]), byCreation, query),
    get: async (id: string) => (await records<OrderRequest>(db, `SELECT ${REQUEST} FROM order_requests WHERE id = $1`, [key(id)]))[0],
    sentBy: async (id: string) => (await db.one<{ sentBy: string | null }>(`SELECT data->>'sentBy' AS "sentBy" FROM order_requests WHERE id = $1`, [key(id)]))?.sentBy ?? undefined,
  };
}

/** Everything here runs inside one transaction. Whoever takes both locks takes the accounts first. */
function deskIn(tx: Queries, seed: Customer[], randomBytes?: RandomBytes): Desk {
  const accounts = customersIn(tx, seed);
  const requests = orderRequestsIn(tx);

  const add: OrderRequests["add"] = async (draft, createdAt, sentBy) => {
    for (;;) {
      const request = createMemoryOrderRequests(randomBytes).add(draft, createdAt);
      if (await tx.run("INSERT INTO order_requests (data) VALUES ($1) ON CONFLICT (id) DO NOTHING", [json({ ...request, sentBy })])) return request;
    }
  };

  async function change(id: string, apply: (book: OrderRequestBook) => ReturnType<OrderRequestBook["decide"]>) {
    const found = await records<OrderRequest>(tx, `SELECT ${REQUEST} FROM order_requests WHERE id = $1 FOR UPDATE`, [key(id)]);
    const result = apply(createMemoryOrderRequests(undefined, found));
    if (result.ok) await tx.run("UPDATE order_requests SET data = jsonb_strip_nulls(jsonb_build_object('sentBy', data->'sentBy')) || $2 WHERE id = $1", [result.request.id, json(result.request)]);
    return result;
  }

  return {
    customers: {
      get: accounts.get,
      list: accounts.list,
      search: accounts.search,
      async add(customer) {
        await hold(tx, "accounts");
        const highest = await records<Customer>(tx, "SELECT data FROM customers ORDER BY length(id) DESC, id DESC LIMIT 1");
        const created = createMemoryCustomers([...seed, ...highest]).add(customer);
        await tx.run("INSERT INTO customers (data) VALUES ($1)", [json(created)]);
        return created;
      },
    },
    orderRequests: {
      ...requests,
      add,
      async send(draft, createdAt, second, sentBy) {
        await hold(tx, `requests of ${key(draft.customer.id)}`);
        return alreadySent(await requests.ofCustomer(draft.customer.id), draft, second) ?? { request: await add(draft, createdAt, sentBy) };
      },
      decide: (id, decision, decidedAt, seen) => change(id, (book) => book.decide(id, decision, decidedAt, seen)),
      cancel: (id, cancelledAt) => change(id, (book) => book.cancel(id, cancelledAt)),
      amend: (id, amendment, amendedAt) => change(id, (book) => book.amend(id, amendment, amendedAt)),
    },
  };
}

export type BackofficeSeed = { customers: Customer[]; products: Product[]; stock: StockRecord[] };
export type BackofficeOptions = { randomBytes?: RandomBytes; today?: () => Date };
export type BackofficeStore = { inventory: Inventory; customers: Customers; orderRequests: OrderRequests; openingAccount: OpeningAccount };

export async function openBackofficeStore(db: Database, seed: BackofficeSeed, { randomBytes, today }: BackofficeOptions = {}): Promise<BackofficeStore> {
  const accounts = customersIn(db, seed.customers);
  // Fails at start, not in the middle of a chat, when a saved account's id is now taken by the seed.
  await accounts.book();

  const inTransaction = <Result>(work: (desk: Desk) => Promise<Result>, lock?: string) =>
    db.together(async (tx) => {
      if (lock) await hold(tx, lock);
      return work(deskIn(tx, seed.customers, randomBytes));
    });
  // The database keeps the programs apart. Within one, waiting here leaves the connections to the other customers.
  const oneByOne = inTurn();
  const counted = (saved: StockRequest[]) => createMemoryInventory(seed.products, seed.stock, today, saved);
  const allRecounts = (on: Queries) => records<StockRequest>(on, "SELECT data FROM stock_requests ORDER BY number");
  const recount = (apply: (inventory: ReturnType<typeof counted>) => StockRequest) =>
    db.together(async (tx) => {
      const request = apply(counted(await allRecounts(tx)));
      await tx.run("INSERT INTO stock_requests (data) VALUES ($1) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data", [json(request)]);
      return request;
    }, { lock: "stock requests" });

  return {
    customers: {
      get: accounts.get,
      list: accounts.list,
      search: accounts.search,
      add: (customer) => inTransaction((desk) => desk.customers.add(customer)),
    },
    orderRequests: {
      ...orderRequestsIn(db),
      add: (...args) => inTransaction((desk) => desk.orderRequests.add(...args)),
      send: (...args) => inTransaction((desk) => desk.orderRequests.send(...args)),
      decide: (...args) => inTransaction((desk) => desk.orderRequests.decide(...args)),
      cancel: (...args) => inTransaction((desk) => desk.orderRequests.cancel(...args)),
      amend: (...args) => inTransaction((desk) => desk.orderRequests.amend(...args)),
    },
    openingAccount: (work) => oneByOne(() => inTransaction(work, "accounts")),
    inventory: {
      products: seed.products,
      stock: async () =>
        counted(await records<StockRequest>(db, "SELECT DISTINCT ON (sku) data FROM stock_requests WHERE status = 'resolved' ORDER BY sku, number DESC")),
      listRequests: () => allRecounts(db),
      requestUpdate: (sku, reason) => recount((inventory) => inventory.requestUpdate(sku, reason)),
      resolveRequest: (id, countedOnHand) => recount((inventory) => inventory.resolveRequest(id, countedOnHand)),
    },
  };
}
