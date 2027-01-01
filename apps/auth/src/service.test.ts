import { expect, test } from "bun:test";
import { createAuth } from "auth-client";
import { testDatabase } from "database/testing";
import { openAccounts } from "./accounts/accounts.ts";
import { makeAdmin } from "./accounts/makeAdmin.ts";
import { openService, PASSWORD, SERVICE_KEY } from "./testing/app.ts";

const service = await openService();
const { request, signIn, guest, addPerson, accounts } = service;
const client = () => createAuth({ url: service.origin, serviceKey: () => SERVICE_KEY });
const who = (cookie: string) => client().identify(new Headers({ cookie }));

test("each person gets the role of their account in a token that an app can check", async () => {
  const id = await addPerson("ola@example.com");
  await addPerson("boss@example.com", "admin");
  expect(await who(await signIn("ola@example.com"))).toEqual({ id, role: "user", name: "ola", guests: [], viaHub: false });
  expect(await who(await signIn("boss@example.com"))).toMatchObject({ role: "admin" });
  expect(await who(await guest())).toMatchObject({ role: "guest", name: "Gość" });
  expect(await who("agent-hub.session_token=made-up")).toBeNull();
});

test("a guest goes back where they came from, keeps their session, and only to this computer", async () => {
  const back = (to: string, cookie = "") => request(`/guest?to=${encodeURIComponent(to)}`, { headers: { cookie } });
  const first = await back("http://127.0.0.1:3040/?c=1");
  expect(first.status).toBe(303);
  expect(first.headers.get("location")).toBe("http://127.0.0.1:3040/?c=1");
  const cookie = service.cookieOf(first);
  expect(first.headers.getSetCookie()[0]).toMatch(/HttpOnly/i);
  expect(first.headers.getSetCookie()[0]).toMatch(/SameSite=Lax/i);
  expect(first.headers.getSetCookie()[0]).toMatch(/Max-Age=2592000/i);
  expect((await back("http://127.0.0.1:3040/", cookie)).headers.getSetCookie()).toEqual([]);
  for (const to of ["https://evil.example/", "//evil.example", "javascript:alert(1)", "http://127.0.0.1@evil.example/", "http://a:b@127.0.0.1/"]) {
    expect((await back(to, cookie)).headers.get("location")).toBe("http://127.0.0.1:3040/");
  }
});

test("signing in takes over what the guest made, also for work that began before", async () => {
  const id = await addPerson("ewa@example.com");
  const cookie = await guest();
  const before = (await who(cookie))!;
  const signedIn = await signIn("ewa@example.com", cookie);
  expect(await who(signedIn)).toMatchObject({ id, role: "user", guests: [before.id] });
  expect(await who(cookie)).toBeNull();
  expect(await client().identify(new Headers(await client().actFor(before.id)))).toMatchObject({ id, role: "user", viaHub: true });
});

test("nobody registers alone, takes a role, or uses the closed addresses", async () => {
  const post = async (path: string, json: unknown, cookie = "") => (await request(`/api/auth/${path}`, { json, headers: { cookie } })).status;
  expect(await post("sign-up/email", { email: "new@example.com", password: PASSWORD, name: "New" })).toBe(400);
  await addPerson("jan@example.com");
  const jan = await signIn("jan@example.com");
  for (const cookie of ["", jan, await guest()]) {
    expect([401, 403]).toContain(await post("admin/create-user", { email: "x@example.com", password: PASSWORD, name: "X", role: "admin" }, cookie));
  }
  const visitor = await guest();
  for (const body of [{ role: "admin" }, { isAnonymous: true }, { name: "Boss" }]) for (const cookie of [jan, visitor]) for (const path of ["update-user", "update-user/"]) expect(await post(path, body, cookie)).toBe(404);
  expect([await who(jan), await who(visitor)]).toMatchObject([{ role: "user", name: "jan" }, { role: "guest", name: "Gość" }]);
  for (const path of ["sign-in/anonymous", "admin/impersonate-user", "admin/remove-user", "delete-anonymous-user"]) expect(await post(path, {}, jan)).toBe(404);
  expect((await request("/api/auth/token", { headers: { cookie: jan } })).status).toBe(404);
});

test("only the hub's key lets it act for a person, and never for a blocked one", async () => {
  const id = await addPerson("ala@example.com");
  const ask = async (key: string, body: unknown = { id }) => (await request("/api/identity/act-for", { json: body, headers: { "x-service-key": key } })).status;
  expect(await ask("wrong")).toBe(403);
  expect(await ask("")).toBe(403);
  expect(await ask(SERVICE_KEY)).toBe(200);
  expect(await ask(SERVICE_KEY, { id: "nobody" })).toBe(404);
  expect(await ask(SERVICE_KEY, { id: 1 })).toBe(400);
  const cookie = await signIn("ala@example.com");
  await addPerson("chief@example.com", "admin");
  expect((await request("/api/auth/admin/ban-user", { json: { userId: id }, headers: { cookie: await signIn("chief@example.com") } })).status).toBe(200);
  expect(await ask(SERVICE_KEY)).toBe(404);
  expect(await who(cookie)).toBeNull();
  expect((await request("/api/auth/sign-in/email", { json: { email: "ala@example.com", password: PASSWORD } })).status).toBe(403);
});

test("the command makes an admin, and gives a lost password back", async () => {
  expect(await makeAdmin(accounts, "root@example.com", PASSWORD)).toBe("created");
  const old = await signIn("root@example.com");
  expect((await who(old))?.role).toBe("admin");
  expect(await makeAdmin(accounts, "Root@example.com", "another password")).toBe("changed");
  expect(await who(old)).toBeNull();
  expect(await signIn("root@example.com")).toBe("");
});

test("the page for signing in shows who is signed in, without letting a name into the markup", async () => {
  expect(await (await request("/login")).text()).toContain("Zaloguj się");
  expect(await (await request("/login", { headers: { cookie: await guest() } })).text()).toContain("Zaloguj się");
  await accounts.auth.api.createUser({ body: { email: "x@example.com", password: PASSWORD, name: "<img src=x>", role: "user" } });
  const page = await request("/login?to=%22%3E%3Cscript%3E", { headers: { cookie: await signIn("x@example.com") } });
  const html = await page.text();
  expect(html).toContain("&lt;img src=x&gt;");
  expect(html).not.toContain("<img");
  expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
  expect((await request("/assets/login.js")).status).toBe(200);
  expect((await request("/assets/..%2Flogin.ts")).status).toBe(404);
});

test("another name of this computer moves to the right one, and a stranger's host is turned away", async () => {
  const port = new URL(service.origin).port;
  const moved = await request("/login?to=a", { headers: { host: `localhost:${port}` } });
  expect(moved.headers.get("location")).toBe(`${service.origin}/login?to=a`);
  expect((await request("/login", { headers: { host: "evil.example" } })).status).toBe(403);
});

test("a request to sign in from a page of another site is refused", async () => {
  await addPerson("iza@example.com");
  const response = await request("/api/auth/sign-in/email", { json: { email: "iza@example.com", password: PASSWORD }, headers: { origin: "https://evil.example", cookie: "a=b" } });
  expect(response.status).toBe(403);
});

test("only an admin opens the list of accounts, and guests are not on it", async () => {
  await accounts.auth.api.createUser({ body: { email: "zly@example.com", password: PASSWORD, name: "<b>zly", role: "user" } });
  await addPerson("szefowa@example.com", "admin");
  await addPerson("kasia@example.com");
  const open = (cookie: string) => request("/accounts", { headers: { cookie } });
  expect((await open("")).headers.get("location")).toStartWith("/login?to=");
  expect((await open(await guest())).headers.get("location")).toStartWith("/login?to=");
  expect((await open(await signIn("kasia@example.com"))).headers.get("location")).toBe("http://127.0.0.1:3040/");
  const html = await (await open(await signIn("szefowa@example.com"))).text();
  expect(html).toContain("kasia@example.com");
  expect(html).not.toContain("Gość");
  expect(html).not.toContain("<b>zly");
});

test("the changes on that page work at once for the person's session", async () => {
  await addPerson("dyrektor@example.com", "admin");
  const boss = await signIn("dyrektor@example.com");
  const change = (path: string, json: unknown, cookie = boss) => request(`/api/auth/admin/${path}`, { json, headers: { cookie } });
  const made = await change("create-user", { name: "Zoe", email: "zoe@example.com", password: PASSWORD, role: "user" });
  const { user } = (await made.json()) as { user: { id: string } };
  expect(((await (await change("create-user", { name: "Zoe", email: "zoe@example.com", password: PASSWORD, role: "user" })).json()) as { code: string }).code).toStartWith("USER_ALREADY_EXISTS");
  expect(((await (await change("set-user-password", { userId: user.id, newPassword: "krótkie" })).json()) as { code: string }).code).toBe("PASSWORD_TOO_SHORT");
  let zoe = await signIn("zoe@example.com");
  expect((await change("set-role", { userId: user.id, role: "admin" }, zoe)).status).toBe(403);
  await change("set-role", { userId: user.id, role: "admin" });
  expect((await who(zoe))?.role).toBe("admin");
  await change("ban-user", { userId: user.id });
  expect(await who(zoe)).toBeNull();
  await change("unban-user", { userId: user.id });
  zoe = await signIn("zoe@example.com");
  await change("set-user-password", { userId: user.id, newPassword: "zupełnie nowe hasło" });
  await change("revoke-user-sessions", { userId: user.id });
  expect(await who(zoe)).toBeNull();
  expect(await signIn("zoe@example.com")).toBe("");
});

test("no admin takes the role or the access from themselves, so one always stays", async () => {
  const id = await addPerson("ostatnia@example.com", "admin");
  const other = await addPerson("inny@example.com", "admin");
  const cookie = await signIn("ostatnia@example.com");
  const ask = (path: string, json: unknown) => request(`/api/auth/${path}`, { json, headers: { cookie } });
  for (const userId of [id, [id]]) {
    for (const role of ["user", ["user"], [], "admin"]) {
      expect((await ask("admin/set-role", { userId, role })).status).toBe(400);
      expect((await ask("admin/update-user", { userId, data: { name: "Ostatnia", role } })).status).toBe(400);
    }
    for (const data of [{ banned: true }, { banned: "true" }, { banned: 1 }, { isAnonymous: true }]) expect((await ask("admin/update-user", { userId, data })).status).toBe(400);
    expect((await ask("admin/ban-user", { userId })).status).toBe(400);
  }
  for (const path of ["admin/remove-user", "delete-user", "delete-anonymous-user"]) expect((await ask(path, { userId: id, password: PASSWORD })).status).toBe(404);
  expect(await who(cookie)).toMatchObject({ id, role: "admin", name: "ostatnia" });

  expect(((await (await ask("admin/set-role", { userId: id, role: "user" })).json()) as { code: string }).code).toBe("YOU_CANNOT_CHANGE_YOUR_OWN_ACCESS");
  expect((await ask("admin/update-user", { userId: id, data: { name: "Nowe imię" } })).status).toBe(200);
  expect((await ask("admin/update-user", { userId: other, data: { role: ["user"] } })).status).toBe(200);
  expect((await ask("admin/set-role", { userId: other, role: "admin" })).status).toBe(200);
  expect(await makeAdmin(accounts, "ostatnia@example.com", PASSWORD)).toBe("changed");
});

test("no answer to a person carries a token, and one that they get is of no use without the session", async () => {
  const cookie = await guest();
  const answer = await request("/api/auth/get-session", { headers: { cookie } });
  expect(answer.status).toBe(200);
  expect(answer.headers.get("set-auth-jwt")).toBeNull();
  const { token } = (await (await request("/api/identity/token", { headers: { cookie } })).json()) as { token: string };
  const { user } = (await answer.json()) as { user: { id: string } };
  const signed = await accounts.auth.api.signJWT({ body: { payload: { sub: user.id, role: "user", via: "hub" } } });
  for (const one of [token, signed.token]) expect(await client().identify(new Headers({ authorization: `Bearer ${one}` }))).toBeNull();
});

test("a password never goes into the address, also when the script does not load", async () => {
  await addPerson("naczelna@example.com", "admin");
  const pages = [await request("/login"), await request("/accounts", { headers: { cookie: await signIn("naczelna@example.com") } })];
  for (const one of pages) {
    const forms = (await one.text()).match(/<form[^>]*>/g)!;
    expect(forms.length).toBeGreaterThan(0);
    for (const form of forms) expect(form).toContain('method="post"');
  }
});

test("another website cannot make guests with a picture, a frame or a script", async () => {
  const open = (mode: string, dest: string, cookie = "") => request("/guest", { headers: { "sec-fetch-mode": mode, "sec-fetch-dest": dest, cookie } });
  for (const [mode, dest] of [["no-cors", "image"], ["cors", "empty"], ["navigate", "iframe"]] as const) {
    const answer = await open(mode, dest);
    expect([answer.status, answer.headers.getSetCookie()]).toEqual([403, []]);
  }
  expect((await open("navigate", "document")).headers.getSetCookie()).not.toEqual([]);
});

test("guests who never came back, or whose session is over, are removed; the others and the accounts stay", async () => {
  const here = await openService();
  const id = async (cookie: string) => ((await (await here.request("/api/auth/get-session", { headers: { cookie } })).json()) as { user: { id: string } } | null)?.user.id;
  const [never, back] = [await here.guest(), await here.guest()];
  await here.request("/api/identity/token", { headers: { cookie: back } });
  await here.addPerson("stala@example.com");
  const day = 24 * 60 * 60 * 1000;
  await here.accounts.visits.sweep();
  expect([await id(never), await id(back)]).toEqual([expect.any(String), expect.any(String)]);
  await here.accounts.visits.sweep(Date.now() + day);
  expect([await id(never), await id(back)]).toEqual([undefined, expect.any(String)]);
  await here.accounts.visits.sweep(Date.now() + 40 * day);
  expect(await id(back)).toBeUndefined();
  expect((await here.accounts.people()).map(({ email }) => email)).toEqual(["stala@example.com"]);
});

test("copies of the service that start together share the accounts and the guests", async () => {
  const database = await testDatabase();
  const settings = { url: new URL("http://127.0.0.1:1"), hubUrl: "", database, secret: "a secret for tests, long enough to be one", serviceKey: "", signInsPerMinute: 10, guestsPerMinute: 10 };
  const copies = await Promise.all([1, 2, 3].map(() => openAccounts(settings)));
  try {
    await makeAdmin(copies[0]!, "wspolny@example.com", PASSWORD);
    for (const { people } of copies) expect(await people()).toMatchObject([{ email: "wspolny@example.com", role: "admin", banned: false }]);
    await copies[1]!.guests.link("g", "a");
    await copies[1]!.guests.link("g", "b");
    expect(await copies[2]!.guests.accountOf("g")).toBe("a");
  } finally {
    await Promise.all(copies.map((copy) => copy.close()));
  }
});

test("pages and errors speak the chosen language, also after the body of a request was read", async () => {
  const text = async (headers: Record<string, string>) => (await request("/login", { headers })).text();
  expect(await text({ "accept-language": "en-GB" })).toContain("<h1>Sign in</h1>");
  expect(await text({ "accept-language": "en-GB", cookie: "agent-hub.language=pl" })).toContain("<h1>Zaloguj się</h1>");
  const wrong = await request("/api/identity/act-for", { json: { id: "x" }, headers: { "x-service-key": "no", "accept-language": "en" } });
  expect(await wrong.json()).toEqual({ error: "Wrong service key." });
});
