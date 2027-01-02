import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import { createAuth } from "auth-client";
import { startTestAuth, type TestAuth } from "auth-client/testing";
import { testDatabase } from "database/testing";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { emptyProject } from "../project";
import { loadProject } from "./service";
import { emptyStore } from "@/testing/store";
import { openParcelDatabase, type ProjectStore, projectStore } from "./store";

const RECT = "326201_1.2010.9/36";
const holder = globalThis as Record<string, unknown>;
const people: Record<string, Record<string, string>> = { nobody: {} };
let login: TestAuth;
beforeAll(async () => {
  login = await startTestAuth({ serviceKey: "key" });
  const auth = createAuth({ url: login.url, serviceKey: () => "key" });
  holder.parcelAuth = auth;
  holder.parcelStore = await emptyStore();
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
  await expect(loadProject(RECT)).rejects.toThrow("nobody owns it");
});

test("the private plots of the computer's owner are listed only for an admin", async () => {
  const listed = async (who: string) => ((await (await call(who, "GET", "state")).json()) as { parcels: { private: boolean }[] }).parcels;
  for (const who of ["guest", "ola"]) expect((await listed(who)).some((p) => p.private)).toBe(false);
  expect((await listed("admin")).length).toBeGreaterThanOrEqual((await listed("ola")).length);
});

test("a page needs an account, and a guest has the editor only in the hub's frame", async () => {
  const go = async (who: string, path: string, host = "127.0.0.1:3020", opens?: string) => {
    const response = await proxy(new NextRequest(`http://${host}${path}`, { headers: { host, ...people[who], ...(opens && { "sec-fetch-dest": opens }) } }));
    return response.headers.get("location") ?? response.headers.get("refresh") ?? response.status;
  };
  const toLogin = (path: string) => `${login.url}/login?to=${encodeURIComponent(`http://127.0.0.1:3020${path}`)}`;
  expect(await go("nobody", "/")).toBe(toLogin("/"));
  expect(await go("guest", "/")).toBe(toLogin("/"));
  expect(await go("guest", "/?embed=1")).toBe(200);
  expect(await go("guest", "/?embed=1", undefined, "iframe")).toBe(200);
  expect([await go("guest", "/?embed=app", undefined, "iframe"), await go("guest", "/?embed=app", undefined, "document"), await go("guest", "/?embed=other", undefined, "iframe")]).toEqual([200, toLogin("/?embed=app"), toLogin("/?embed=other")]);
  expect(await go("guest", "/?embed=1", undefined, "document")).toBe(toLogin("/?embed=1"));
  expect(await go("ola", "/?embed=1", undefined, "document")).toBe(200);
  expect(await go("ola", "/")).toBe(200);
  expect(await go("ola", "/", "localhost:3020")).toBe("0; url=http://127.0.0.1:3020/");
  expect(await go("ola", "/", "evil.example")).toBe(403);
  for (const path of ["/species", "/species?embed=1", "/species/", "/species/x"]) {
    expect([path, await go("nobody", path), await go("guest", path, undefined, "iframe")]).toEqual([path, toLogin(path), toLogin(path)]);
    // An account is signed in already, so the login page would only send it back here.
    expect([path, await go("ola", path), await go("admin", path)]).toEqual([path, "http://127.0.0.1:3020/", 200]);
  }
});

test("only the hub may show the app in a frame, at the address set when the app runs", async () => {
  const before = process.env.HUB_URL;
  const rule = async (path: string, who = "ola") => (await proxy(new NextRequest(`http://127.0.0.1:3020${path}`, { headers: { host: "127.0.0.1:3020", ...people[who] } }))).headers.get("content-security-policy");
  try {
    delete process.env.HUB_URL;
    for (const path of ["/", "/?embed=1", "/api/state"]) expect(await rule(path)).toBe("frame-ancestors http://127.0.0.1:3040");
    expect(await rule("/", "nobody")).toBe("frame-ancestors http://127.0.0.1:3040");
    expect(await rule("/species", "admin")).toBe("frame-ancestors 'none'");
    // The login service reads the same setting, with a slash at the end.
    process.env.HUB_URL = "http://127.0.0.1:4040/";
    expect(await rule("/?embed=1")).toBe("frame-ancestors http://127.0.0.1:4040");
  } finally {
    if (before === undefined) delete process.env.HUB_URL;
    else process.env.HUB_URL = before;
  }
});

const OTHER = "326201_1.4119.16/9";
const saying = (reason: string) => () => ({ ...emptyProject(RECT, null), skillReason: reason });
const reasonOf = async (store: ProjectStore, owner: string, id = RECT) => (await store.get(owner, id))?.skillReason;
const OLA = { id: "ola", role: "user" as const, guests: ["g"] };

test("a guest's project goes to their account, and of two for one plot the newer is shown and neither is lost", async () => {
  const store = await emptyStore();
  await store.change("ola", RECT, saying("starszy"));
  await Bun.sleep(5);
  await store.change("g", RECT, saying("nowszy"));
  // Every request asks for it, so many may come at once.
  await Promise.all([1, 2, 3, 4].map(() => store.adopt(OLA)));
  expect([await reasonOf(store, "ola"), await reasonOf(store, "g")]).toEqual(["nowszy", "starszy"]);
});

test("projects from before the accounts go to an admin only", async () => {
  const store = await emptyStore();
  await store.change("", RECT, saying("dawny"));
  await store.adopt({ id: "ola", role: "user", guests: [] });
  expect(await store.get("ola", RECT)).toBeNull();
  await store.adopt({ id: "boss", role: "admin", guests: [] });
  expect(await reasonOf(store, "boss")).toBe("dawny");
});

test("when nothing is left to hand over, another program that writes does not hold up a request", async () => {
  const url = await testDatabase();
  const [mine, other] = [openParcelDatabase(url), openParcelDatabase(url)];
  try {
    const store = projectStore(mine);
    await store.change("g", RECT, saying("gościa"));
    await store.adopt(OLA);
    await other.together(async (db) => {
      await db.run("UPDATE projects SET updated_at = updated_at");
      expect(await Promise.race([store.adopt(OLA).then(() => "done"), Bun.sleep(2000).then(() => "held up")])).toBe("done");
    }, { lock: ["ola", "g"] });
  } finally {
    await Promise.all([mine.close(), other.close()]);
  }
});

test("changes that come at once are all kept, and one that refuses leaves the project as it was", async () => {
  const store = await emptyStore();
  await Promise.all(Array.from({ length: 20 }, () => store.change("ola", OTHER, (now) => ({ ...(now ?? emptyProject(OTHER, null)), skillReason: `${now?.skillReason ?? ""}x` }))));
  expect(await reasonOf(store, "ola", OTHER)).toBe("x".repeat(20));
  await expect(store.change("ola", OTHER, () => { throw new Error("no"); })).rejects.toThrow("no");
  expect(await reasonOf(store, "ola", OTHER)).toBe("x".repeat(20));
});

test("one owner has a limited number of projects, and looking at a plot does not use it", async () => {
  const before = process.env.MAX_PROJECTS;
  process.env.MAX_PROJECTS = "2";
  try {
    const store = await emptyStore();
    const untouched = emptyProject("c", null);
    await store.change("ola", "a", saying("1"));
    expect(await store.change("ola", "c", () => ({ ...untouched }), untouched)).toEqual(untouched);
    expect(await store.get("ola", "c")).toBeNull();
    await store.change("ola", "b", saying("2"));
    await expect(store.change("ola", "c", saying("3"))).rejects.toThrow("projekty 2 działek");
    await store.change("ola", "a", saying("4"));
    await store.change("jan", "c", saying("5"));
    expect([await reasonOf(store, "ola", "a"), await reasonOf(store, "jan", "c")]).toEqual(["4", "5"]);
  } finally {
    if (before === undefined) delete process.env.MAX_PROJECTS;
    else process.env.MAX_PROJECTS = before;
  }
});
