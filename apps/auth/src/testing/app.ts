import { afterAll } from "bun:test";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { freePort } from "database/testing";
import { PASSWORD, startService } from "./service.ts";

export { PASSWORD, SERVICE_KEY } from "./service.ts";
const opened: NestExpressApplication[] = [];
afterAll(() => Promise.all(opened.splice(0).map((app) => app.close())));

export async function openService(limits: { signInsPerMinute?: number; guestsPerMinute?: number } = {}) {
  const url = new URL(`http://127.0.0.1:${await freePort()}`);
  const { app, accounts, addPerson } = await startService({ url, ...limits });
  opened.push(app);

  const request = (path: string, { json, headers, ...init }: RequestInit & { json?: unknown; headers?: Record<string, string> } = {}) =>
    fetch(new URL(path, url), { redirect: "manual", ...init, ...(json !== undefined && { method: init.method ?? "POST", body: JSON.stringify(json) }), headers: { ...(json !== undefined && { "content-type": "application/json", origin: url.origin }), ...headers } });

  const cookieOf = (response: Response) => response.headers.getSetCookie().filter((line) => !/max-age=0/i.test(line)).map((line) => line.split(";")[0]).join("; ");

  return {
    origin: url.origin,
    accounts,
    request,
    cookieOf,
    addPerson,
    signIn: async (email: string, cookie?: string) => cookieOf(await request("/api/auth/sign-in/email", { json: { email, password: PASSWORD }, headers: cookie ? { cookie } : {} })),
    guest: async () => cookieOf(await request("/guest")),
  };
}
