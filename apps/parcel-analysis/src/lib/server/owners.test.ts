import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createAuth } from "auth-client";
import { startTestAuth, type TestAuth } from "auth-client/testing";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { emptyProject } from "../project";
import { loadProject } from "./service";
import { sqliteStore } from "./store";

const RECT = "206101_1.0013.366/46";
const holder = globalThis as Record<string, unknown>;
const people: Record<string, Record<string, string>> = { nobody: {} };
let login: TestAuth;
beforeAll(async () => {
  login = await startTestAuth({ serviceKey: "key" });
  const auth = createAuth({ url: login.url, serviceKey: () => "key" });
  holder.parcelAuth = auth;
  holder.parcelStore = sqliteStore(":memory:");
  people.guest = login.signIn({ role: "guest", id: "g" });
  people.ola = login.signIn({ role: "user", id: "ola" });
  people.jan = login.signIn({ role: "user", id: "jan" });
  people.admin = login.signIn({ role: "admin", id: "boss" });
  people.guestInHub = await auth.actFor("g");
});
afterAll(async () => {
  delete holder.parcelAuth;
  delete holder.parcelStore;
  await login.stop();
});

async function call(who: string, method: string, path: string, body?: unknown): Promise<Response> {
  const [name, query = ""] = path.split("?");
  const route = (await import(`../../app/api/${name}/route.ts`)) as Record<string, (request: Request) => Promise<Response>>;
  return route[method]!(new Request(`http://127.0.0.1:3020/api/${name}?${query}`, { method, headers: { ...people[who], host: "127.0.0.1:3020", ...(body !== undefined && { "content-type": "application/json" }) }, ...(body !== undefined && { body: JSON.stringify(body) }) }));
}

test("no route answers somebody without a session", async () => {
  let routes = 0;
  for await (const file of new Bun.Glob("**/route.ts").scan(join(import.meta.dir, "../../app/api"))) {
    const name = file.replace("/route.ts", "");
    for (const method of Object.keys((await import(`../../app/api/${file}`)) as object).filter((key) => /^[A-Z]+$/.test(key))) {
      routes++;
      expect([method, name, (await call("nobody", method, name, method === "GET" ? undefined : {})).status]).toEqual([method, name, 401]);
    }
  }
  expect(routes).toBeGreaterThan(14);
});

test("a guest talks to the agent only through the hub", async () => {
  expect((await call("guest", "GET", "agent")).status).toBe(403);
  expect((await call("guest", "POST", "agent/chat", { text: "x" })).status).toBe(403);
  expect((await call("guestInHub", "GET", "agent")).status).toBe(200);
  expect((await call("ola", "GET", "agent")).status).toBe(200);
});

test("two people work on one plot without seeing or changing each other's project", async () => {
  const reason = async (who: string) => ((await (await call(who, "GET", `parcel?id=${encodeURIComponent(RECT)}`)).json()) as { project: { skillReason: string } }).project.skillReason;
  const empty = await reason("ola");
  await call("ola", "PUT", "project", { id: RECT, patch: { skillReason: "Oli" } });
  expect(await reason("jan")).toBe(empty);
  await call("jan", "PUT", "project", { id: RECT, patch: { skillReason: "Jana" } });
  expect([await reason("ola"), await reason("jan"), await reason("admin")]).toEqual(["Oli", "Jana", empty]);
  expect(() => loadProject(RECT)).toThrow("nobody owns it");
});

test("the private plots of the computer's owner are listed only for an admin", async () => {
  const listed = async (who: string) => ((await (await call(who, "GET", "state")).json()) as { parcels: { private: boolean }[] }).parcels;
  for (const who of ["guest", "ola"]) expect((await listed(who)).some((p) => p.private)).toBe(false);
  expect((await listed("admin")).length).toBeGreaterThanOrEqual((await listed("ola")).length);
});

test("a page needs an account, and a guest has the editor only in the hub's frame", async () => {
  const go = async (who: string, path: string, host = "127.0.0.1:3020") => {
    const response = await proxy(new NextRequest(`http://${host}${path}`, { headers: { host, ...people[who] } }));
    return response.headers.get("location") ?? response.status;
  };
  const toLogin = (path: string) => `${login.url}/login?to=${encodeURIComponent(`http://127.0.0.1:3020${path}`)}`;
  expect(await go("nobody", "/")).toBe(toLogin("/"));
  expect(await go("guest", "/")).toBe(toLogin("/"));
  expect(await go("guest", "/?embed=1")).toBe(200);
  expect(await go("ola", "/")).toBe(200);
  expect(await go("ola", "/", "localhost:3020")).toBe("http://127.0.0.1:3020/");
  expect(await go("ola", "/", "evil.example")).toBe(403);
});

const project = (reason: string) => ({ ...emptyProject(RECT, null), skillReason: reason });

test("a guest's project goes to their account, and of two for one plot the newer is shown and neither is lost", async () => {
  const store = sqliteStore(":memory:");
  store.put("ola", project("starszy"));
  await Bun.sleep(5);
  store.put("g", project("nowszy"));
  const ola = { id: "ola", role: "user" as const, guests: ["g"] };
  store.adopt(ola);
  store.adopt(ola);
  expect([store.get("ola", RECT)?.skillReason, store.get("g", RECT)?.skillReason]).toEqual(["nowszy", "starszy"]);
});

test("projects from before the accounts go to an admin only", () => {
  const folder = mkdtempSync(join(tmpdir(), "parcel-"));
  const path = join(folder, "projects.sqlite");
  const old = new DatabaseSync(path);
  old.exec("CREATE TABLE projects (parcel_id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL)");
  old.prepare("INSERT INTO projects VALUES (?, ?, ?)").run(RECT, JSON.stringify(project("dawny")), "2026-12-01T00:00:00Z");
  old.close();
  sqliteStore(path);
  const store = sqliteStore(path);
  store.adopt({ id: "ola", role: "user", guests: [] });
  expect(store.get("ola", RECT)).toBeNull();
  store.adopt({ id: "boss", role: "admin", guests: [] });
  expect(store.get("boss", RECT)?.skillReason).toBe("dawny");
  rmSync(folder, { recursive: true, force: true });
});

test("when nothing is left to hand over, another program that writes does not hold up a request", () => {
  const folder = mkdtempSync(join(tmpdir(), "parcel-"));
  const path = join(folder, "projects.sqlite");
  const store = sqliteStore(path);
  store.put("ola", project("Oli"));
  store.put("g", project("gościa"));
  const ola = { id: "ola", role: "user" as const, guests: ["g"] };
  store.adopt(ola);
  const other = new DatabaseSync(path);
  other.exec("BEGIN IMMEDIATE");
  expect(() => store.adopt(ola)).not.toThrow();
  other.exec("ROLLBACK");
  other.close();
  rmSync(folder, { recursive: true, force: true });
});
