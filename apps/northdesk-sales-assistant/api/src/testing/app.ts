import { type Language } from "language";
import "reflect-metadata";
import { afterAll } from "bun:test";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DiscoveryModule } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import type { LanguageModel } from "ai";
import type { Identity } from "auth-client";
import { createDeps } from "../agent/fixtures.ts";
import { AppModule } from "../app.module.ts";
import { BACKOFFICE } from "../backoffice/tokens.ts";
import type { ChatObserver } from "../chat/observer.ts";
import { CARTRIDGE_HINT, CHAT_OBSERVER } from "../chat/tokens.ts";
import { APP_OPTIONS, configureApp, listen } from "../core/configureApp.ts";
import { AUTH, CHAT_MODEL, CLOCK, ENV, type Env } from "../core/tokens.ts";
import { stored } from "../core/stored.ts";
import type { ResolvedModel } from "../llm.ts";
import { createMemoryQualityStore } from "../quality/store.ts";
import { QUALITY_STORE, RULE_JUDGES } from "../quality/tokens.ts";
import { createMemoryScenarioStore } from "../scenarios/store.ts";
import { SCENARIO_STORE } from "../scenarios/tokens.ts";
import type { AgentDeps } from "../agent/tools.ts";
import type { CartridgeHint } from "../backoffice/compatibility.ts";

/** Most tests are not about who asks: they are done by an admin who works through the hub. */
const STAFF: Identity = { id: "staff", role: "admin", name: "Staff", guests: [], viaHub: true };

export type Overrides = Map<symbol, unknown>;
const opened: NestExpressApplication[] = [];
afterAll(async () => {
  await Promise.all(opened.splice(0).map((app) => app.close()));
});

export const scripted = (model: LanguageModel, spec = "scripted:test"): ResolvedModel => ({ ok: true, model, spec });

/** The whole app over HTTP, with stores in memory: a test must never open the database that people work with. */
export async function openApp(overrides: Overrides = new Map(), real: symbol[] = [], language: Language = "pl") {
  const values: Overrides = new Map<symbol, unknown>([
    [ENV, {}],
    [AUTH, { origin: "http://127.0.0.1:3050", identify: async () => STAFF }],
    [BACKOFFICE, createDeps()],
    [QUALITY_STORE, stored(createMemoryQualityStore())],
    [SCENARIO_STORE, stored(createMemoryScenarioStore([]))],
    [RULE_JUDGES, []],
    ...overrides,
  ]);
  for (const token of real) values.delete(token);
  const builder = Test.createTestingModule({ imports: [AppModule, DiscoveryModule] });
  for (const [token, value] of values) builder.overrideProvider(token).useValue(value);
  const app = (await builder.compile()).createNestApplication<NestExpressApplication>({ ...APP_OPTIONS, logger: false });
  configureApp(app);
  await listen(app, 0);
  opened.push(app);
  const base = `${await app.getUrl()}/api`;

  const request = (method: string, path: string, body?: unknown, signal?: AbortSignal | null, headers?: Record<string, string>) =>
    fetch(`${base}/${path}`, {
      method,
      signal,
      headers: { "accept-language": language, ...(body !== undefined && { "Content-Type": "application/json" }), ...headers },
      ...(body !== undefined && { body: typeof body === "string" ? body : JSON.stringify(body) }),
    });
  async function send<Body = unknown>(method: string, path: string, body?: unknown) {
    const response = await request(method, path, body);
    return { status: response.status, body: (await response.json()) as Body };
  }
  return { app, base, request, send };
}

export type ChatOptions = Partial<ChatObserver> & {
  deps: AgentDeps;
  model?: LanguageModel;
  env?: Env;
  today?: Date;
  cartridgeHint?: CartridgeHint;
  language?: Language;
};

export async function openChatApp({ deps, model, env = {}, today, cartridgeHint, language, ...observer }: ChatOptions) {
  const overrides: Overrides = new Map<symbol, unknown>([
    [BACKOFFICE, deps],
    [ENV, env],
    [CHAT_OBSERVER, { onToolCall: () => {}, onError: () => {}, onConversation: () => {}, ...observer }],
  ]);
  if (model) overrides.set(CHAT_MODEL, scripted(model));
  if (today) overrides.set(CLOCK, () => today);
  if (cartridgeHint) overrides.set(CARTRIDGE_HINT, cartridgeHint);
  const { request } = await openApp(overrides, [], language);
  return (body: unknown, signal?: AbortSignal | null) => request("POST", "chat", body, signal);
}

/** One request to `POST /api/chat`. */
export const postChat = async (body: unknown, options: ChatOptions) => (await openChatApp(options))(body);
