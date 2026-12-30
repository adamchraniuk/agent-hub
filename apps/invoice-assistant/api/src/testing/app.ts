import "reflect-metadata";
import { afterAll } from "bun:test";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { startTestAuth, type TestPerson } from "auth-client/testing";
import { testDatabase } from "database/testing";
import type { InvoiceList, Office } from "../../../shared/types.ts";
import { AppModule } from "../app.module.ts";
import { configureApp } from "../core/configureApp.ts";
import type { Settings } from "../core/settings.ts";
import { CLOCK, SETTINGS } from "../core/tokens.ts";

export const SCREEN = "http://127.0.0.1:3060";
const closing: (() => Promise<unknown>)[] = [];
afterAll(async () => { for (const close of closing.splice(0)) await close(); });

/** The whole API over HTTP, with an empty database and a login service of its own. */
export async function openInvoices({ today = "2026-11-20" } = {}) {
  const login = await startTestAuth();
  const settings: Settings = { api: new URL("http://127.0.0.1:0"), screen: new URL(SCREEN), auth: login.url, database: await testDatabase() };
  let now = new Date(`${today}T12:00:00Z`);
  const testing = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(SETTINGS).useValue(settings)
    .overrideProvider(CLOCK).useValue(() => now)
    .compile();
  const app = testing.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.listen(0, "127.0.0.1");
  closing.push(() => app.close(), () => login.stop());
  const base = `${await app.getUrl()}/api/`;

  const request = (path: string, headers: Record<string, string> = {}, method = "GET") => fetch(`${base}${path}`, { method, headers });

  /** Somebody with a session, who asks as the screen does. */
  function person(id: string, role: TestPerson["role"] = "user") {
    const session = login.signIn({ id, role });
    async function ask<Body>(path: string, method = "GET"): Promise<Body> {
      const response = await request(path, session, method);
      if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
      return (await response.json()) as Body;
    }
    return {
      session,
      ask,
      status: async (path: string, method = "GET") => (await request(path, session, method)).status,
      office: () => ask<Office>("office"),
      list: (filter: Record<string, string> = {}) => ask<InvoiceList>(`invoices?${new URLSearchParams(filter)}`),
    };
  }

  return { request, person, setToday: (day: string) => { now = new Date(`${day}T12:00:00Z`); } };
}
