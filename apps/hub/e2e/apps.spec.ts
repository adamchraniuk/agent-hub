import { expect, type Page, test } from "@playwright/test";

const AGENTS = "http://127.0.0.1:3042";
const side = (page: Page) => page.getByRole("complementary", { name: "Menu" });
const talks = (page: Page) => side(page).getByRole("region", { name: "Rozmowy o fakturach" });
const field = (page: Page) => page.getByRole("textbox", { name: "Wiadomość", exact: true });
const chat = (page: Page) => page.getByRole("region", { name: "Czat" });
const asked = async (page: Page) => ((await (await page.request.get(`${AGENTS}/stats`)).json()) as { bodies: { path: string }[] }).bodies.map(({ path }) => path).filter((path) => path.endsWith("/chat"));
const ended = (page: Page) => expect.poll(async () => ((await (await page.request.get("/api/conversations")).json()) as { active: boolean }[]).some(({ active }) => active)).toBe(false);
const write = async (page: Page, id: string, text: string) => {
  expect((await page.request.post("/api/chat", { data: { id, text } })).ok()).toBe(true);
  await ended(page);
};

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(async ({ page }) => {
  await page.request.get(`${AGENTS}/reset`);
  await page.goto("/");
});

test("a mixed conversation is beside the invoices too, a card of another agent still reaches that agent, and a new question goes to the invoices", async ({ page }) => {
  await write(page, "mieszana", "Komputer do gier w 1440p do 9000 zł");
  await write(page, "papier", "Potrzebuję 30 ryz papieru A4");
  await page.goto("/apps/invoices/list");
  await expect(talks(page)).toContainText("Tu pojawią się Twoje rozmowy.");
  await page.goto("/apps/invoices/list?c=mieszana");
  await field(page).fill("Zamień obudowę na mniejszą");
  await field(page).press("Enter");
  await expect(chat(page).locator(".agent-invoices")).toHaveCount(1);
  await ended(page);
  expect(await asked(page)).toEqual(["/pc/api/agent/chat", expect.stringContaining("northdesk"), "/invoices/api/agent/chat"]);
  await expect(talks(page).getByRole("listitem")).toHaveCount(1);
  await expect(talks(page)).toContainText("Komputer do gier");
  await expect(chat(page).getByText("Zły agent?")).toHaveCount(0);

  await chat(page).getByRole("button", { name: "Zobacz zestawy" }).click();
  const builds = page.getByRole("dialog", { name: "Okno zestawów" });
  await builds.getByRole("textbox").fill("mniejsza obudowa");
  await builds.getByRole("button", { name: "Wyślij" }).click();
  await expect.poll(async () => (await asked(page)).at(-1)).toBe("/pc/api/agent/chat");
  await ended(page);
  await page.keyboard.press("Escape");
  await expect(builds).toBeHidden();
  await expect(chat(page).locator(".agent-pc-builder")).toHaveCount(2);
  await expect(page).toHaveURL(/c=mieszana/);
});

test("files for the next message stay while the place changes, and closing the conversation asks about them", async ({ page }) => {
  await page.goto("/apps/invoices/list");
  await field(page).fill("Czego brakuje?");
  await field(page).press("Enter");
  await expect(chat(page).locator(".agent-invoices")).toHaveCount(1);
  await ended(page);
  await page.getByTestId("files").setInputFiles([{ name: "faktura.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") }]);
  const said: string[] = [];
  let leaves = false;
  page.on("dialog", (dialog) => { said.push(dialog.message()); void (leaves ? dialog.accept() : dialog.dismiss()); });
  await side(page).getByRole("link", { name: "Raporty" }).click();
  await expect(page).toHaveURL(/\/report\?c=/);
  await expect(page.getByRole("list", { name: "Pliki do wysłania" })).toContainText("faktura.pdf");
  expect(said).toEqual([]);
  await page.getByRole("button", { name: "Zamknij rozmowę" }).click();
  expect(said).toEqual([expect.stringContaining("pliki, które nie są wysłane")]);
  await expect(page).toHaveURL(/\/report\?c=/);
  leaves = true;
  await page.getByRole("button", { name: "Zamknij rozmowę" }).click();
  await expect(page).toHaveURL(/\/report$/);
  await expect(field(page)).toBeFocused();
});

test("only the screen of the invoices says where it is, and the hub takes from it only the places and names that it knows", async ({ page }) => {
  let asked = 0;
  page.on("request", (request) => { if (new URL(request.url()).pathname === "/api/waiting/invoices") asked++; });
  await page.goto("/apps/invoices/list?c=talk");
  await expect(page.frameLocator("iframe").getByRole("heading")).toBeVisible();
  await expect.poll(() => asked).toBeGreaterThan(0);
  const hear = (origin: string, fromFrame: boolean, data: object) => page.evaluate(({ origin, fromFrame, data }) => {
    const source = fromFrame ? document.querySelector("iframe")!.contentWindow : window;
    window.dispatchEvent(new MessageEvent("message", { source, origin, data }));
  }, { origin, fromFrame, data });
  const first = page.url();
  const before = asked;
  const place = { type: "place", tab: "queue", company: "k1", to: "https://example.com", c: "other", href: "//example.com", how: "assign" };
  for (const [origin, fromFrame] of [["https://example.com", true], ["null", true], [new URL(first).origin, true], [AGENTS, false]] as const) {
    await hear(origin, fromFrame, place);
    await hear(origin, fromFrame, { type: "changed" });
  }
  for (const tab of ["nowhere", "../../settings", "//example.com", 7, ["queue"]]) await hear(AGENTS, true, { ...place, tab });
  await page.waitForTimeout(300);
  expect([page.url(), asked]).toEqual([first, before]);
  await hear(AGENTS, true, { type: "changed" });
  await expect.poll(() => asked).toBe(before + 1);
  await hear(AGENTS, true, place);
  await expect(page).toHaveURL(new URL("/apps/invoices/queue?company=k1&c=talk", first).href);
});

test("the number at the invoices is that of their agent, unsent messages are counted apart, and a silent agent has none", async ({ page }) => {
  const draft = { id: "m1", kind: "message", title: "Niewysłana wiadomość", company: "Testowa Papiernia", detail: "Faktury", amount: "", action: "Otwórz szkic", many: 1, since: null, view: { message: "m1" } };
  const has = (waiting: object) => page.request.post(`${AGENTS}/waiting`, { data: waiting });
  const count = (name: RegExp) => side(page).getByRole("link", { name }).locator(".count > span").first();
  await has({ things: [draft, { ...draft, id: "m2", view: { message: "m2" } }], matters: 34 });
  await page.goto("/");
  await expect(count(/^Faktury/)).toHaveText("34");
  await expect(count(/^Biurko/)).toHaveText("2");
  await page.goto("/apps/invoices/list");
  await expect(count(/^Do sprawdzenia/)).toHaveText("34");
  await expect(count(/^Wiadomości/)).toHaveText("2");
  await expect(side(page).getByRole("link", { name: "Faktury", exact: true }).locator(".count")).toHaveCount(0);
  await has({ things: [], matters: 0 });
  await page.reload();
  await expect(page.frameLocator("iframe").getByRole("heading")).toBeVisible();
  await expect(side(page).locator(".count")).toHaveCount(0);
});

test("an app without a place leads to the first one, and Back does not come round to it", async ({ page }) => {
  await side(page).getByRole("navigation", { name: "Aplikacje" }).getByRole("link", { name: /^Faktury/ }).click();
  await expect(page).toHaveURL(/\/apps\/invoices\/start$/);
  await page.goBack();
  await expect(page).toHaveURL(/:\d+\/$/);
  await page.goto("/apps/invoices");
  await expect(page).toHaveURL(/\/apps\/invoices\/start$/);
  await page.goBack();
  await expect(page).toHaveURL(/:\d+\/$/);
});

test("an unknown place leads to the first one, and a conversation deleted here closes beside the same place", async ({ page }) => {
  await page.goto("/apps/invoices/nowhere?company=k1");
  await expect(page).toHaveURL(/\/apps\/invoices\/start\?company=k1$/);
  await expect(page).toHaveTitle("Faktury · Agent Hub");
  expect((await page.request.get("/apps/nowhere")).status()).toBe(404);
  await field(page).fill("Czego brakuje?");
  await field(page).press("Enter");
  await expect(chat(page).locator(".agent-invoices")).toHaveCount(1);
  await ended(page);
  page.on("dialog", (dialog) => void dialog.accept());
  await talks(page).getByRole("listitem").hover();
  await talks(page).getByRole("button", { name: /^Usuń z listy/ }).click();
  await expect(page).toHaveURL(/\/apps\/invoices\/start\?company=k1$/);
  await expect(talks(page)).toContainText("Tu pojawią się Twoje rozmowy.");
});
