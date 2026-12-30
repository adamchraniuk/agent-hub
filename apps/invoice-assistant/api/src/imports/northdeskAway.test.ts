import { afterAll, expect, test } from "bun:test";
import { openInvoices } from "../testing/app.ts";

let answer: () => Response | Promise<Response> = () => new Response();
const asked: Headers[] = [];
const standIn = Bun.serve({ port: 0, hostname: "127.0.0.1", idleTimeout: 60, fetch: ({ headers }) => { asked.push(headers); return answer(); } });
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

test("a Northdesk that is not running is said to be away", async () => {
  await standIn.stop(true);
  expect((await importing())[0]).toBe(503);
  expect(await admin.imports()).toEqual([]);
});
