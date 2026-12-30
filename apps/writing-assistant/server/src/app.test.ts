import { expect, test } from "bun:test";
import { AuthUnavailable, createAuth } from "auth-client";
import { startTestAuth } from "auth-client/testing";
import { createApp, type AppDeps } from "./app.ts";
import { loadRules } from "./harness/prompt.ts";
import { jsonModel, silentModel } from "./harness/testModel.ts";
import { RUN_HEADER } from "../../shared/types.ts";

const rules = loadRules();
const EXTENSION_ID = "abcdefghijklmnopabcdefghijklmnop";
const EXTENSION = `chrome-extension://${EXTENSION_ID}`;

function app(overrides: Partial<AppDeps> = {}) {
  const lines: string[] = [];
  const { model } = jsonModel({ sourceLanguage: "pl", translation: "Secret plan for 2027", notes: "" });
  const handler = createApp({
    auth: { origin: "http://127.0.0.1:3050", require: async () => ({ id: "ola", role: "user", name: "Ola", guests: [], viaHub: false }) },
    model: { ok: true, model, spec: "test:model" },
    rules,
    extensionId: EXTENSION_ID,
    log: (line) => lines.push(line),
    ...overrides,
  });
  return { handler, lines };
}

function post(body: unknown, origin: string | null = EXTENSION, path = "/api/translate"): Request {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (origin) headers.Origin = origin;
  return new Request(`http://127.0.0.1:3010${path}`, { method: "POST", headers, body: JSON.stringify(body) });
}

function speaking(language: string, request: Request, choice?: string): Request {
  request.headers.set("Accept-Language", language);
  if (choice) request.headers.set("Cookie", `a=1; agent-hub.language=${choice}`);
  return request;
}

test("the extension gets a translation, and the log has no page text", async () => {
  const { handler, lines } = app();
  const response = await handler(post({ text: "Tajny plan na 2027", pageUrl: "https://intranet.example/x" }));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ status: "translated", translation: "Secret plan for 2027" });
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain("pl→en");
  expect(lines.join()).not.toMatch(/Tajny|Secret|intranet/);
});

test("a web page or a request without an origin is refused", async () => {
  const { handler } = app();
  expect((await handler(post({ text: "Tak" }, "https://evil.example"))).status).toBe(403);
  expect((await handler(post({ text: "Tak" }, null))).status).toBe(403);
});

test("only the extension named in EXTENSION_ID is answered", async () => {
  const { handler } = app();
  expect((await handler(post({ text: "Tak" }))).status).toBe(200);
  expect((await handler(post({ text: "Tak" }, "chrome-extension://otherotherotherotherotherotherot"))).status).toBe(403);
});

test("until EXTENSION_ID is set every extension is refused before its session is looked at, and hears what to do", async () => {
  const seen: (string | null)[] = [];
  const auth = { origin: "http://127.0.0.1:3050", require: async (headers: Headers) => { seen.push(headers.get("origin")); return { id: "ola", role: "user" as const, name: "Ola", guests: [], viaHub: false }; } };
  const { handler } = app({ extensionId: undefined, auth });
  for (const [language, words] of [["pl", "wpisz go jako EXTENSION_ID"], ["en", "set it as EXTENSION_ID"]] as const) {
    const response = await handler(speaking(language, post({ text: "Tak" })));
    expect([response.status, await response.json()]).toEqual([403, { error: expect.stringContaining(words) }]);
  }
  expect(seen).toEqual([]);
  const agent = (headers: Record<string, string>) => handler(new Request("http://127.0.0.1:3010/api/agent", { headers }));
  expect((await agent({})).status).toBe(200);
  await agent({ Origin: EXTENSION });
  expect(seen).toEqual([null, EXTENSION]);
});

test("only the host of the page goes to the model, also from an older extension that sends the address", async () => {
  const { model, prompts } = jsonModel({ sourceLanguage: "pl", translation: "Yes", notes: "" });
  const { handler } = app({ model: { ok: true, model, spec: "test:model" } });
  for (const page of [{ pageUrl: "https://ola:pass@intranet.example:8080/people/kowalski?token=abc#pay" }, { pageHost: "intranet.example/people/kowalski?token=abc" }, { pageHost: "intranet.example" }, { pageUrl: "about:blank" }]) expect((await handler(post({ text: "Tak", ...page }))).status).toBe(200);
  expect(prompts.map((prompt) => prompt.match(/<page_host>\s*(?:\\n)?([^\\\s]*)/)?.[1])).toEqual(["intranet.example", "intranet.example", "intranet.example", undefined]);
  expect(prompts.join()).not.toMatch(/kowalski|token|pass@|blank/);
});

test("the longest allowed text is read, and a longer body is refused before it is read whole", async () => {
  const { model } = jsonModel({ sourceLanguage: "pl", segments: ["Yes"], notes: "" });
  const { handler } = app({ model: { ok: true, model, spec: "test:model" } });
  const text = "\u0001".repeat(4999) + "a";
  expect((await handler(post({ text, segments: [text], pageHost: "a.example" }))).status).toBe(200);
  let sent = 0;
  const body = new ReadableStream({ pull(out) { sent++; if (sent > 1000) out.close(); else out.enqueue(new Uint8Array(10_000).fill(32)); } });
  const response = await handler(new Request("http://127.0.0.1:3010/api/translate", { method: "POST", headers: { Origin: EXTENSION, "Content-Type": "application/json" }, body }));
  expect([response.status, await response.json()]).toEqual([413, { error: "Zapytanie jest za długie." }]);
  expect(sent).toBeLessThan(50);
});

test("empty, too long and malformed bodies are refused", async () => {
  const { handler } = app();
  expect((await handler(post({ text: "   " }))).status).toBe(400);
  expect((await handler(post({ text: "a".repeat(5001) }))).status).toBe(400);
  expect((await handler(post({ words: "Tak" }))).status).toBe(400);
});

test("without a model the server says what to set", async () => {
  const { handler } = app({ model: { ok: false, reason: { pl: "Ustaw TRANSLATE_MODEL w .env", en: "TRANSLATE_MODEL is not set in .env" } } });
  const response = await handler(speaking("en", post({ text: "Tak" })));
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "TRANSLATE_MODEL is not set in .env" });
  expect(await (await handler(post({ text: "Tak" }))).json()).toEqual({ error: "Ustaw TRANSLATE_MODEL w .env" });
});

test("a model timeout becomes 504", async () => {
  const { handler, lines } = app({ model: { ok: true, model: silentModel(), spec: "test:slow" }, timeoutMs: 20 });
  expect((await handler(post({ text: "Tak" }))).status).toBe(504);
  expect(lines[0]).toContain("translate failed TimeoutError");
});

test("health names the model and the rules version", async () => {
  const { handler } = app();
  const response = await handler(new Request("http://127.0.0.1:3010/api/health"));
  expect(await response.json()).toEqual({ ok: true, model: "test:model", rulesVersion: rules.version });
});

test("correction has its own route, the same origin check and a log without page text", async () => {
  const { model } = jsonModel({ language: "pl", segments: ["Tajny plan"], changes: [], notes: "" });
  const { handler, lines } = app({ model: { ok: true, model, spec: "test:model" } });
  const response = await handler(post({ text: "Tajny pln" }, EXTENSION, "/api/correct"));
  expect(await response.json()).toMatchObject({ status: "corrected", changes: [{ before: "pln", after: "plan" }] });
  expect(lines[0]).toContain("correct pl changes=1");
  expect(lines.join()).not.toMatch(/Tajny/);
  expect((await handler(post({ text: "Tak" }, "https://evil.example", "/api/correct"))).status).toBe(403);
});

test("segments that do not make up the text are refused", async () => {
  const { handler } = app();
  expect((await handler(post({ text: "Ala ma kota", segments: ["Ala", "kota"] }))).status).toBe(400);
});

test("the extension needs an account, and a guest gets here only through the hub", async () => {
  const login = await startTestAuth({ serviceKey: "key" });
  const auth = createAuth({ url: login.url, serviceKey: () => "key" });
  const { handler } = app({ auth });
  const translate = (headers: Record<string, string>) => handler(new Request("http://127.0.0.1:3010/api/translate", { method: "POST", headers: { Origin: EXTENSION, ...headers }, body: JSON.stringify({ text: "Tak" }) }));
  const guest = login.signIn({ role: "guest", id: "g" });
  const nobody = await translate({});
  expect([nobody.status, await nobody.json()]).toEqual([401, expect.objectContaining({ login: `${login.url}/login` })]);
  expect((await translate(guest)).status).toBe(403);
  expect((await translate(login.signIn({ role: "user" }))).status).toBe(200);
  const agent = async (headers: Record<string, string>) => (await handler(new Request("http://127.0.0.1:3010/api/agent", { headers }))).status;
  expect([await agent({}), await agent(guest), await agent(await auth.actFor("g"))]).toEqual([401, 403, 200]);
  const admin = login.signIn({ role: "admin" });
  expect([await agent(admin), await agent({ ...admin, Origin: "http://127.0.0.1:5176", Host: "127.0.0.1:3010" })]).toEqual([200, 401]);
  await login.stop();
});

test("without the login service the text goes nowhere", async () => {
  const { handler, lines } = app({ auth: { origin: "http://127.0.0.1:3050", require: async () => { throw new AuthUnavailable(); } } });
  const response = await handler(post({ text: "Tak" }));
  expect(response.status).toBe(503);
  expect(await response.json()).not.toHaveProperty("login");
  expect(lines).toEqual([]);
});

test("the extension gets errors, reasons and notes in the language of its browser, whatever the hub's choice is", async () => {
  const { model, prompts } = jsonModel({ language: "pl", segments: ["Tak"], changes: [], notes: "" });
  const { handler } = app({ model: { ok: true, model, spec: "test:model" } });
  const errorOf = async (request: Request) => ((await (await handler(request)).json()) as { error: string }).error;
  expect(await errorOf(speaking("en", post({ text: " " }), "pl"))).toStartWith("Invalid request");
  expect(await errorOf(speaking("pl", post({ text: " " }), "en"))).toStartWith("Nieprawidłowe dane");
  await handler(speaking("en", post({ text: "Tak" }, EXTENSION, "/api/correct"), "pl"));
  await handler(speaking("pl", post({ text: "Tak" }, EXTENSION, "/api/correct"), "en"));
  expect(prompts.map((prompt) => prompt.match(/Language of the reasons and notes: (\w+)/)?.[1])).toEqual(["English", "Polish"]);
});

test("the refusals of the login are in the language of the extension too", async () => {
  const login = await startTestAuth({ serviceKey: "key" });
  const { handler } = app({ auth: createAuth({ url: login.url, serviceKey: () => "key" }) });
  const { cookie } = login.signIn({ role: "guest", id: "g" });
  const refused = async (language: string, choice: string) => {
    const headers = { Origin: EXTENSION, "Accept-Language": language, Cookie: `agent-hub.language=${choice}; ${cookie}` };
    const response = await handler(new Request("http://127.0.0.1:3010/api/translate", { method: "POST", headers, body: "{}" }));
    return [response.status, ((await response.json()) as { error: string }).error];
  };
  expect(await refused("en", "pl")).toEqual([403, "This account has no access here."]);
  expect(await refused("pl", "en")).toEqual([403, "To konto nie ma tu dostępu."]);
  await login.stop();
});

test("other programs get the language that they ask for, and Polish when they ask for none", async () => {
  const { handler } = app();
  const name = async (headers: Record<string, string>) => ((await (await handler(new Request("http://127.0.0.1:3010/api/agent", { headers }))).json()) as { name: string }).name;
  expect([await name({}), await name({ "Accept-Language": "en" })]).toEqual(["Tłumaczenie i korekta", "Translation and correction"]);
});

test("the extension stops its own work, and nobody stops the work of another person", async () => {
  const lines: string[] = [];
  const { handler } = app({
    auth: { origin: "http://127.0.0.1:3050", require: async (headers) => ({ id: headers.get("x-test")!, role: "user", name: "", guests: [], viaHub: false }) },
    model: { ok: true, model: silentModel(), spec: "test:model" }, log: (line) => void lines.push(line),
  });
  const as = (person: string, request: Request) => {
    request.headers.set("x-test", person);
    request.headers.set(RUN_HEADER, "r1");
    return handler(request);
  };
  const work = as("ola", post({ text: "Tak" }));
  await Bun.sleep(20);
  expect((await as("jan", post({}, EXTENSION, "/api/stop"))).status).toBe(204);
  expect((await as("ola", post({}, "https://evil.example", "/api/stop"))).status).toBe(404);
  await Bun.sleep(20);
  expect(lines).toEqual([]);
  expect((await as("ola", post({}, EXTENSION, "/api/stop"))).status).toBe(204);
  expect((await work).status).toBe(504);
  expect(lines).toHaveLength(1);
});
