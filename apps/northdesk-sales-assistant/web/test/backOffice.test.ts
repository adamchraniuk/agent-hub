import { afterEach, expect, test } from "bun:test";
import type { OrderRequest } from "../../shared/types.ts";
import { backOffice, decideOrderRequest, refreshBackOffice } from "../src/backOffice.ts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test("a decision names the version on the card, and a request that changed since is loaded again", async () => {
  let saved = { id: "OR-AAAAAA", status: "open", total: 10 } as OrderRequest;
  const sent: unknown[] = [];
  globalThis.fetch = (async (path: string, init?: RequestInit) => {
    if (path.endsWith("/decide")) {
      sent.push(JSON.parse(String(init?.body)));
      return Response.json({ error: "Klient zmienił prośbę" }, { status: 409 });
    }
    return Response.json(path.endsWith("/order-requests") ? [saved] : path.endsWith("/decided") ? { items: [] } : []);
  }) as typeof fetch;

  await refreshBackOffice();
  const card = backOffice.orderRequests[0]!;
  saved = { ...saved, total: 99, version: 1 };
  expect(await decideOrderRequest(card, "accepted")).toBe(false);
  expect(backOffice.error).toBe("Klient zmienił prośbę");
  expect(JSON.parse(JSON.stringify(backOffice.orderRequests))).toMatchObject([{ total: 99, version: 1 }]);
  await decideOrderRequest(backOffice.orderRequests[0]!, "rejected");
  expect(sent).toEqual([{ decision: "accepted", version: 0 }, { decision: "rejected", version: 1 }]);
});
