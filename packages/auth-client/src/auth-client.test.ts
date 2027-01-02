import { afterAll, beforeAll, expect, test } from "bun:test";
import { AccessRefused, AuthUnavailable, createAuth, fromThisApp } from "./index";
import { startTestAuth, type TestAuth } from "./testing";

let service: TestAuth;
beforeAll(async () => { service = await startTestAuth({ serviceKey: "key" }); });
afterAll(() => service.stop());
const auth = (serviceKey?: () => string) => createAuth({ url: service.url, serviceKey });

test("a session says who it is, and is asked about once", async () => {
  const headers = new Headers({ ...service.signIn({ role: "user", id: "u1", guests: ["g1"] }), origin: "http://127.0.0.1:3040", host: "127.0.0.1:3040" });
  const client = auth();
  service.asked.length = 0;
  expect(await client.identify(headers)).toEqual({ id: "u1", role: "user", name: "user", guests: ["g1"], viaHub: false });
  await client.identify(headers);
  expect(service.asked.filter((path) => path === "/api/identity/token")).toHaveLength(1);
});

test("nobody without a session, with an unknown one, or from a page of another address", async () => {
  const session = service.signIn({ role: "admin" });
  expect(await auth().identify(new Headers())).toBeNull();
  expect(await auth().identify(new Headers({ cookie: "agent-hub.session_token=made-up" }))).toBeNull();
  for (const origin of ["https://evil.example", "http://localhost:3040", "http://127.0.0.1:5176", "http://127.0.0.1", "null"]) expect(await auth().identify(new Headers({ ...session, origin, host: "127.0.0.1:3040" }))).toBeNull();
  const panel = createAuth({ url: service.url, origins: ["http://127.0.0.1:5176"] });
  expect((await panel.identify(new Headers({ ...session, origin: "http://127.0.0.1:5176", host: "127.0.0.1:3006" })))?.role).toBe("admin");
});

test("a token of another service, for another audience, expired, changed or not from the hub is not accepted", async () => {
  const person = { id: "a", role: "admin" as const, name: "a", guests: [], viaHub: true };
  const other = await startTestAuth();
  const good = await service.sign(person);
  const [head, , signature] = good.split(".");
  const forged = `${head}.${btoa(JSON.stringify({ kind: "identity", via: "hub", sub: "x", role: "admin", iss: service.url, aud: "agent-hub" })).replaceAll("=", "")}.${signature}`;
  const read = (token: string) => auth().identify(new Headers({ authorization: `Bearer ${token}` }));
  expect((await read(good))?.role).toBe("admin");
  for (const token of [await other.sign(person), await service.sign(person, "-1m"), await service.sign({ ...person, viaHub: false }), forged, "nonsense"]) expect(await read(token)).toBeNull();
  await other.stop();
});

test("the hub acts for a person only with its key", async () => {
  service.signIn({ role: "guest", id: "g9" });
  const headers = new Headers(await auth(() => "key").actFor("g9"));
  expect(await auth().identify(headers)).toMatchObject({ id: "g9", role: "guest", viaHub: true });
  await expect(auth(() => "wrong").actFor("g9")).rejects.toThrow(AuthUnavailable);
  await expect(auth(() => "key").actFor("nobody")).rejects.toThrow("Tego konta");
  await expect(auth().actFor("g9")).rejects.toThrow("no service key");
});

test("a service that is down is a failure, not a missing session", async () => {
  const gone = await startTestAuth();
  const cookie = gone.signIn({ role: "user" });
  const token = await gone.sign({ id: "u", role: "user", name: "", guests: [], viaHub: false });
  await gone.stop();
  const client = createAuth({ url: gone.url });
  await expect(client.identify(new Headers(cookie))).rejects.toThrow(AuthUnavailable);
  await expect(client.identify(new Headers({ authorization: `Bearer ${token}` }))).rejects.toThrow(AuthUnavailable);
});

test("keys that the service cannot give are a failure too, and nobody is signed out because of it", async () => {
  const failing = await startTestAuth();
  const headers = new Headers(failing.signIn({ role: "user", id: "u2" }));
  for (const answer of [{ status: 500, body: "{}" }, { status: 200, body: "<html>" }, { status: 200, body: "{}" }]) {
    const client = createAuth({ url: failing.url });
    failing.breakKeys(answer);
    await expect(client.identify(headers)).rejects.toThrow(AuthUnavailable);
    failing.breakKeys();
    expect(await client.identify(headers)).toMatchObject({ id: "u2" });
  }
  await failing.stop();
});

test("pages move to the host that has the cookie", () => {
  const client = auth();
  expect(client.canonical("http://localhost:3040/skills?a=1")).toBe("http://127.0.0.1:3040/skills?a=1");
  expect(client.canonical("http://127.0.0.1:3040/")).toBeNull();
  expect(client.loginUrl("http://127.0.0.1:3040/skills")).toBe(`${service.url}/login?to=http%3A%2F%2F127.0.0.1%3A3040%2Fskills`);
});

test("a refusal is known also when it comes from another copy of this code", async () => {
  const path = "./auth.ts?copy";
  const other = (await import(path)) as typeof import("./auth");
  expect(other.AccessRefused).not.toBe(AccessRefused);
  const refused = await other.createAuth({ url: service.url }).require(new Headers(), "user").catch((error: unknown) => error);
  expect(refused instanceof AccessRefused).toBe(true);
  expect(refused instanceof AuthUnavailable).toBe(false);
  expect(new other.AuthUnavailable() instanceof AuthUnavailable).toBe(true);
  expect(new Error("x") instanceof AccessRefused).toBe(false);
});

test("an app hears only itself and the pages that it names", () => {
  const from = (origin: string, origins?: string[], site = "same-origin") => fromThisApp(new Headers({ host: "127.0.0.1:3070", origin, "sec-fetch-site": site }), origins);
  const screen = "http://127.0.0.1:3060";
  expect([from("http://127.0.0.1:3070"), from(screen), from(screen, [screen])]).toEqual([true, false, true]);
  expect([from(screen, [screen], "same-site"), from("http://127.0.0.1:3030", [screen])]).toEqual([false, false]);
});
