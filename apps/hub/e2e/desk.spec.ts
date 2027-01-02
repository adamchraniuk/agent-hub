import { expect, type Page, test } from "@playwright/test";
import { MANY, plotWaits, waits } from "../src/testing/desk";

const AGENTS = "http://127.0.0.1:3042";
const field = (page: Page) => page.getByRole("textbox", { name: "Wiadomość", exact: true });
const say = async (page: Page, text: string) => { await field(page).fill(text); await field(page).press("Enter"); };
const things = (page: Page) => page.getByRole("list", { name: "Co na Ciebie czeka" }).getByRole("listitem");
const names = (page: Page) => things(page).getByRole("heading").allTextContents();
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const example = (page: Page) => page.getByRole("button", { name: "Komputer do gier w 1440p do 9000 zł" });
const agentHas = (page: Page, waiting: object) => page.request.post(`${AGENTS}/waiting`, { data: waiting });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
/** As when the person comes back from another tab. */
const comeBack = async (page: Page) => { await page.waitForTimeout(1100); await page.evaluate(() => window.dispatchEvent(new Event("focus"))); };

const clean = async (page: Page) => {
  for (const kind of ["conversations", "artifacts"]) for (const { id } of (await (await page.request.get(`/api/${kind}`)).json()) as { id: string }[]) await page.request.delete(`/api/${kind}/${encodeURIComponent(id)}`);
};
const orderInChat = async (page: Page) => {
  await page.goto("/");
  await say(page, "Zamawiam ten papier");
  await expect(page.getByRole("button", { name: "Potwierdzam", exact: true })).toBeVisible();
};

test.beforeEach(async ({ page }) => { await page.request.get(`${AGENTS}/reset`); await clean(page); });

test("a new guest sees how to begin, and nothing that waits", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await page.goto("/");
  await expect(title(page)).toHaveText("Od czego zaczniemy?");
  await expect(page.locator(".examples button")).toHaveCount(6);
  await expect(things(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Ostatnio" })).toHaveCount(0);
  await expect(page.getByText(/nie odpowiada/)).toHaveCount(0);
  await example(page).click();
  await expect(page.locator(".agent-pc-builder")).toBeVisible();
  await page.context().close();
});

test("an order without a decision waits first, and its button leads to the card, where the decision takes it off the desk", async ({ page }) => {
  await agentHas(page, { things: MANY });
  await orderInChat(page);
  await page.goto("/");
  await expect(title(page)).toHaveText("Czeka na Ciebie 9 rzeczy");
  const place = page.getByRole("navigation", { name: "Główna" }).getByRole("link", { name: /^Biurko/ });
  await expect(place).toContainText("czeka: 9");
  await page.getByRole("link", { name: "Artefakty" }).click();
  await expect(page).toHaveURL("/artifacts");
  await expect(place).toContainText("czeka: 9");
  await place.click();
  await expect(things(page)).toHaveCount(6);
  expect(await names(page)).toEqual(["Zamówienie do potwierdzenia", "Kwoty się nie zgadzają: Opakowania Szary Zając", "Duplikat: Chmurnik Software", "Niewysłana wiadomość", "Import czeka na wybór firmy", "Brak faktury: Telekom Świerszcz"]);
  await expect(things(page).first()).toContainText("Testowa Papiernia");
  await expect(things(page).first().getByRole("link", { name: /nić/i })).toHaveCount(0);
  await page.getByRole("button", { name: "Pokaż wszystkie (9)" }).click();
  await expect(things(page)).toHaveCount(9);
  await expect(things(page).last()).toContainText("Faktury do sprawdzenia: 9");

  await things(page).first().getByRole("link", { name: /^Zobacz i zdecyduj/ }).click();
  await expect(page).toHaveURL(/\/\?c=/);
  expect((await (await page.request.get(`${AGENTS}/stats`)).json()).orders).toBe(0);
  await page.getByRole("button", { name: "Potwierdzam", exact: true }).click();
  await expect(page.getByRole("link", { name: "Pokaż nić" })).toBeVisible();
  await expect(place).toContainText("czeka: 8");
  await place.click();
  await expect(title(page)).toHaveText("Czeka na Ciebie 8 rzeczy");
  await expect(place).toContainText("czeka: 8");
});

test("the field and the hub's own card do not wait for an agent, and a silent one is named without a full number", async ({ page }) => {
  await orderInChat(page);
  await agentHas(page, { silent: true, things: MANY });
  await page.goto("/");
  await expect(things(page)).toHaveCount(1, { timeout: 2000 });
  await expect(field(page)).toBeEditable();
  await expect(title(page)).toHaveText("Czeka na Ciebie");
  await expect(page.getByText("Sprawdzam, co na Ciebie czeka…")).toBeVisible();
  const silent = page.getByRole("status").filter({ hasText: "nie odpowiada" });
  await expect(silent).toContainText("Agent „Faktury” nie odpowiada. Nie wiem, czy coś tam czeka.");
  await expect(page.getByText("Sprawdzam, co na Ciebie czeka…")).toHaveCount(0);
  await expect(title(page)).toHaveText("Czeka na Ciebie");

  await agentHas(page, { silent: false });
  await silent.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(title(page)).toHaveText("Czeka na Ciebie 9 rzeczy");
  await expect(silent).toHaveCount(0);

  await agentHas(page, { silent: true });
  await comeBack(page);
  await expect(silent).toContainText("Widać stan sprzed chwili.");
  await expect(things(page)).toHaveCount(6);
  await expect(page.getByRole("button", { name: "Pokaż wszystkie", exact: true })).toBeVisible();
});

test("a silent agent does not let the desk say that nothing waits", async ({ page }) => {
  await say(await (async () => { await page.goto("/"); return page; })(), "Witaj, jakie usługi oferujesz?");
  await expect(page.getByRole("article", { name: "Hub" })).toBeVisible();
  await agentHas(page, { silent: true });
  await page.goto("/");
  await expect(page.getByText(/Nie wiem, czy coś tam czeka/)).toBeVisible();
  await expect(title(page)).toHaveText("Biurko");
  await expect(example(page)).toBeVisible();
});

test("a thing opens its place in the window beside the desk, and leaves the list when it is done there", async ({ page }) => {
  await agentHas(page, { things: MANY });
  await page.goto("/");
  await page.getByRole("button", { name: "Pokaż wszystkie (8)" }).click();
  const all = things(page).filter({ hasText: "Faktury do sprawdzenia: 200" });
  await all.getByRole("button", { name: /^Przejrzyj po kolei/ }).click();
  const screen = page.frameLocator("iframe");
  await expect(screen.getByRole("heading")).toHaveText("2026-12 po kolei");
  await expect(page.getByRole("dialog")).toContainText("Faktury do sprawdzenia: 200 · Northdesk");
  await agentHas(page, { things: MANY.filter(({ id }) => id !== "all") });
  await screen.getByRole("button", { name: "Załatwione" }).click();
  await page.keyboard.press("Escape");
  await expect(title(page)).toHaveText("Czeka na Ciebie 7 rzeczy");
  await expect(all).toHaveCount(0);
  for (const [name, shown] of [["Brak faktury", "2026-11 uwaga missing"], ["Import czeka", "wszystkie import file"], ["Duplikat", /2026-12 faktura 0a1b/]] as const) {
    await things(page).filter({ hasText: name }).getByRole("button").click();
    await expect(screen.getByRole("heading")).toHaveText(shown);
    await page.goBack();
  }
  await expect(page).toHaveURL("/");
});

test("what was done in another tab leaves the desk when the person comes back, and then nothing waits", async ({ page, context }) => {
  await orderInChat(page);
  await page.goto("/");
  await expect(title(page)).toHaveText("Czeka na Ciebie jedna rzecz");
  const other = await context.newPage();
  await other.goto("/");
  await other.getByRole("link", { name: /^Zobacz i zdecyduj/ }).click();
  await other.getByRole("button", { name: "Anuluj", exact: true }).click();
  await expect(other.getByText("Dobrze, nic nie wysyłam.")).toBeVisible();
  await comeBack(page);
  await expect(title(page)).toHaveText("Nic na Ciebie nie czeka");
  await expect(example(page)).toBeVisible();
});

test("a computer and a text are recent and do not wait", async ({ page }) => {
  await page.goto("/");
  await say(page, "Komputer do gier w 1440p do 9000 zł");
  await expect(page.getByRole("link", { name: /^Komputer: / })).toBeVisible();
  await page.goto("/");
  await expect(title(page)).toHaveText("Nic na Ciebie nie czeka");
  const recent = page.getByRole("region", { name: "Ostatnio" });
  await expect(recent.getByRole("link")).toHaveCount(1);
  await expect(recent).not.toContainText(/czeka/i);
  await recent.getByRole("link").click();
  await expect(page).toHaveURL(/\/artifacts\//);
});

test("a trail begins at a Finding with an Invoice, and not where there is none", async ({ page }) => {
  await agentHas(page, { things: MANY });
  await page.goto("/");
  await expect(things(page).filter({ hasText: "Brak faktury" }).getByRole("link")).toHaveCount(0);
  await expect(things(page).filter({ hasText: "Duplikat" }).getByRole("link", { name: "Pokaż nić" })).toHaveAttribute("href", `/trails/invoice/${waits().invoice}`);
});

test("a plot opens its editor with the named variant, and a question there begins a conversation about it", async ({ page }) => {
  const id = "326201_1.4119.16/9";
  await agentHas(page, { plots: [plotWaits()] });
  await page.goto("/");
  await expect(title(page)).toHaveText("Czeka na Ciebie jedna rzecz");
  await expect(things(page)).toContainText("złamane zasady: 2. Pierwsza: „Odległość od granicy”");
  await page.getByRole("button", { name: /^Popraw układ/ }).click();
  await expect(page.frameLocator("iframe").getByRole("heading")).toHaveText(`Edytor ${id}`);
  await expect(page.locator("iframe")).toHaveAttribute("src", /&parcel=326201_1\.4119\.16%2F9&variant=1$/);
  await page.keyboard.press("Escape");
  await expect(things(page)).toHaveCount(1);
  await page.getByRole("button", { name: /^Popraw układ/ }).click();
  await expect(page.getByRole("dialog")).toContainText("W tej rozmowie nie było jeszcze mowy o tej działce.");
  await page.getByRole("dialog").getByRole("button", { name: "Zapytaj o nią" }).click();
  await expect(page).toHaveURL(/\/\?c=/);
  await expect(page.getByLabel("Co zmienić")).toBeVisible();
  await expect(page.frameLocator("iframe").getByRole("heading")).toHaveText(`Edytor ${id}`);
  await page.getByLabel("Co zmienić").fill("Więcej drzew");
  await page.getByLabel("Co zmienić").press("Enter");
  await expect.poll(async () => ((await (await page.request.get(`${AGENTS}/stats`)).json()).bodies as { path: string; body: { text: string; selected: number } }[]).find(({ body }) => body.text === "Więcej drzew")?.body.selected).toBe(1);
});

test("the desk asks again once after many saves of a plot, and neither this nor another variant loads the editor again", async ({ page }) => {
  const asked: number[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/waiting/parcel")) asked.push(Date.now()); });
  await agentHas(page, { plots: [plotWaits()] });
  await page.goto("/");
  await page.getByRole("button", { name: /^Popraw układ/ }).click();
  await page.getByRole("button", { name: "Z prawej" }).click();
  const editor = page.frameLocator("iframe");
  await expect(editor.getByRole("heading")).toBeVisible();
  await editor.getByLabel("Notatka").fill("moje słowa");
  await expect(things(page)).toHaveCount(1);
  const before = asked.length;
  await agentHas(page, { plots: [plotWaits({ variant: 0, title: "Złamane zasady: nadal" })] });
  for (let i = 0; i < 5; i++) await editor.getByRole("button", { name: "Zapisz układ" }).click();
  await expect(things(page)).toContainText("Złamane zasady: nadal");
  expect(asked.length - before).toBe(1);
  await page.getByRole("button", { name: /^Popraw układ/ }).click();
  await expect(editor.getByLabel("Notatka")).toHaveValue("moje słowa");
  await agentHas(page, { plots: [] });
  await editor.getByRole("button", { name: "Zapisz układ" }).click();
  await expect(title(page)).toHaveText(/^(Nic na Ciebie nie czeka|Od czego zaczniemy)/);
  await expect(editor.getByLabel("Notatka")).toHaveValue("moje słowa");
});

test("of thirty plots the desk shows the first one and the way to the rest, so the invoices stay in sight", async ({ page, browser }) => {
  await agentHas(page, { things: MANY.filter(({ id }) => id === "all"), plots: Array.from({ length: 30 }, (_, i) => plotWaits({ id: `326201_1.4119.${i + 1}`, plot: `326201_1.4119.${i + 1}`, title: `Złamane zasady: działka ${i + 1}`, since: `2026-12-28T12:00:${String(59 - i)}.000Z` })) });
  await page.goto("/");
  await expect(title(page)).toHaveText("Czeka na Ciebie 31 rzeczy");
  expect(await names(page)).toEqual(["Złamane zasady: działka 1", "Faktury do sprawdzenia: 200"]);
  await expect(things(page).last()).toBeInViewport();
  const way = page.getByRole("link", { name: "Przejdź do Działek (30)" });
  await expect(way).toHaveCount(1);
  const why = page.getByText("Przy aplikacji Działki jest 30, bo liczą się tam też sprawy odłożone.");
  await expect(why).toHaveCount(0);

  await things(page).first().locator("summary", { hasText: "Odłóż" }).click();
  await things(page).first().getByRole("button", { name: "Do jutra" }).click();
  await expect(things(page).first().getByRole("heading")).toHaveText("Złamane zasady: działka 2");
  await expect(title(page)).toHaveText("Czeka na Ciebie 30 rzeczy");
  await expect(why).toBeVisible();

  const english = await (await browser.newContext({ locale: "en-GB" })).newPage();
  await english.goto("/");
  await expect(english.getByRole("link", { name: "Go to the Plots (30)" })).toBeVisible();
  await english.context().close();
  await page.setViewportSize({ width: 380, height: 800 });
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await way.press("Enter");
  await expect(page).toHaveURL(/\/apps\/plots\/projects$/);
});

test("the number of things has its own form in each language", async ({ page, browser }) => {
  await agentHas(page, { things: MANY.slice(0, 3) });
  await page.goto("/");
  await expect(title(page)).toHaveText("Czekają na Ciebie 3 rzeczy");
  const english = await (await browser.newContext({ locale: "en-GB" })).newPage();
  await english.goto("/");
  await expect(title(english)).toHaveText("3 things wait for you");
  await agentHas(page, { things: MANY.slice(0, 1) });
  await english.reload();
  await expect(title(english)).toHaveText("One thing waits for you");
  await english.context().close();
});

test("on a phone the desk is one column that does not go sideways, and the keyboard reaches each thing", async ({ page }) => {
  await agentHas(page, { things: MANY });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(things(page)).toHaveCount(6);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  const first = things(page).first().getByRole("button");
  await first.focus();
  await page.keyboard.press("Tab");
  await expect(things(page).first().locator("summary")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(things(page).first().getByRole("link", { name: "Pokaż nić" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(things(page).nth(1).getByRole("button")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.frameLocator("iframe").getByRole("heading")).toBeVisible();
  await page.goBack();
  await expect(things(page).nth(1).getByRole("button")).toBeFocused();
});

test("of the matters of an app the desk shows the first one, which is done there, and the way to the rest with the number of the app", async ({ page }) => {
  const late = { ...MANY.find(({ id }) => id === "late")!, matters: ["i2"] };
  const double = waits({ id: "double", matters: ["i1", "i2"], fine: { reasons: ["Dwie różne dostawy"] } });
  const many = { ...MANY.find(({ id }) => id === "all-bakery")!, matters: Array.from({ length: 9 }, (_, n) => `n${n}`) };
  const letter = MANY.find(({ id }) => id === "letter")!;
  await agentHas(page, { things: [late, double, many, letter], matters: 11, plots: [plotWaits()] });
  await page.goto("/");
  await expect(title(page)).toHaveText("Czeka na Ciebie 13 rzeczy");
  await expect(page.getByRole("navigation", { name: "Główna" }).getByRole("link", { name: /^Biurko/ })).toContainText("czeka: 13");
  expect(await names(page)).toEqual(["Niewysłana wiadomość", "Po terminie: Energia Modrzew", "Złamane zasady: działka 16/9"]);
  await expect(page.getByRole("button", { name: /^Pokaż wszystkie/ })).toHaveCount(0);
  const way = page.getByRole("link", { name: "Przejdź do Faktur (11)" });
  await expect(way).toHaveCount(1);

  await things(page).nth(1).locator("summary", { hasText: "Odłóż" }).click();
  await things(page).nth(1).getByRole("button", { name: "Do jutra" }).click();
  await expect(things(page).getByRole("heading")).toHaveText(["Duplikat: Chmurnik Software", "Niewysłana wiadomość", "Złamane zasady: działka 16/9"]);
  await expect(title(page)).toHaveText("Czeka na Ciebie 13 rzeczy");
  await things(page).first().getByRole("button", { name: "W porządku…" }).click();
  await page.getByRole("button", { name: "Dwie różne dostawy" }).click();
  await expect(things(page).last().getByRole("heading")).toHaveText("Faktury do sprawdzenia: 9");
  await expect(title(page)).toHaveText("Czeka na Ciebie 11 rzeczy");
  await expect(things(page).last().getByRole("link", { name: /^Przejdź do Faktur/ })).toBeVisible();

  await page.setViewportSize({ width: 380, height: 800 });
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect((await way.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await way.click();
  await expect(page).toHaveURL(/\/apps\/invoices\/start$/);
});

test("the way to an app stays when its matters are put off, and the desk says why the app has the higher number", async ({ page }) => {
  const only = waits({ id: "only", matters: ["i1"] });
  await agentHas(page, { things: [only], matters: 1 });
  await page.goto("/");
  const why = page.getByText(/^Przy aplikacji Faktury jest 1, bo liczą się tam też sprawy odłożone/);
  await expect(title(page)).toHaveText("Czeka na Ciebie jedna rzecz");
  await expect(why).toHaveCount(0);
  await things(page).first().locator("summary", { hasText: "Odłóż" }).click();
  await things(page).first().getByRole("button", { name: "Do jutra" }).click();
  await expect(title(page)).toHaveText("Nic na Ciebie nie czeka");
  await expect(page.locator("details.away", { hasText: "Odłożone (1)" })).toBeVisible();
  await expect(why).toBeVisible();
  await page.getByRole("link", { name: "Przejdź do Faktur (1)" }).click();
  await expect(page).toHaveURL(/\/apps\/invoices\/start$/);
});
