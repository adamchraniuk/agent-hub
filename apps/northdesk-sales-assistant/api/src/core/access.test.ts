import { afterAll, expect, test } from "bun:test";
import { RequestMethod } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { DiscoveryModule, DiscoveryService, MetadataScanner } from "@nestjs/core";
import { createAuth } from "auth-client";
import { startTestAuth } from "auth-client/testing";
import { openApp } from "../testing/app.ts";
import { AUTH, ENV } from "./tokens.ts";

const login = await startTestAuth({ serviceKey: "key" });
afterAll(() => login.stop());
const auth = createAuth({ url: login.url, serviceKey: () => "key" });
const guest = login.signIn({ role: "guest", id: "g" });
const user = login.signIn({ role: "user", id: "u" });
const admin = login.signIn({ role: "admin", id: "a" });
const { app, request } = await openApp(new Map<symbol, unknown>([[AUTH, auth]]));

const ANYONE = ["GET me"];
const AGENT = ["GET config", "POST chat", "GET agent/order"];

/** Every route of the application, read from Nest itself, so that a new one cannot be forgotten here. */
function routes(): string[] {
  const discovery = app.select(DiscoveryModule).get(DiscoveryService);
  const scanner = new MetadataScanner();
  return discovery.getControllers().flatMap(({ metatype }) => {
    const base = String(Reflect.getMetadata(PATH_METADATA, metatype!) ?? "");
    const methods = (metatype as { prototype: Record<string, () => unknown> }).prototype;
    return scanner.getAllMethodNames(methods).flatMap((name) => {
      const path = Reflect.getMetadata(PATH_METADATA, methods[name]!) as string | undefined;
      if (path === undefined) return [];
      const full = [base, path].map((part) => part.replace(/^\/|\/$/g, "")).filter(Boolean).join("/");
      return [`${RequestMethod[Reflect.getMetadata(METHOD_METADATA, methods[name]!) as number]} ${full}`];
    });
  });
}
const status = async (route: string, headers: Record<string, string> = {}) => {
  const [method, path] = route.split(" ") as [string, string];
  const response = await request(method, path.replaceAll(":id", "none"), method === "GET" ? undefined : {}, undefined, headers);
  await response.body?.cancel();
  return response.status;
};

test("the staff's routes are for admins, and a new route is one of them until it says otherwise", async () => {
  const staff = routes().filter((route) => ![...ANYONE, ...AGENT].includes(route));
  expect(staff.length).toBeGreaterThan(35);
  for (const route of staff) {
    expect([route, await status(route), await status(route, guest), await status(route, user)]).toEqual([route, 401, 403, 403]);
    expect([401, 403]).not.toContain(await status(route, admin));
  }
});

test("the chat is for accounts, and for a guest only through the hub", async () => {
  const throughHub = await auth.actFor("g");
  for (const route of AGENT) {
    expect([await status(route), await status(route, guest)]).toEqual([401, 403]);
    for (const who of [user, admin, throughHub]) expect([401, 403]).not.toContain(await status(route, who));
  }
  expect(await status("GET customers", throughHub)).toBe(403);
});

test("the panel learns who is here and where to sign in", async () => {
  const me = async (headers?: Record<string, string>) => (await request("GET", "me", undefined, undefined, headers)).json();
  expect(await me()).toEqual({ login: login.url, who: null });
  expect(await me(user)).toEqual({ login: login.url, who: { name: "user", role: "user" } });
});

test("without the login service nobody gets in", async () => {
  const gone = await startTestAuth();
  const cookie = gone.signIn({ role: "admin" });
  await gone.stop();
  const closed = await openApp(new Map<symbol, unknown>([[AUTH, createAuth({ url: gone.url })]]));
  expect((await closed.request("GET", "stock", undefined, undefined, cookie)).status).toBe(503);
});

test("the panel's page may use the session, and a page on another port may not", async () => {
  const own = await openApp(new Map<symbol, unknown>([[ENV, { AUTH_URL: login.url }]]), [AUTH]);
  const from = async (origin: string) => (await own.request("GET", "stock", undefined, undefined, { ...admin, origin })).status;
  expect([await from("http://127.0.0.1:5176"), await from("http://127.0.0.1:9999")]).toEqual([200, 403]);
});
