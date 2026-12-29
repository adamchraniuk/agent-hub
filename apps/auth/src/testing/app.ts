import "reflect-metadata";
import { afterAll } from "bun:test";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { testDatabase } from "database/testing";
import { type Accounts, ACCOUNTS } from "../accounts/accounts.ts";
import { AppModule } from "../app.module.ts";
import { configureApp } from "../core/configureApp.ts";
import { type Settings, SETTINGS } from "../core/settings.ts";

export const SERVICE_KEY = "test-service-key";
export const PASSWORD = "a long password";
const opened: NestExpressApplication[] = [];
afterAll(() => Promise.all(opened.splice(0).map((app) => app.close())));

function freePort(): number {
  const probe = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() });
  const port = probe.port!;
  void probe.stop(true);
  return port;
}

/** The whole service over HTTP, with an empty database of its own. */
export async function openService({ signInsPerMinute = 1000, guestsPerMinute = 1000 } = {}) {
  const url = new URL(`http://127.0.0.1:${freePort()}`);
  const settings: Settings = { url, hubUrl: "http://127.0.0.1:3040/", database: await testDatabase(), secret: "a secret for tests, long enough to be one", serviceKey: SERVICE_KEY, signInsPerMinute, guestsPerMinute };
  const app = (await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(SETTINGS).useValue(settings).compile()).createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.listen(Number(url.port), url.hostname);
  opened.push(app);
  const accounts = app.get<Accounts>(ACCOUNTS);

  const request = (path: string, { json, headers, ...init }: RequestInit & { json?: unknown; headers?: Record<string, string> } = {}) =>
    fetch(new URL(path, url), { redirect: "manual", ...init, ...(json !== undefined && { method: init.method ?? "POST", body: JSON.stringify(json) }), headers: { ...(json !== undefined && { "content-type": "application/json", origin: url.origin }), ...headers } });

  const cookieOf = (response: Response) => response.headers.getSetCookie().filter((line) => !/max-age=0/i.test(line)).map((line) => line.split(";")[0]).join("; ");

  return {
    origin: url.origin,
    accounts,
    request,
    cookieOf,
    addPerson: (email: string, role: "user" | "admin" = "user") => accounts.auth.api.createUser({ body: { email, password: PASSWORD, name: email.split("@")[0]!, role } }).then(({ user }) => user.id),
    signIn: async (email: string, cookie?: string) => cookieOf(await request("/api/auth/sign-in/email", { json: { email, password: PASSWORD }, headers: cookie ? { cookie } : {} })),
    guest: async () => cookieOf(await request("/guest")),
  };
}
