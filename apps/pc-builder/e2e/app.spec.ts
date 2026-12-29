import { expect, type Page } from "@playwright/test";
import cases from "../evals/cases.json" with { type: "json" };
import { test } from "./test";

const problems: string[] = [];
test.beforeEach(async ({ page }) => {
  problems.length = 0;
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 4\d\d/.test(m.text())) problems.push(m.text()); });
  await page.goto("/");
  // Next.js puts back the address without "#" when a page is changed before it has started.
  await expect(page.getByRole("heading", { name: "Złóż komputer" })).toBeVisible();
});
test.afterEach(() => expect(problems).toEqual([]));

const ask = async (page: Page, text: string) => {
  await page.getByLabel(/Napisz zwykłymi słowami/).fill(text);
  await page.getByRole("button", { name: "Odczytaj potrzeby" }).click();
};
const propose = (page: Page) => page.getByRole("button", { name: "Dobierz dwa zestawy" }).click();

test("from a description to two builds, a swap, a fit and a shopping list", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await ask(page, "Komputer do gier w 1440p, do 20000 zł");
  await expect(page.getByLabel("Budżet (zł)")).toHaveValue("20000");
  await propose(page);
  const builds = page.getByTestId("build");
  await expect(builds).toHaveCount(2);
  const first = builds.first();
  await expect(first.locator(".verdict")).not.toHaveClass(/bad/);
  await page.screenshot({ path: "test-results/1-builds.png", fullPage: true });

  const cooler = first.getByTestId("slot-case").getByRole("combobox");
  const clash = await cooler.locator("option", { hasText: "✕" }).first().getAttribute("value");
  await cooler.selectOption(clash!);
  await expect(first.locator(".verdict")).toHaveClass(/bad/);
  await expect(first.getByTestId("slot-case")).toContainText("Twój wybór");
  await page.screenshot({ path: "test-results/2-swap.png", fullPage: true });
  await first.getByRole("button", { name: "Cofnij: Obudowa" }).click();
  await expect(first.locator(".verdict")).not.toHaveClass(/bad/);

  const cpu = first.getByTestId("slot-cpu").getByRole("combobox");
  const other = await cpu.locator("option", { hasText: "Ryzen 7 9700X" }).getAttribute("value");
  await cpu.selectOption(other!);
  await first.getByRole("button", { name: "Dopasuj resztę do moich zmian" }).click();
  await expect(first.locator(".verdict")).not.toHaveClass(/bad/);
  await expect(cpu).toHaveValue(other!);

  const weak = await cpu.locator("option", { hasText: "Ryzen 5 8600G" }).getAttribute("value");
  await cpu.selectOption(weak!);
  await first.getByRole("button", { name: "Dopasuj resztę do moich zmian" }).click();
  await expect(first.locator(".verdict")).toHaveText("Złamane reguły: 1");
  await expect(first.getByTestId("rule-cpu-grade")).toBeVisible();

  await first.getByRole("button", { name: "Kopiuj listę zakupów" }).click();
  await expect(first.getByRole("status")).toHaveText("Skopiowano");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/Procesor: .+\n[\s\S]*Razem: /);
});

test("a part the user has costs nothing and stays, and its rules are left to check", async ({ page }) => {
  await ask(page, "Do internetu, 20000 zł, mam już obudowę");
  await expect(page.getByTestId("owned")).toContainText("Moja obudowa");
  await propose(page);
  const first = page.getByTestId("build").first();
  await expect(first.getByTestId("slot-case")).toContainText("już masz");
  await expect(first.getByTestId("rule-board-case")).toHaveClass("verify");
});

test("a budget that is too small shows what is missing", async ({ page }) => {
  await ask(page, "Gry w 4k za 2000 zł");
  await propose(page);
  await expect(page.getByTestId("shortage")).toContainText("Brakuje");
  await expect(page.getByTestId("build")).toHaveCount(0);
});

test("a budget outside the limits is not changed quietly", async ({ page }) => {
  await ask(page, "Komputer do gier za 300 zł");
  await expect(page.locator(".warn")).toContainText("a tu wychodzi 300 zł");
  const budget = page.getByLabel("Budżet (zł)");
  await expect(budget).toHaveValue("");
  await budget.fill("100");
  await budget.blur();
  await expect(page.getByRole("alert").filter({ hasText: "a tu wychodzi 100 zł" })).toBeVisible();
  await expect(budget).toHaveValue("");
  await budget.fill("20000");
  await budget.blur();
  await expect(page.getByText("a tu wychodzi 100 zł")).toHaveCount(0);
  await expect(budget).toHaveValue("20000");
});

test("the tab keeps the work after a reload, and one button forgets it", async ({ page }) => {
  await ask(page, "Do internetu, 20000 zł");
  await expect(page.getByLabel("Budżet (zł)")).toHaveValue("20000");
  await page.reload();
  await expect(page.getByLabel("Budżet (zł)")).toHaveValue("20000");
  await page.getByRole("button", { name: "Zacznij od nowa" }).click();
  await page.reload();
  await expect(page.getByLabel(/Napisz zwykłymi słowami/)).toHaveValue("");
});

test("other websites and hosts are refused, and the page may load nothing from outside", async ({ request }) => {
  const data = { text: "komputer do gier" };
  expect((await request.post("/api/needs", { data, headers: { origin: "https://evil.example" } })).status()).toBe(403);
  expect((await request.post("/api/needs", { data, headers: { host: "evil.example" } })).status()).toBe(403);
  expect((await request.post("/api/needs", { data: "text=x", headers: { "content-type": "text/plain" } })).status()).toBe(400);
  const policy = (await request.get("/")).headers()["content-security-policy"];
  expect(policy).toContain("default-src 'self'");
  expect(policy).not.toMatch(/unsafe|https?:|\*/);
});

test("a phone screen has no sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ask(page, "Do internetu, 20000 zł");
  await propose(page);
  await expect(page.getByTestId("build")).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/3-phone.png" });
});

test("a price from a Polish shop changes the sum, stays after a reload and can be removed", async ({ page }) => {
  await ask(page, "Komputer do gier w 1440p, do 20000 zł");
  await propose(page);
  const first = page.getByTestId("build").first();
  const slot = first.getByTestId("slot-gpu");
  const total = async () => Number((await first.locator(".total strong").textContent())!.replace(/[^\d,]/g, "").replace(",", "."));
  const part = async () => Number((await slot.locator(".price").textContent())!.replace(/[^\d,]/g, "").replace(",", "."));
  await expect(slot).toContainText("cena przykładowa");
  await expect(slot.getByRole("link", { name: "Sprawdź cenę w Polsce" })).toHaveAttribute("href", /^https:\/\/www\.ceneo\.pl\/;szukaj-ASUS\+[\w.+-]+$/);
  const [before, was] = [await total(), await part()];
  await slot.getByRole("button", { name: /Wpisz cenę/ }).click();
  await slot.getByLabel("Moja cena w złotych").fill("3 100,50 zł");
  await slot.getByRole("button", { name: "Zapisz" }).click();
  await expect(slot).toContainText("Twoja cena z");
  await expect.poll(total).toBeCloseTo(before - was + 3100.5, 1);
  await expect(first.getByTestId("price-count")).toContainText("1 z");
  await page.reload();
  await expect(slot).toContainText("Twoja cena z");
  const sent = page.waitForRequest("**/api/builds");
  await propose(page);
  expect(Object.values((await sent).postDataJSON().prices)).toEqual([3100.5]);
  await expect(page.getByTestId("build")).toHaveCount(2);
  await slot.getByRole("button", { name: /Usuń moją cenę/ }).click();
  await expect(slot).toContainText("cena przykładowa");
});

test("the architecture page explains a box and replays the last run", async ({ page }) => {
  await ask(page, "Komputer do gier w 1440p, do 20000 zł");
  await propose(page);
  await expect(page.getByTestId("build")).toHaveCount(2);
  await page.getByRole("link", { name: "Architektura" }).click();
  await page.screenshot({ path: "test-results/4-architecture.png", fullPage: true });
  await page.getByRole("button", { name: /^checkBuild/ }).click();
  await expect(page.getByTestId("detail")).toContainText("src/lib/rules.ts");
  await expect(page.locator("#run")).toContainText("Twój ostatni dobór");
  await page.getByTestId("steps").getByRole("button", { name: /Kod sprawdza zestaw/ }).first().click();
  await expect(page.getByTestId("detail")).toContainText("Spełnione:");
  await page.mouse.move(0, 0);
  await page.screenshot({ path: "test-results/5-replay.png", fullPage: true });
  await page.getByRole("button", { name: "Odtwórz" }).click();
  await expect(page.locator(".packet")).toBeVisible();
  await page.getByRole("button", { name: "Pauza" }).click();
  await page.getByRole("link", { name: "Kreator" }).click();
  await expect(page.getByTestId("build")).toHaveCount(2);
});

test("the quality page shows the charts and all results", async ({ page }) => {
  await page.goto("/#jakosc");
  await expect(page.getByRole("img", { name: /Cena obu zestawów/ })).toBeVisible();
  await page.getByText("Wszystkie wyniki w tabeli").click();
  await expect(page.locator("tbody tr")).toHaveCount(cases.length);
  await page.screenshot({ path: "test-results/6-quality.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const view of ["jakosc", "architektura"]) {
    await page.goto(`/#${view}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }
});

test("somebody without a session is sent to the login, and the API says why it refuses", async ({ playwright, baseURL }) => {
  const visitor = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const page = await visitor.get("/", { maxRedirects: 0 });
  expect([page.status(), page.headers().location]).toEqual([307, expect.stringContaining("/login?to=")]);
  const state = await visitor.get("/api/state");
  expect([state.status(), await state.json()]).toEqual([401, { error: "Zaloguj się albo odśwież stronę." }]);
  await visitor.dispose();
});
