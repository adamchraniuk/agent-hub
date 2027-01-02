import { afterAll, beforeAll, expect, jest, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { testDatabase } from "database/testing";
import { startTestAuth, type TestAuth } from "auth-client/testing";
import { NextRequest } from "next/server";
import { startFakeAgents } from "../../testing/fakeAgents";
import { store } from "../../lib/store/db";
import { proxy } from "../../proxy";

/** Who may use each route: the least role, or "owner" for the person whose conversation it is. A new route has to be added here. */
const ROUTES: Record<string, "guest" | "user" | "admin" | "owner" | "owner or admin"> = {
  "GET agents": "user",
  "POST chat": "guest",
  "GET artifacts": "guest",
  "POST artifacts": "guest",
  "POST artifacts/compare": "guest",
  "GET artifacts/[id]": "owner",
  "PATCH artifacts/[id]": "owner",
  "DELETE artifacts/[id]": "owner",
  "POST artifacts/[id]/continue": "owner",
  "GET artifacts/[id]/versions/[version]": "owner",
  "POST budgets": "guest",
  "GET conversations": "guest",
  "DELETE conversations/[id]": "owner",
  "GET conversations/[id]/events": "owner",
  "POST decisions": "owner",
  "GET evals": "admin",
  "GET files": "guest",
  "POST files": "guest",
  "GET graphs/[agentId]": "admin",
  "GET log": "admin",
  "GET monitoring": "admin",
  "GET monitoring/history": "admin",
  "GET runs": "admin",
  "GET runs/[id]": "admin",
  "PATCH runs/[id]": "owner or admin",
  "POST runs/[id]/again": "owner",
  "POST runs/[id]/case": "admin",
  "POST runs/[id]/stop": "owner or admin",
  "GET trails/invoice/[id]": "owner",
  "GET trails/order/[id]": "owner",
  "GET waiting": "guest",
  "GET waiting/[agentId]": "guest",
  "POST waiting/[agentId]/[id]": "guest",
  "POST waiting/later": "guest",
  "GET skills": "user",
  "POST skills": "user",
  "GET skills/[id]": "user",
  "POST skills/[id]": "user",
  "PATCH skills/[id]": "user",
};
const BODIES: Record<string, unknown> = {
  "PATCH artifacts/[id]": { name: "Nie moje" },
  "POST artifacts/[id]/continue": { version: 1 },
  "POST decisions": { conversationId: "c-ola", messageId: "a", approvalId: "x", approved: true },
  "POST waiting/[agentId]/[id]": { fine: "Znam sprawę" },
  "POST waiting/later": { things: [{ kind: "order", id: "x", many: 1 }], until: null },
  "PATCH runs/[id]": { mark: "good" },
  "POST runs/[id]/again": {},
};

const agents = startFakeAgents();
const people: Record<string, Record<string, string>> = { nobody: {} };
let login: TestAuth;
let build: string;
const before = { ...process.env };

beforeAll(async () => {
  login = await startTestAuth({ serviceKey: "test-key" });
  // The store and the login of the hub live as long as the process, so another test file must not have made them earlier.
  Object.assign(globalThis, { hubStore: undefined, hubAuditLog: undefined, hubAuth: undefined, hubTasks: undefined });
  Object.assign(process.env, agents.urls, { AUTH_URL: login.url, AUTH_SERVICE_KEY: "test-key", DATABASE_URL: await testDatabase(), REDIS_URL: "redis://127.0.0.1:1", ROUTER_MODEL: "rules" });
  people.guest = login.signIn({ role: "guest", id: "guest" });
  people.jan = login.signIn({ role: "user", id: "jan" });
  people.ola = login.signIn({ role: "user", id: "ola" });
  people.admin = login.signIn({ role: "admin", id: "boss" });
  await store().ask({ id: "r-ola", conversationId: "c-ola", messageId: "a", agentId: "northdesk", route: null, status: "ok", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [], request: "Papier Oli" }, { id: "q", role: "user", parts: [{ type: "text", text: "Papier Oli" }] }, "Papier Oli", "ola");
  await store().skills.create({ name: "Oli", description: "zawsze", content: "Tajne", note: "" }, { enabled: true, shared: false, agents: ["parcel"] }, { id: "ola", role: "user" });
  build = (await store().artifacts.save({ owner: "ola", agentId: "pc-builder", kind: "pcBuilds", key: "k", name: "Komputer Oli", content: { cards: [] }, conversationId: "c-ola", runId: "r-ola" })).id;
});
afterAll(async () => {
  agents.stop();
  await login.stop();
  for (const name of ["AUTH_URL", "AUTH_SERVICE_KEY", "DATABASE_URL", "REDIS_URL", ...Object.keys(agents.urls)]) if (before[name] === undefined) delete process.env[name]; else process.env[name] = before[name];
  Object.assign(globalThis, { hubStore: undefined, hubAuditLog: undefined, hubAuth: undefined, hubTasks: undefined });
});

async function call(who: string, name: string, { id = name.includes("artifacts/") ? build : name.includes("skills/") ? "oli" : name.includes("conversations/") ? "c-ola" : "r-ola", query = "", body = BODIES[name] }: { id?: string; query?: string; body?: unknown } = {}): Promise<Response> {
  const [method, path] = name.split(" ") as [string, string];
  const route = (await import(`./${path}/route.ts`)) as Record<string, (request: Request, context: object) => Promise<Response>>;
  const headers = { host: "127.0.0.1:3040", ...people[who], ...(method !== "GET" && { "Content-Type": "application/json" }) };
  return route[method]!(new Request(`http://127.0.0.1:3040/api/${path}${query}`, { method, headers, ...(method !== "GET" && method !== "DELETE" && { body: JSON.stringify(body ?? {}) }) }), { params: Promise.resolve({ id, agentId: "hub", version: "1" }) });
}
const statuses = async (name: string) => Object.fromEntries(await Promise.all(["nobody", "guest", "jan", "admin"].map(async (who) => [who, (await call(who, name)).status])));

test("every route of the API is on the list", async () => {
  const found: string[] = [];
  for await (const file of new Bun.Glob("**/route.ts").scan(import.meta.dir)) {
    const route = (await import(`./${file}`)) as object;
    found.push(...Object.keys(route).filter((name) => /^[A-Z]+$/.test(name)).map((method) => `${method} ${file.replace("/route.ts", "")}`));
  }
  expect(found.toSorted()).toEqual(Object.keys(ROUTES).toSorted());
});

for (const [name, needed] of Object.entries(ROUTES)) {
  test(`${name}: ${needed}`, async () => {
    const got = await statuses(name);
    expect(got.nobody).toBe(401);
    if (needed === "admin") expect(got).toMatchObject({ guest: 403, jan: 403 });
    if (needed === "user") expect(got.guest).toBe(403);
    if (needed.startsWith("owner")) expect(got).toMatchObject({ guest: 404, jan: 404 });
    if (needed === "owner") expect(got.admin).toBe(404);
    if (needed !== "owner") expect([401, 403]).not.toContain(got.admin!);
    if (needed === "guest") expect([401, 403]).not.toContain(got.guest!);
  });
}

test("a person sees only their own conversations, runs, skills and artifacts", async () => {
  const read = async (who: string, name: string, options = {}) => (await call(who, name, options)).json();
  expect(await read("ola", "GET conversations")).toHaveLength(1);
  expect(await read("jan", "GET conversations")).toEqual([]);
  expect(await read("admin", "GET conversations")).toEqual([]);
  expect(await read("ola", "GET runs", { query: "?conversation=c-ola" })).toHaveLength(1);
  expect((await call("jan", "GET runs", { query: "?conversation=c-ola" })).status).toBe(404);
  expect((await call("ola", "GET runs", { query: "?fix=1" })).status).toBe(403);
  for (const query of ["?conversation=c-ola&fix=1", "?conversation=c-ola&fix"]) expect((await call("ola", "GET runs", { query })).status).toBe(403);
  expect(await read("ola", "GET artifacts")).toMatchObject([{ name: "Komputer Oli" }]);
  for (const who of ["guest", "jan", "admin"]) expect(await read(who, "GET artifacts")).toEqual([]);
  expect((await call("ola", "GET artifacts/[id]")).status).toBe(200);
  expect(await read("ola", "GET skills")).toHaveLength(1);
  expect(await read("jan", "GET skills")).toEqual([]);
  expect((await call("jan", "GET skills/[id]")).status).toBe(404);
  expect(JSON.stringify(await read("jan", "GET skills/[id]"))).not.toContain("Tajne");
});

test("the server decides who may write in an app, and lists the conversations of one agent", async () => {
  const { APPS } = await import("../../lib/apps");
  const before = APPS.invoices.role;
  const body = { id: "c-app", text: "Czego brakuje?", app: "invoices" };
  const write = async (who: string, sent: object = body) => (await call(who, "POST chat", { body: sent })).status;
  try {
    APPS.invoices.role = "user";
    expect(await write("guest")).toBe(403);
    // Redis is away here, so a message that may be sent gets no further.
    expect([await write("jan"), await write("guest", { ...body, app: undefined })]).toEqual([503, 503]);
  } finally {
    APPS.invoices.role = before;
  }
  expect(await write("guest")).toBe(503);
  expect(await write("jan", { ...body, app: "nowhere" })).toBe(400);
  const list = async (agent: string) => { const response = await call("ola", "GET conversations", { query: `?agent=${agent}` }); return [response.status, response.ok ? ((await response.json()) as object[]).length : 0]; };
  expect([await list("northdesk"), await list("invoices"), await list("nobody")]).toEqual([[200, 1], [200, 0], [400, 0]]);
});

test("the history takes only a known period and time zone", async () => {
  const status = async (query: string) => (await call("admin", "GET monitoring/history", { query })).status;
  for (const query of ["", "?days=1&zone=Europe/Warsaw", "?days=30&zone=UTC"]) expect(await status(query)).toBe(200);
  for (const query of ["?days=2", "?days=1;DROP", "?zone=Nowhere/City", "?zone=%2B25:99"]) expect(await status(query)).toBe(400);
});

test("the log takes only known filters", async () => {
  const status = async (query: string) => (await call("admin", "GET log", { query })).status;
  for (const query of ["", "?event=signed-in&zone=Europe/Warsaw&day=2026-12-29", "?person=ola&before=5"]) expect(await status(query)).toBe(200);
  for (const query of ["?event=other", "?day=yesterday", "?before=-1", "?before=x", "?zone=Nowhere/City"]) expect(await status(query)).toBe(400);
});

test("the owner marks an answer, but the list to fix is for admins", async () => {
  expect((await call("ola", "PATCH runs/[id]", { body: { mark: "bad" } })).status).toBe(200);
  expect((await call("ola", "PATCH runs/[id]", { body: { fixed: true } })).status).toBe(403);
  expect((await call("admin", "PATCH runs/[id]", { body: { fixed: true } })).status).toBe(200);
});

test("pages lead a visitor to a session, and away from what is not for them", async () => {
  const go = async (who: string, path: string, host = "127.0.0.1:3040") => {
    const response = await proxy(new NextRequest(`http://${host}${path}`, { headers: { host, ...people[who] } }));
    return response.headers.get("location") ?? response.headers.get("refresh") ?? response.status;
  };
  const back = (path: string) => encodeURIComponent(`http://127.0.0.1:3040${path}`);
  expect(await go("nobody", "/?c=1")).toBe(`${login.url}/guest?to=${back("/?c=1")}`);
  expect(await go("nobody", "/skills/oli")).toBe(`${login.url}/login?to=${back("/skills/oli")}`);
  expect(await go("guest", "/")).toBe(200);
  expect(await go("guest", "/artifacts")).toBe(200);
  expect(await go("guest", "/runs")).toBe(`${login.url}/login?to=${back("/runs")}`);
  expect(await go("jan", "/skills")).toBe(200);
  for (const path of ["/runs", "/runs/r-ola", "/monitoring", "/log", "/evals", "/graphs", "/agents"]) {
    expect(await go("jan", path)).toBe("http://127.0.0.1:3040/");
    expect(await go("admin", path)).toBe(200);
  }
  expect(await go("admin", "/skills", "localhost:3040")).toBe("0; url=http://127.0.0.1:3040/skills");
  expect(await go("admin", "/", "evil.example")).toBe(403);
});

test("a conversation that is open on a page closes when its owner is blocked", async () => {
  people.zofia = login.signIn({ role: "user", id: "zofia" });
  await store().ask({ id: "r-z", conversationId: "c-z", messageId: "a", agentId: "northdesk", route: null, status: "ok", startedAt: "2026-12-29T10:00:00Z", ms: 1, steps: [], request: "x" }, { id: "q", role: "user", parts: [{ type: "text", text: "x" }] }, "x", "zofia");
  const shared = globalThis as { hubTasks?: unknown };
  const real = shared.hubTasks;
  shared.hubTasks = {
    async *watch(_: string, closed: AbortSignal) {
      yield { type: "state", messages: [], tasks: [] };
      await new Promise((done) => closed.addEventListener("abort", done, { once: true }));
    },
  };
  jest.useFakeTimers();
  try {
    const reader = (await call("zofia", "GET conversations/[id]/events", { id: "c-z" })).body!.getReader();
    expect((await reader.read()).done).toBe(false);
    let closed = false;
    const end = reader.read().then(({ done }) => { closed = done; });
    const pass = async (done: () => boolean) => {
      jest.advanceTimersByTime(31_000);
      for (const end = Bun.nanoseconds() + 3e9; !done() && Bun.nanoseconds() < end; ) await new Promise((next) => setImmediate(next));
    };
    const asked = () => login.asked.filter((path) => path === "/api/identity/token").length;
    const before = asked();
    await pass(() => asked() > before);
    for (let i = 0; i < 200; i++) await new Promise((next) => setImmediate(next));
    expect(closed).toBe(false);
    login.block("zofia");
    await pass(() => closed);
    expect(closed).toBe(true);
    await end;
  } finally {
    jest.useRealTimers();
    shared.hubTasks = real;
  }
});

test("a failure of the login does not show the files of this computer", async () => {
  const shared = globalThis as { hubAuth?: unknown };
  const real = shared.hubAuth;
  const logged = spyOn(console, "error").mockImplementation(() => {});
  shared.hubAuth = { actFor: async () => { throw new Error("ENOENT: /Users/someone/service.key"); } };
  const { actingFor } = await import("../../lib/access");
  await expect(actingFor("ola")).rejects.toThrow(/^Logowanie teraz nie działa\.$/);
  shared.hubAuth = real;
  logged.mockRestore();
  await expect(actingFor("nobody-like-this")).rejects.toThrow("Tego konta już nie ma");
});
