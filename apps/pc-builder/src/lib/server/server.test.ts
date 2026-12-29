import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { createAuth } from "auth-client";
import { startTestAuth } from "auth-client/testing";
import { NextRequest } from "next/server";
import { allowed, proxy } from "@/proxy";
import { ProviderFailure } from "../agent/model";
import { readBody, respond } from "./respond";
import { gated } from "./service";

const holder = globalThis as Record<string, unknown>;
const post = (body: string, type = "application/json") => new Request("http://127.0.0.1/api", { method: "POST", headers: { "content-type": type }, body });

describe("who may call", () => {
  const h = (over: Record<string, string>) => new Headers({ host: "127.0.0.1:3030", ...over });
  test("the app itself", () => {
    expect(allowed(h({}))).toBe(true);
    expect(allowed(h({ origin: "http://127.0.0.1:3030", "sec-fetch-site": "same-origin" }))).toBe(true);
  });
  test("not another host, website or port", () => {
    for (const over of [{ host: "evil.example" }, { host: "127.0.0.1.evil.example" }, { host: "192.168.0.10:3030" }, { origin: "https://evil.example" }, { origin: "http://127.0.0.1:9999" }, { origin: "null" }, { "sec-fetch-site": "cross-site" }])
      expect(allowed(h(over as unknown as Record<string, string>))).toBe(false);
  });
});

test("only small JSON in the agreed shape is read", async () => {
  const schema = z.strictObject({ a: z.string() });
  expect(await readBody(post('{"a":"x"}'), schema)).toEqual({ a: "x" });
  for (const bad of [post('{"a":"x"}', "text/plain"), post("{"), post('{"a":1}'), post('{"a":"x","b":1}'), post(JSON.stringify({ a: "x".repeat(30_000) }))])
    await expect(readBody(bad, schema)).rejects.toThrow();
});

test("an unexpected error shows nothing about its cause", async () => {
  const log = console.error;
  const lines: unknown[][] = [];
  holder.pcAuth = { require: async () => ({}) };
  const request = new Request("http://127.0.0.1/api");
  console.error = (...args) => lines.push(args);
  const response = await respond(request, "user", async () => { throw new Error("/Users/someone/secret key=abc"); });
  console.error = log;
  expect(response.status).toBe(500);
  expect(JSON.stringify([await response.json(), lines])).not.toContain("secret");
  expect((await respond(request, "user", async () => { throw new ProviderFailure("Znany komunikat", { cause: new Error("secret") }); })).status).toBe(502);
  delete holder.pcAuth;
});

test("at most two model calls run at a time, and a failed call frees its place", async () => {
  let now = 0;
  let most = 0;
  const call = gated(async ({ prompt }) => {
    most = Math.max(most, ++now);
    await Bun.sleep(5);
    now--;
    if (prompt === "bad") throw new Error("x");
    return prompt as never;
  });
  const ask = (prompt: string) => call({ system: "", prompt, schema: z.any() });
  const results = await Promise.allSettled(["a", "bad", "b", "c", "d"].map(ask));
  expect(most).toBe(2);
  expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected", "fulfilled", "fulfilled", "fulfilled"]);
});

test("every route needs an account, and a guest gets to the agent only through the hub", async () => {
  const login = await startTestAuth({ serviceKey: "key" });
  const auth = createAuth({ url: login.url, serviceKey: () => "key" });
  holder.pcAuth = auth;
  const guest = login.signIn({ role: "guest", id: "g" });
  const user = login.signIn({ role: "user" });
  const inHub = await auth.actFor("g");
  let routes = 0;
  for await (const file of new Bun.Glob("**/route.ts").scan(join(import.meta.dir, "../../app/api"))) {
    const route = (await import(`../../app/api/${file}`)) as Record<string, (request: Request) => Promise<Response>>;
    for (const method of Object.keys(route).filter((key) => /^[A-Z]+$/.test(key))) {
      routes++;
      const status = async (headers: Record<string, string>) => (await route[method]!(new Request("http://127.0.0.1:3030/x", { method, headers }))).status;
      expect([file, await status({}), await status(guest)]).toEqual([file, 401, 403]);
      expect([401, 403]).not.toContain(await status(user));
      expect([file, (await status(inHub)) === 403]).toEqual([file, !file.startsWith("agent/")]);
    }
  }
  expect(routes).toBe(6);
  const go = async (headers: Record<string, string>) => {
    const response = await proxy(new NextRequest("http://127.0.0.1:3030/", { headers: { host: "127.0.0.1:3030", ...headers } }));
    return response.headers.get("location")?.split("?")[0] ?? response.status;
  };
  expect([await go({}), await go(guest), await go(user)]).toEqual([`${login.url}/login`, `${login.url}/login`, 200]);
  delete holder.pcAuth;
  await login.stop();
});
