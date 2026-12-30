import { afterAll, expect, test } from "bun:test";
import { openInvoices } from "../testing/app.ts";

let answer: (after: string | null) => Response | Promise<Response> = () => new Response();
const asked: Headers[] = [];
const standIn = Bun.serve({ port: 0, hostname: "127.0.0.1", idleTimeout: 60, fetch: ({ headers, url }) => { asked.push(headers); return answer(new URL(url).searchParams.get("after")); } });
afterAll(() => standIn.stop(true));
const { person, request } = await openInvoices({ northdesk: async () => standIn.url.origin });
const admin = person("ada", "admin");

async function importing(headers: Record<string, string> = {}) {
  const response = await request("imports/northdesk", { ...admin.session, "accept-language": "pl", ...headers }, "POST");
  return [response.status, ((await response.json()) as { error?: string }).error];
}

test("when Northdesk fails, the person reads why and nothing changes", async () => {
  const before = await admin.list();
  const away = "Northdesk nie odpowiada, więc nic nie zostało dodane. Spróbuj za chwilę.";
  const strange = "Northdesk odpowiedział w nieznany sposób, więc nic nie zostało dodane.";
  const cases: [typeof answer, number, string][] = [
    [() => Response.json({ error: "boom" }, { status: 500 }), 503, away],
    [() => Response.json({ error: "no" }, { status: 403 }), 403, "Northdesk nie wpuścił tego konta. Zaloguj się jeszcze raz."],
    [() => new Response("<html>"), 502, strange],
    [() => Response.json({ items: [{ number: "ND/1" }] }), 502, strange],
    [() => Response.redirect("http://127.0.0.1:1/"), 503, away],
  ];
  for (const [given, status, text] of cases) {
    answer = given;
    expect(await importing()).toEqual([status, text]);
  }
  expect(await importing({ "accept-language": "en" })).toEqual([503, "Northdesk does not answer, so nothing was added. Try again in a moment."]);
  expect(await admin.imports()).toEqual([]);
  expect(await admin.list()).toEqual(before);
});

test("Northdesk is asked as the person, without the address of the page that asks", async () => {
  answer = () => Response.json({ items: [] });
  expect(await importing({ origin: "http://127.0.0.1:3060" })).toEqual([201, undefined]);
  expect(asked.at(-1)!.get("cookie")).toBe(admin.session.cookie);
  expect(asked.at(-1)!.get("origin")).toBeNull();
});

const invoiceOf = (at: number) => {
  const sums = { net: 10, vat: 2.3, gross: 12.3 };
  return {
    requestId: `OR-${at}`, number: `ND/2026/11/${at}`, issuedOn: "2026-11-10", dueOn: "2026-11-24",
    seller: { name: "Northdesk", taxId: "0052601817", address: "" }, buyer: { name: "Kawiarnia Pod Żaglem", taxId: "0076018957", address: "" },
    lines: [{ name: "Papier", unit: "ryza", quantity: 1, unitPrice: 10, vatRate: 0.23, ...sums }], ...sums,
  };
};
/** As Northdesk answers: the newest first, and a page may have fewer than 50, because receipts are left out. */
const paged = (pages: number, broken?: number) => {
  answer = (after) => {
    const page = Number(after ?? 0);
    if (page === broken) return Response.json({ error: "boom" }, { status: 500 });
    return Response.json({ items: [invoiceOf(page * 2), invoiceOf(page * 2 + 1)], ...(page + 1 < pages && { next: String(page + 1) }) });
  };
};

test("the older orders come too, page by page, up to a limit, and a page that fails brings nothing", async () => {
  const gita = person("gita", "admin");
  paged(3, 2);
  expect((await request("imports/northdesk", gita.session, "POST")).status).toBe(503);
  expect(await gita.imports()).toEqual([]);
  paged(3);
  expect((await gita.northdesk()).fresh).toBe(6);
  expect((await gita.settled()).map(({ name, state }) => [name, state])).toEqual([0, 1, 2, 3, 4, 5].map((at) => [`ND-2026-11-${at}.json`, "done"]));
  asked.length = 0;
  paged(1000);
  expect((await gita.northdesk()).fresh).toBe(0);
  expect(asked).toHaveLength(3);
});

test("a Northdesk that is not running is said to be away", async () => {
  await standIn.stop(true);
  expect((await importing())[0]).toBe(503);
  expect(await admin.imports()).toEqual([]);
});
