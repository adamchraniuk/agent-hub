import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAuth } from "auth-client";
import { startTestAuth } from "auth-client/testing";
import { chromium, type Page } from "playwright";
import { createApp } from "../server/src/app.ts";
import { loadRules } from "../server/src/harness/prompt.ts";
import { jsonModel, silentModel } from "../server/src/harness/testModel.ts";
import { SERVER_URL } from "../shared/types.ts";

const PAGE = `<!doctype html><meta charset="utf-8"><body style="margin:40px;font:16px sans-serif">
<textarea id="field" rows="3" cols="60">Wiem że biuro jest otwrte o 9:00.</textarea>
<div id="plain" contenteditable>Dzień dobry</div>
<div id="rich" contenteditable><p>Zobacz <a href="https://example.com/r"><b>regulmin</b></a> dzisiaj.</p><p>Do jutra</p></div>
<div id="link" contenteditable><p><a href="https://example.com/r">regulamin</a></p></div>
<input id="short" maxlength="20" value="Hej wszystkim">
<p id="read">Do zobaczenia</p>
<textarea id="bottom" style="position:fixed;bottom:4px;left:40px">Do jutra</textarea>
<textarea id="english">The office is opn at 9.</textarea>
<dialog id="dialog"><textarea id="modal">Do jutra</textarea></dialog>`;

const ASKS_LANGUAGE = "globalThis.chrome?.i18n?.getUILanguage()";
const rules = loadRules();
let model = jsonModel({});
let requests = 0;
/** While true the model does not answer. */
let silent = false;
let left = 0;
let extensionId: string | undefined;
const answerWith = (answer: unknown) => {
  model = jsonModel(answer);
  requests = 0;
};

// The copy has access to every page from the start, because the browser's permission prompt cannot be clicked here.
const directory = mkdtempSync(join(tmpdir(), "writing-assistant-e2e-"));
const extension = join(directory, "extension");
const source = join(import.meta.dir, "../extension");
for (const folder of ["dist", "_locales"]) cpSync(join(source, folder), join(extension, folder), { recursive: true });
// The copy asks a port of its own, so the tests can run beside the real server.
const TEST_URL = "http://127.0.0.1:3013";
const background = readFileSync(join(extension, "dist/background.js"), "utf8");
if (!background.includes(SERVER_URL)) throw new Error("background.js: no address of the server");
writeFileSync(join(extension, "dist/background.js"), background.replaceAll(SERVER_URL, TEST_URL));
// Playwright cannot look into closed shadow roots.
for (const file of ["content.js", "floating.js"]) {
  const script = readFileSync(join(extension, "dist", file), "utf8");
  const opened = script.replace('mode: "closed"', 'mode: "open"');
  if (opened === script || script.includes('mode: "open"')) throw new Error(`${file}: the shadow root is not closed`);
  writeFileSync(join(extension, "dist", file), opened);
}
const manifest = JSON.parse(readFileSync(join(source, "manifest.json"), "utf8").replaceAll(SERVER_URL, TEST_URL));
manifest.host_permissions.push(...manifest.optional_host_permissions);
delete manifest.optional_host_permissions;
writeFileSync(join(extension, "manifest.json"), JSON.stringify(manifest));

const login = await startTestAuth();
const auth = createAuth({ url: login.url });
const app = createApp({
  auth, rules,
  get model() { return { ok: true as const, model: silent ? silentModel() : model.model, spec: "test:model" }; },
  get extensionId() { return extensionId; },
  log: (line) => { if (line.includes("AbortError")) left++; },
});
const api = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(new URL(TEST_URL).port),
  fetch: (request) => {
    if (new URL(request.url).pathname !== "/api/stop") requests++;
    return app(request);
  },
});
const site = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch: () => new Response(PAGE, { headers: { "Content-Type": "text/html" } }),
});
/** The extension asks for Chrome's own language. Linux takes it from the start command, macOS only from the settings of the whole computer, so there the copy gets it as text. */
function extensionIn(locale: string): string {
  if (process.platform !== "darwin") return extension;
  const copy = join(directory, `extension-${locale}`);
  cpSync(extension, copy, { recursive: true });
  for (const name of ["background.js", "content.js", "floating.js"]) {
    const code = readFileSync(join(copy, "dist", name), "utf8");
    if (!code.includes(ASKS_LANGUAGE)) throw new Error(`${name}: does not ask for the language`);
    writeFileSync(join(copy, "dist", name), code.replaceAll(ASKS_LANGUAGE, JSON.stringify(locale)));
  }
  return copy;
}
const open = (locale: string) => {
  const folder = extensionIn(locale);
  return chromium.launchPersistentContext(join(directory, locale), {
    channel: "chromium",
    locale,
    env: { ...process.env, LANGUAGE: locale },
    args: [`--disable-extensions-except=${folder}`, `--load-extension=${folder}`],
  });
};
let context = await open("pl-PL");

const [name, value] = login.signIn({ role: "user" }).cookie.split("=") as [string, string];
const signIn = () => context.addCookies([{ name, value, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Lax" }]);
await signIn();

function expectEqual(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

/** Selects the element's text, then releases the mouse over it, which is what shows the floating button. */
async function select(page: Page, id: string): Promise<void> {
  const point = await page.evaluate((elementId) => {
    const element = document.getElementById(elementId)!;
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
      element.focus();
      element.select();
    } else {
      element.focus();
      getSelection()!.selectAllChildren(element);
    }
    const { left, top } = element.getBoundingClientRect();
    return { x: left + 20, y: top + 10 };
  }, id);
  await page.mouse.move(point.x, point.y);
  await page.mouse.up();
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const html = (page: Page, id: string) => page.locator(`#${id}`).innerHTML();

const CORRECTION = {
  language: "pl",
  segments: ["Wiem, że biuro jest otwarte o 10:00."],
  changes: [
    { before: "Wiem że", after: "Wiem, że", reason: "brak przecinka" },
    { before: "otwrte", after: "otwarte", reason: "literówka" },
  ],
  notes: "",
};
const RICH_TRANSLATION = {
  sourceLanguage: "pl",
  segments: ["See the", "rules", "today.", "Until tomorrow"],
  notes: "",
};

/** Everything that the extension shows now: its overlays are the only shadow roots on the page. */
const shown = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("*")].flatMap((element) => [...(element.shadowRoot?.querySelectorAll<HTMLElement>(".bar, .bubble") ?? [])].map((box) => `${box.innerText} ${[...box.querySelectorAll("[aria-label]")].map((e) => e.ariaLabel).join(" ")}`)).join("\n"),
  );
async function expectEnglish(page: Page): Promise<void> {
  const text = await shown(page);
  if (!text.trim() || /[ąćęłńóśźż„]|Popraw|Kopiuj|Cofnij|Zamknij|Uwaga|liczba|adres/i.test(text)) throw new Error(`not in English: ${text}`);
}

const englishTests: typeof tests = [
  ["in an English browser the login, the buttons and the list of changes are in English", async (page) => {
    answerWith({ language: "en", segments: ["The office is open at 10."], changes: [{ before: "opn", after: "open", reason: "typo" }], notes: "Check the hour." });
    await context.clearCookies();
    await select(page, "english");
    await expectEnglish(page);
    await button(page, "Correct").click();
    await page.getByRole("link", { name: "Open the login page" }).waitFor();
    await expectEnglish(page);
    await signIn();
    // The hub's choice must not mix a second language into the bubble.
    await context.addCookies([{ name: "agent-hub.language", value: "pl", domain: "127.0.0.1", path: "/" }]);
    await select(page, "english");
    await button(page, "Correct").click();
    await page.getByText("Blocked, because it loses: number “9”").waitFor();
    await page.getByText("Note: Check the hour.").waitFor();
    await expectEnglish(page);
    if (!model.prompts[0]!.includes("Language of the reasons and notes: English")) throw new Error("the reasons were not asked for in English");
    await button(page, "Replace").click();
    expectEqual(await page.locator("#english").inputValue(), "The office is open at 9.");
  }],
  ["in an English browser a translation, its undo and an error of the server are in English", async (page) => {
    answerWith(RICH_TRANSLATION);
    await select(page, "rich");
    await button(page, "Translate").click();
    await button(page, "Copy").waitFor();
    await expectEnglish(page);
    await button(page, "Replace").click();
    await button(page, "Undo").waitFor();
    await expectEnglish(page);
    answerWith({ sourceLanguage: "en", translation: "", notes: "" });
    await select(page, "english");
    await button(page, "Translate").click();
    await page.getByText("The translation failed. Try again. (The model returned an empty translation.)").waitFor();
    await expectEnglish(page);
  }],
];

const tests: [string, (page: Page) => Promise<void>][] = [
  ["without a session the bubble leads to the login, and afterwards the same click works", async (page) => {
    answerWith(CORRECTION);
    await context.clearCookies();
    await select(page, "field");
    await button(page, "Popraw").click();
    expectEqual(await page.getByRole("link", { name: "Otwórz logowanie" }).getAttribute("href"), `${login.url}/login`);
    await signIn();
    await select(page, "field");
    await button(page, "Popraw").click();
    await page.getByRole("checkbox").first().waitFor();
  }],
  ["Popraw applies only the accepted changes and blocks the one that loses a number", async (page) => {
    answerWith(CORRECTION);
    await select(page, "field");
    await button(page, "Popraw").click();
    const boxes = page.getByRole("checkbox");
    await boxes.first().waitFor();
    expectEqual(await boxes.evaluateAll((all) => all.map((box) => (box as HTMLInputElement).disabled)), [false, false, true]);
    expectEqual(await page.getByRole("listitem").first().innerText(), "Wiem,\nbrak przecinka");
    await boxes.first().uncheck();
    await button(page, "Zastąp").click();
    expectEqual(await page.locator("#field").inputValue(), "Wiem że biuro jest otwarte o 9:00.");
    await page.locator("#field").press("ControlOrMeta+z");
    expectEqual(await page.locator("#field").inputValue(), "Wiem że biuro jest otwrte o 9:00.");
  }],
  ["a text without errors offers no replacement", async (page) => {
    answerWith({ language: "pl", segments: ["Dzień dobry"], changes: [], notes: "" });
    await select(page, "plain");
    await button(page, "Popraw").click();
    await page.getByText("Nie znaleziono błędów.").waitFor();
    expectEqual(await button(page, "Zastąp").count(), 0);
  }],
  ["translating across a bold link and two paragraphs keeps them, and Cofnij restores the text", async (page) => {
    answerWith(RICH_TRANSLATION);
    const before = await html(page, "rich");
    await select(page, "rich");
    await button(page, "Przetłumacz").click();
    await button(page, "Zastąp").click();
    expectEqual(
      await html(page, "rich"),
      '<p>See the <a href="https://example.com/r"><b>rules</b></a> today.</p><p>Until tomorrow</p>',
    );
    await button(page, "Cofnij").click();
    expectEqual(await html(page, "rich"), before);
  }],
  ["replacing the whole text of a link keeps the link", async (page) => {
    answerWith({ sourceLanguage: "pl", segments: ["rules"], notes: "" });
    await select(page, "link");
    await button(page, "Przetłumacz").click();
    await button(page, "Zastąp").click();
    expectEqual(await html(page, "link"), '<p><a href="https://example.com/r">rules</a></p>');
  }],
  ["a text edited while the bubble is open is not replaced", async (page) => {
    answerWith(RICH_TRANSLATION);
    await select(page, "rich");
    await button(page, "Przetłumacz").click();
    await button(page, "Zastąp").waitFor();
    await page.evaluate(() => (document.querySelector("#rich b")!.firstChild!.nodeValue = "statut"));
    const edited = await html(page, "rich");
    await button(page, "Zastąp").click();
    await page.getByText("Tekst się zmienił, uruchom ponownie.").waitFor();
    expectEqual(await html(page, "rich"), edited);
  }],
  ["a field that was hidden or locked meanwhile gets nothing, and neither does the field where the person writes now", async (page) => {
    answerWith({ sourceLanguage: "pl", translation: "I know that the office is open at 9:00.", notes: "" });
    for (const change of ["hidden", "disabled", "readOnly"] as const) {
      await page.reload();
      const before = await page.locator("#field").inputValue();
      await select(page, "field");
      await button(page, "Przetłumacz").click();
      await button(page, "Zastąp").waitFor();
      await page.evaluate((name) => {
        document.querySelector<HTMLTextAreaElement>("#field")![name] = true;
        document.querySelector<HTMLTextAreaElement>("#english")!.focus();
      }, change);
      await button(page, "Zastąp").click();
      await page.getByText("Tekst się zmienił, uruchom ponownie.").waitFor();
      expectEqual(await page.locator("#field").inputValue(), before);
      expectEqual(await page.locator("#english").inputValue(), "The office is opn at 9.");
    }
  }],
  ["closing the bubble, a new start and leaving the page stop the work on the server", async (page) => {
    answerWith(CORRECTION);
    const expectLeft = async (many: number) => {
      for (const until = Date.now() + 2000; left < many && Date.now() < until; ) await Bun.sleep(20);
      expectEqual(left, many);
    };
    const begin = async () => {
      const before = requests;
      await select(page, "field");
      await button(page, "Popraw").click();
      for (const until = Date.now() + 2000; requests === before && Date.now() < until; ) await Bun.sleep(20);
      expectEqual(requests, before + 1);
    };
    silent = true;
    left = 0;
    try {
      await begin();
      await page.keyboard.press("Escape");
      await expectLeft(1);
      await begin();
      await begin();
      await expectLeft(2);
      await page.goto("about:blank");
      await expectLeft(3);
    } finally {
      silent = false;
    }
    await page.goto(site.url.href);
    await select(page, "field");
    await button(page, "Popraw").click();
    await page.getByRole("checkbox").first().waitFor();
  }],
  ["text outside a field can only be copied, and nothing is sent before a click", async (page) => {
    answerWith({ sourceLanguage: "pl", translation: "See you", notes: "" });
    await select(page, "read");
    await button(page, "Przetłumacz").waitFor();
    expectEqual(requests, 0);
    await button(page, "Przetłumacz").click();
    await page.getByText("See you").waitFor();
    expectEqual(await button(page, "Zastąp").count(), 0);
    expectEqual(await button(page, "Kopiuj").count(), 1);
  }],
  ["the bubble of a field at the bottom of the window is visible", async (page) => {
    answerWith({ sourceLanguage: "pl", translation: "See you tomorrow", notes: "" });
    await select(page, "bottom");
    await button(page, "Przetłumacz").click();
    await page.getByText("See you tomorrow").waitFor();
    const box = (await page.getByRole("dialog", { name: "Writing Assistant" }).boundingBox())!;
    const height = page.viewportSize()!.height;
    if (box.y < 0 || box.y + box.height > height) throw new Error(`bubble at ${box.y}+${box.height} of ${height}`);
  }],
  ["a script on the page cannot press the button", async (page) => {
    answerWith({ sourceLanguage: "pl", translation: "See you", notes: "" });
    await select(page, "read");
    await button(page, "Przetłumacz").waitFor();
    const pressed = await page.evaluate(() => {
      const buttons = [...document.documentElement.children].flatMap((child) => [
        ...(child.shadowRoot?.querySelectorAll("button") ?? []),
      ]);
      for (const element of buttons) element.click();
      return buttons.length;
    });
    expectEqual(pressed, 2);
    await page.waitForTimeout(300);
    expectEqual(requests, 0);
  }],
  ["a result longer than maxlength is refused, not cut", async (page) => {
    answerWith({ sourceLanguage: "pl", translation: "Good morning to all of you", notes: "" });
    await select(page, "short");
    await button(page, "Przetłumacz").click();
    await button(page, "Zastąp").click();
    await page.getByText("Tekst jest za długi dla tego pola (limit 20 znaków).").waitFor();
    expectEqual(await page.locator("#short").inputValue(), "Hej wszystkim");
  }],
  ["the button and the bubble follow the mode of the computer, and the styles of the page do not reach them", async (page) => {
    const look = (selector: string) => page.locator(selector).evaluate((box) => [getComputedStyle(box).backgroundColor, getComputedStyle(box).color]);
    await page.addStyleTag({ content: "* { --bg: red; --ink: red; color-scheme: only light; } button, div { background: red !important; }" });
    for (const [mode, ground, ink] of [["light", "rgb(255, 255, 255)", "rgb(23, 33, 28)"], ["dark", "rgb(19, 26, 23)", "rgb(233, 240, 236)"]] as const) {
      await page.emulateMedia({ colorScheme: mode });
      answerWith(CORRECTION);
      await select(page, "field");
      await button(page, "Popraw").waitFor();
      expectEqual((await look(".bar"))[0], ground);
      expectEqual((await look(".bar button:first-child"))[1], ink);
      await button(page, "Popraw").click();
      await page.getByRole("checkbox").first().waitFor();
      expectEqual(await look(".bubble"), [ground, ink]);
      await page.keyboard.press("Escape");
    }
  }],
  ["the button and the bubble work inside a modal dialog", async (page) => {
    answerWith({ sourceLanguage: "pl", translation: "See you tomorrow", notes: "" });
    await page.evaluate(() => (document.getElementById("dialog") as HTMLDialogElement).showModal());
    await select(page, "modal");
    await button(page, "Przetłumacz").click();
    await button(page, "Zastąp").click();
    expectEqual(await page.locator("#modal").inputValue(), "See you tomorrow");
  }],
];

setTimeout(() => {
  console.error("e2e did not finish in 60 s");
  process.exit(1);
}, 60_000).unref();

async function extensionReady(): Promise<void> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  extensionId = new URL(worker.url()).hostname;
  // Right after the start the worker can exist before its extension APIs do.
  const registered = () =>
    worker.evaluate(async () => (await chrome.scripting?.getRegisteredContentScripts())?.length ?? 0);
  while ((await registered()) === 0) await Bun.sleep(50);
}

let failed = 0;
try {
  await extensionReady();
  for (const [name, run] of [...tests, ...englishTests]) {
    if (run === englishTests[0]![1]) {
      await context.close();
      context = await open("en-GB");
      await extensionReady();
    }
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    try {
      await page.goto(site.url.href);
      await run(page);
      console.log(`ok    ${name}`);
    } catch (cause) {
      failed++;
      console.log(`FAIL  ${name}\n      ${cause instanceof Error ? cause.message : cause}`);
      if (process.env.E2E_SCREENSHOTS) await page.screenshot({ path: join(process.env.E2E_SCREENSHOTS, `${failed}.png`) });
    }
    await page.close();
  }
} finally {
  await context.close();
  await Promise.all([api.stop(true), site.stop(true), login.stop()]);
  rmSync(directory, { recursive: true, force: true });
}
console.log(`${tests.length + englishTests.length - failed}/${tests.length + englishTests.length} passed`);
process.exit(failed ? 1 : 0);
