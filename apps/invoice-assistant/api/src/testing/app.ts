import "reflect-metadata";
import { afterAll } from "bun:test";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import type { ModelCall } from "agent-models";
import { startTestAuth, type TestPerson } from "auth-client/testing";
import { testDatabase } from "database/testing";
import type { CompanyMessage, Import, Imported, InvoiceList, InvoicesCard, Made, MonthReport, Office } from "../../../shared/types.ts";
import { AppModule } from "../app.module.ts";
import { configureApp } from "../core/configureApp.ts";
import type { Settings } from "../core/settings.ts";
import { CLOCK, MODEL, SETTINGS } from "../core/tokens.ts";
import { type Sources, SOURCES } from "../imports/source.ts";
import { type Times, TIMES } from "../imports/worker.ts";

export const SCREEN = "http://127.0.0.1:3060";
export const TEST_KEY = "a1".repeat(32);

type Card = InvoicesCard | MonthReport | CompanyMessage;
interface Answer {
  status: number;
  types: string[];
  text: string;
  card: InvoicesCard | undefined;
  report: MonthReport | undefined;
  message: CompanyMessage | undefined;
  artifact: Omit<Made, "content"> | undefined;
  steps: { title: string; detail?: string; path: string[]; tone?: string; reason?: string }[];
  /** The text as it came, one after another: what became of the files, and then the answer. */
  texts: string[];
  /** What the hub gives back with the next message, or nothing when the answer had no card. */
  last: { last: Card; artifact?: string } | undefined;
  statuses: { text: string }[];
  errors: string[];
}

interface Options {
  today?: string;
  /** Of another opened API, to be a second program on the same data. */
  database?: string;
  sources?: Partial<Sources>;
  times?: Partial<Times>;
  /** Of the original files. */
  originalsKey?: string;
  /** Stands for the language model. Without it the app has none. */
  model?: ModelCall | null;
  /** Starts something that stands at Northdesk's address and uses the same login service. */
  northdesk?: (login: string) => Promise<string>;
  /** What to do with the function that stops it all. A test stops it after the last test of its file. */
  closing?: (close: () => Promise<void>) => void;
}

/** The whole API over HTTP, with an empty database and a login service of its own. Call it at the top of a test file, not in a test, or give `closing`. */
export async function openInvoices({ today = "2026-11-20", database, sources, times, model = null, northdesk, originalsKey = TEST_KEY, closing = afterAll }: Options = {}) {
  const login = await startTestAuth();
  const settings: Settings = { api: new URL("http://127.0.0.1:0"), screen: new URL(SCREEN), northdesk: new URL((await northdesk?.(login.url)) ?? "http://127.0.0.1:1"), model: model ? "test:model" : undefined, auth: login.url, database: database ?? (await testDatabase()), originalsKey };
  let now = new Date(`${today}T12:00:00Z`);
  const building = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(SETTINGS).useValue(settings)
    .overrideProvider(CLOCK).useValue(() => now)
    .overrideProvider(MODEL).useValue(model)
    .overrideProvider(TIMES).useValue({ look: 50, hold: 5000, pause: 10, answer: 15_000, ...times });
  if (sources) building.overrideProvider(SOURCES).useValue(sources);
  const testing = await building.compile();
  const app = testing.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.listen(0, "127.0.0.1");
  closing(async () => { await app.close(); await login.stop(); });
  const base = `${await app.getUrl()}/api/`;

  const request = (path: string, headers: Record<string, string> = {}, method = "GET", body?: BodyInit) => fetch(`${base}${path}`, { method, headers, body });

  /** Somebody with a session, who asks as the screen does. */
  function person(id: string, role: TestPerson["role"] = "user", guests: string[] = []) {
    const session = login.signIn({ id, role, guests });
    async function ask<Body>(path: string, method = "GET", sent?: BodyInit, headers: Record<string, string> = {}): Promise<Body> {
      const response = await request(path, { ...session, ...headers }, method, sent);
      if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
      return (await response.json()) as Body;
    }
    /** The status and the body, also of a refusal. */
    async function send<Body>(path: string, body: unknown, method = "POST"): Promise<[status: number, body: Body & { error?: string }]> {
      const response = await request(path, { ...session, "content-type": "application/json" }, method, JSON.stringify(body));
      return [response.status, (await response.json()) as Body & { error?: string }];
    }
    const imports = async () => (await ask<{ imports: Import[] }>("imports")).imports;
    /** The imports after every job has ended. */
    async function settled(): Promise<Import[]> {
      for (const until = Date.now() + 15_000; Date.now() < until; await Bun.sleep(20)) {
        const all = await imports();
        if (all.every(({ state }) => state !== "waiting" && state !== "reading")) return all;
      }
      throw new Error(`Still at work: ${JSON.stringify(await imports())}`);
    }
    const fromHub = async () => ({ authorization: `Bearer ${await login.sign({ id, role, name: id, guests, viaHub: true })}` });
    /** The message as the hub sends it, which works for this person, or as the screen does. */
    async function chat(text: string, { last = null, viaHub = true, language = "pl", run, ...rest }: { run?: string; last?: Card | null; artifact?: string; viaHub?: boolean; language?: string; skills?: object[]; files?: { id: string; name: string }[] } = {}): Promise<Answer> {
      const headers = viaHub ? await fromHub() : session;
      const response = await request("agent/chat", { ...headers, "content-type": "application/json", "accept-language": language, ...(run && { "x-hub-run": run }) }, "POST", JSON.stringify({ text, last, ...rest }));
      const body = await response.text();
      const chunks = body.split("\n\n").filter((line) => line.startsWith("data: {")).map((line) => JSON.parse(line.slice(6)));
      const of = (type: string) => chunks.filter((chunk) => chunk.type === type);
      const data = (type: string) => of(`data-${type}`).map((chunk) => chunk.data);
      const card = chunks.findLast(({ type }) => ["data-invoices", "data-monthReport", "data-companyMessage"].includes(type));
      const made = card && of("data-artifact").findLast((chunk) => `data-${chunk.data.kind}` === card.type);
      return { texts: of("text-start").map(({ id }) => of("text-delta").filter((chunk) => chunk.id === id).map(({ delta }) => delta).join("")), last: card && { last: card.data, ...(made && { artifact: made.data.key }) }, status: response.status, types: chunks.map(({ type }) => type), text: of("text-delta").map(({ delta }) => delta).join(""), card: data("invoices").at(-1), report: data("monthReport").at(-1), message: data("companyMessage").at(-1), artifact: data("artifact").at(-1), steps: data("step"), statuses: data("status"), errors: of("error").map(({ errorText }) => errorText) };
    }
    return {
      chat,
      /** A file of a message, as the hub passes it on. */
      attach: async (name: string, content: string | Uint8Array<ArrayBuffer>, headers?: Record<string, string>): Promise<[status: number, body: { id: string; name: string; error?: string }]> => {
        const response = await request(`agent/files?name=${encodeURIComponent(name)}`, { ...(headers ?? await fromHub()), "content-type": "application/octet-stream" }, "POST", content);
        return [response.status, { ...((await response.json()) as { id: string; error?: string }), name }];
      },
      /** What the hub reads for this person, or sends with a body. */
      viaHub: async (path: string, body?: unknown): Promise<[status: number, body: unknown]> => {
        const response = body === undefined ? await request(path, await fromHub()) : await request(path, { ...(await fromHub()), "content-type": "application/json", "accept-language": "pl" }, "POST", JSON.stringify(body));
        return [response.status, await response.json()];
      },
      imports,
      settled,
      ksef: () => ask<Imported>("imports/ksef", "POST"),
      northdesk: () => ask<Imported>("imports/northdesk", "POST"),
      add: (name: string, content: string | Uint8Array<ArrayBuffer>) => ask<Imported>(`imports/file?name=${encodeURIComponent(name)}`, "POST", content),
      session,
      address: (path: string) => `${base}${path}`,
      ask,
      send,
      status: async (path: string, method = "GET") => (await request(path, session, method)).status,
      office: () => ask<Office>("office"),
      list: (filter: Record<string, string> = {}) => ask<InvoiceList>(`invoices?${new URLSearchParams(filter)}`),
    };
  }

  return { request, person, database: settings.database!, auth: login.url, stop: () => app.close(), setToday: (day: string) => { now = new Date(`${day}T12:00:00Z`); } };
}
