import { expect, test } from "bun:test";
import type { AddressInfo } from "node:net";
import { networkInterfaces } from "node:os";
import { openApp } from "../testing/app.ts";
import { networkGuard } from "./networkGuard.ts";
import { ENV } from "./tokens.ts";

const PANEL = "http://localhost:5176";
const json = { "Content-Type": "application/json" };
const { app, base } = await openApp();
const { port } = app.getHttpServer().address() as AddressInfo;

const get = (headers: Record<string, string> = {}, path = "config") => fetch(`${base}/${path}`, { headers });
const RULE = { kind: "customer_chat", title: "t", statement: "s", question: "q" };
const post = (headers: Record<string, string>, rule = RULE) =>
  fetch(`${base}/quality/rules`, { method: "POST", headers, body: JSON.stringify(rule) });

test("the hub's server and other local programs are answered", async () => {
  expect((await get()).status).toBe(200);
  expect((await get({ Host: `localhost:${port}` })).status).toBe(200);
  expect((await post(json)).status).toBe(200);
  expect((await post({ "Content-Type": "application/json; charset=utf-8" })).status).toBe(200);
});

test("the panel is answered through its own server", async () => {
  expect((await get({ "Sec-Fetch-Site": "same-origin" })).status).toBe(200);
  for (const origin of [PANEL, "http://127.0.0.1:5176"]) {
    expect((await post({ ...json, Origin: origin, "Sec-Fetch-Site": "same-origin" })).status).toBe(200);
  }
  const empty = await fetch(`${base}/scenarios/none`, { method: "DELETE", headers: { Origin: PANEL, "Content-Length": "0" } });
  expect(empty.status).toBe(404);
});

test("a foreign host is refused on every route", async () => {
  for (const path of ["config", "quality/conversations", "no-such-route"]) {
    for (const host of ["example.com", `example.com:${port}`, "localhost.example.com", "127.0.0.1.example.com"]) {
      expect((await get({ Host: host }, path)).status).toBe(403);
    }
  }
  expect(await (await get({ Host: "example.com", "Accept-Language": "en" })).json()).toEqual({ error: expect.stringContaining("Forbidden") });
});

test("a foreign website is refused", async () => {
  for (const origin of ["https://example.com", "null", "http://localhost:9999", `${PANEL}.example.com`]) {
    expect((await get({ Origin: origin })).status).toBe(403);
    expect((await post({ ...json, Origin: origin })).status).toBe(403);
  }
  for (const site of ["cross-site", "same-site"]) expect((await get({ "Sec-Fetch-Site": site })).status).toBe(403);
});

test("a body must be application/json, up to 20 MB", async () => {
  for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x"]) {
    expect((await post({ "Content-Type": type })).status).toBe(415);
  }
  const long = (length: number) => post(json, { ...RULE, title: "x".repeat(length) });
  const readButTooLong = await long(19_000_000);
  expect(readButTooLong.status).toBe(400);
  expect(await readButTooLong.json()).toEqual({ error: expect.stringContaining("title") });
  expect((await long(21_000_000)).status).toBe(413);
});

test("the API listens only on this computer", async () => {
  expect((app.getHttpServer().address() as AddressInfo).address).toBe("127.0.0.1");
  const lan = Object.values(networkInterfaces()).flat().find((item) => item?.family === "IPv4" && !item.internal);
  if (lan) await expect(fetch(`http://${lan.address}:${port}/api/config`, { signal: AbortSignal.timeout(2000) })).rejects.toThrow();
});

test("the address, hosts and page origins come from the environment", async () => {
  const env = { API_HOST: "0.0.0.0", ALLOWED_HOSTS: "northdesk.internal, 10.0.0.5", ALLOWED_ORIGINS: "https://panel.internal" };
  const other = await openApp(new Map([[ENV, env]]));
  expect((other.app.getHttpServer().address() as AddressInfo).address).toBe("0.0.0.0");
  const status = async (headers: Record<string, string>) => (await fetch(`${other.base}/config`, { headers })).status;
  expect(await status({ Host: "northdesk.internal:3006", Origin: "https://panel.internal" })).toBe(200);
  expect(await status({ Host: "10.0.0.5" })).toBe(200);
  expect(await status({ Host: "localhost" })).toBe(403);
  expect(await status({ Host: "10.0.0.5", Origin: PANEL })).toBe(403);
});

test("the settings may be written with a port, capitals or a slash, and a wrong one stops the start", async () => {
  const other = await openApp(new Map([[ENV, { ALLOWED_HOSTS: "API.Internal:443", ALLOWED_ORIGINS: "https://Panel.internal/" }]]));
  const status = async (headers: Record<string, string>) => (await fetch(`${other.base}/config`, { headers })).status;
  expect(await status({ Host: "api.internal", Origin: "https://panel.internal" })).toBe(200);
  expect(await status({ Host: "API.INTERNAL" })).toBe(200);
  expect(await status({ Host: "api.internal", Origin: "null" })).toBe(403);
  for (const origin of ["panel.internal", "null", "file:///panel"]) expect(() => networkGuard({ ALLOWED_ORIGINS: origin })).toThrow("ALLOWED_ORIGINS");
  expect(() => networkGuard({ ALLOWED_HOSTS: "https://api.internal" })).toThrow("ALLOWED_HOSTS");
});
