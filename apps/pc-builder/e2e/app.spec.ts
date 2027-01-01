import { expect, type Locator, type Page } from "@playwright/test";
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
const POWER = "Najwięcej mocy w budżecie";
/** The parts of a build, from the comparison. */
const edit = async (page: Page, name = POWER) => {
  await page.getByRole("button", { name: `Zmień części: ${name}` }).click();
  return page.getByRole("article", { name });
};
const change = (slot: Locator) => slot.getByRole("button", { name: /^Zmień: / });
const options = (slot: Locator) => slot.getByRole("list", { name: /do wyboru$/ }).getByRole("button");
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("from a description to two builds, a swap, a fit and a shopping list", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await ask(page, "Komputer do gier w 1440p, do 20000 zł");
  await expect(page.getByLabel("Budżet (zł)")).toHaveValue("20000");
  await propose(page);
  const builds = page.getByTestId("build");
  await expect(builds).toHaveCount(2);
  await page.screenshot({ path: "test-results/1-builds.png", fullPage: true });
  const first = await edit(page);
  await expect(first.locator(".verdict")).not.toHaveClass(/bad/);

  const box = first.getByTestId("slot-case");
  await change(box).click();
  await options(box).and(page.locator("[data-fit=bad]")).first().click();
  await expect(first.locator(".verdict")).toHaveClass(/bad/);
  await expect(box).toContainText("Twój wybór");
  await page.screenshot({ path: "test-results/2-swap.png", fullPage: true });
  await first.getByRole("button", { name: "Cofnij: Obudowa" }).click();
  await expect(first.locator(".verdict")).not.toHaveClass(/bad/);

  const cpu = first.getByTestId("slot-cpu");
  await change(cpu).click();
  await options(cpu).filter({ hasText: "Ryzen 7 9700X" }).click();
  await expect(cpu.locator(".part")).toContainText("Ryzen 7 9700X");
  await first.getByRole("button", { name: "Dopasuj resztę do moich zmian" }).click();
  await expect(first.locator(".verdict")).not.toHaveClass(/bad/);
  await expect(cpu.locator(".part")).toContainText("Ryzen 7 9700X");

  await change(cpu).click();
  await options(cpu).filter({ hasText: "Ryzen 5 8600G" }).click();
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
  const first = await edit(page);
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
  await expect(page.locator("p.issue")).toContainText("a tu wychodzi 300 zł");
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
  page.once("dialog", (question) => question.accept());
  await page.getByRole("button", { name: "Zacznij od nowa" }).click();
  await expect(page.getByLabel(/Napisz zwykłymi słowami/)).toBeFocused();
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
  await edit(page);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("a price from a Polish shop changes the sum, stays after a reload and can be removed", async ({ page }) => {
  await ask(page, "Komputer do gier w 1440p, do 20000 zł");
  await propose(page);
  const first = await edit(page);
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
  await page.getByRole("button", { name: "Zmień potrzeby" }).click();
  await propose(page);
  expect(Object.values((await sent).postDataJSON().prices)).toEqual([3100.5]);
  await expect(page.getByTestId("build")).toHaveCount(2);
  await edit(page);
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

test("the comparison has a row for each part, sums and verdicts, and a part that is the same in both is quieter", async ({ page }) => {
  await ask(page, "Komputer do gier w 1440p, do 20000 zł");
  await propose(page);
  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(10);
  for (const column of await page.getByTestId("build").all()) await expect(column).toContainText(/zł(Pasuje|Do sprawdzenia: \d+)zostaje .+ zł$/);
  const alike = async () => Promise.all((await table.locator("tbody tr:not(.go)").all()).map(async (row) => {
    const [a, b] = await row.getByRole("cell").allTextContents();
    return [(await row.getAttribute("class")) === "same", a === b];
  }));
  for (const [quiet, equal] of await alike()) expect(quiet).toBe(equal);

  const first = await edit(page);
  await expect(page.getByRole("heading", { name: "Zestawy" })).toBeFocused();
  const box = first.getByTestId("slot-case");
  await change(box).click();
  const name = (await options(box).first().locator("b").first().textContent())!;
  await options(box).first().click();
  await page.getByRole("button", { name: "Porównaj" }).click();
  await expect(page.getByTestId("compare-case").getByRole("cell").first()).toContainText(name);
  for (const [quiet, equal] of await alike()) expect(quiet).toBe(equal);
  await page.reload();
  await expect(page.getByTestId("compare-case").getByRole("cell").first()).toContainText(name);
  await edit(page, "Cichy i z zapasem");
  await page.reload();
  await expect(page.getByRole("article", { name: "Cichy i z zapasem" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(1);
});

test("options of a part open in place, and each says its difference in price and what it breaks", async ({ page }) => {
  await ask(page, "Komputer do gier w 1440p, do 20000 zł");
  await propose(page);
  const first = await edit(page);
  const slot = first.getByTestId("slot-motherboard");
  const amount = async (at: Locator) => Number((await at.textContent())!.replace("−", "-").replace(/[^\d,-]/g, "").replace(",", "."));
  const total = first.locator(".total strong");
  await change(slot).click();
  await expect(options(slot).first()).toBeVisible();
  const clashing = options(slot).and(page.locator("[data-fit=bad]"));
  await expect(clashing.filter({ hasText: "Gniazdo procesora" }).first()).toContainText(/Złamie regułę: Gniazdo procesora.*Procesor .+, płyta .+\./);
  const good = options(slot).and(page.locator(":not([data-fit=bad])")).filter({ hasText: /[+−]/ }).first();
  const [before, difference] = [await amount(total), await amount(good.locator(".num b"))];
  await page.screenshot({ path: "test-results/7-options.png", fullPage: true });
  await good.click();
  await expect(options(slot)).toHaveCount(0);
  await expect(change(slot)).toBeFocused();
  await expect.poll(() => amount(total)).toBeCloseTo(before + difference, 1);
  await first.getByRole("button", { name: "Cofnij: Płyta główna" }).click();
  await expect.poll(() => amount(total)).toBeCloseTo(before, 1);

  await change(first.getByTestId("slot-ram")).click();
  await expect(options(slot)).toHaveCount(0);
  await expect(options(first.getByTestId("slot-ram")).filter({ hasText: "Pasuje do zestawu" }).first()).toBeVisible();

  await change(slot).click();
  const socket = clashing.filter({ hasText: "Gniazdo procesora" }).first();
  await socket.click();
  await expect(first.getByTestId("rule-socket")).toHaveClass("fail");
  await change(slot).click();
  await expect(clashing.filter({ hasText: "Gniazdo procesora" }).first()).toBeVisible();
});

test("a part without a price says so instead of a difference", async ({ page }) => {
  await page.route("**/api/state", async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    for (const part of state.catalog) if (part.kind === "case") part.price = null;
    await route.fulfill({ response, json: state });
  });
  await page.reload();
  await ask(page, "Do internetu, 20000 zł");
  await propose(page);
  const first = await edit(page);
  const slot = first.getByTestId("slot-case");
  await change(slot).click();
  for (const option of await options(slot).all()) await expect(option.locator(".num")).toHaveText("brak ceny");
  await expect(slot.locator(".price")).toHaveText("brak ceny");
  await expect(first.locator(".total")).toHaveText("brak ceny");
});

test("the needs fold to one line when the builds are there, and open again", async ({ page }) => {
  await ask(page, "Cichy komputer do gier w 1440p, do 20000 zł, mam już obudowę");
  await propose(page);
  const line = page.getByTestId("needs-line");
  await expect(line).toContainText("gry · do 20 000 zł · 1440p · cichy · już mam: obudowa");
  const budget = page.getByLabel("Budżet (zł)");
  await expect(budget).toBeHidden();
  await line.getByRole("button", { name: "Zmień potrzeby" }).click();
  await budget.fill("900");
  await budget.blur();
  await expect(line).toContainText("do 900 zł");
  await expect(page.getByTestId("build").first()).toContainText("ponad budżet");
  await line.getByRole("button", { name: "Zwiń potrzeby" }).click();
  await expect(budget).toBeHidden();
  await expect(page.getByTestId("build")).toHaveCount(2);
});

test("a start again asks first, and a refusal keeps the work and the typed request", async ({ page }) => {
  await ask(page, "Do internetu, 20000 zł");
  await propose(page);
  const first = await edit(page);
  await first.getByLabel("Co zmienić").fill("Ciszej");
  await page.getByRole("group", { name: "Zestaw", exact: true }).getByRole("button", { name: "Cichy i z zapasem" }).click();
  await page.getByRole("group", { name: "Zestaw", exact: true }).getByRole("button", { name: POWER }).click();
  await expect(first.getByLabel("Co zmienić")).toHaveValue("Ciszej");
  let asked = "";
  page.once("dialog", (question) => { asked = question.message(); void question.dismiss(); });
  await page.getByRole("button", { name: "Zacznij od nowa" }).click();
  expect(asked).toContain("Usunąć opis, potrzeby i zestawy?");
  await expect(first.getByLabel("Co zmienić")).toHaveValue("Ciszej");
  page.once("dialog", (question) => question.accept());
  await page.getByRole("button", { name: "Zacznij od nowa" }).click();
  await expect(page.getByTestId("needs-line")).toHaveCount(0);
  await expect(page.getByLabel(/Napisz zwykłymi słowami/)).toHaveValue("");
});

test("the mode is chosen in the settings, stays after a reload and colours the charts and the graph too", async ({ page }) => {
  const ground = () => page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor);
  await page.getByText("Ola", { exact: true }).click();
  await page.getByRole("button", { name: "Ciemny" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  expect(await ground()).toBe("rgb(19, 26, 23)");
  await page.goto("/#jakosc");
  expect(await page.locator(".chart .name").first().evaluate((text) => getComputedStyle(text).fill)).toBe("rgb(233, 240, 236)");
  await page.goto("/#architektura");
  expect(await page.locator(".agent-graph .kind-route .body").first().evaluate((box) => getComputedStyle(box).fill)).toBe("rgb(28, 37, 33)");
  await page.context().clearCookies({ name: "agent-hub.mode" });
});

test("on a phone the sum and the verdict stay in sight, controls are large enough, and the comparison can be read", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ask(page, "Komputer do gier w 1440p, do 20000 zł, mam już obudowę");
  await propose(page);
  const small = () => page.locator("button:visible, a:visible, select:visible, summary:visible, input:not([type=checkbox]):visible, label.c:visible").evaluateAll((all) => all.filter((one) => one.getBoundingClientRect().height < 43.5).map((one) => one.textContent));
  await expect(page.getByTestId("compare-storage")).toBeVisible();
  expect([await small(), await sideways(page)]).toEqual([[], 0]);
  await page.getByTestId("compare-cooler").scrollIntoViewIfNeeded();
  for (const column of await page.getByTestId("build").all()) await expect(column.locator("strong")).toBeInViewport();
  const widths = await page.getByTestId("compare-cpu").getByRole("cell").evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().width));
  for (const width of widths) expect(width).toBeGreaterThan(150);

  const first = await edit(page);
  await change(first.getByTestId("slot-psu")).click();
  await first.getByTestId("slot-psu").getByRole("button", { name: /Wpisz cenę/ }).click();
  expect([await small(), await sideways(page)]).toEqual([[], 0]);
  const glance = first.locator(".glance");
  await first.getByTestId("slot-motherboard").scrollIntoViewIfNeeded();
  await expect(glance).toBeInViewport({ ratio: 1 });
  await expect(glance).toContainText(/zł(Pasuje|Do sprawdzenia: \d+)/);
  await glance.getByRole("button", { name: "Podsumowanie" }).click();
  await expect(first.locator(".verdict")).toBeInViewport();
  await page.getByRole("button", { name: "Zmień potrzeby" }).click();
  expect([await small(), await sideways(page)]).toEqual([[], 0]);
});

test("somebody without a session is sent to the login, and the API says why it refuses", async ({ playwright, baseURL }) => {
  const visitor = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const page = await visitor.get("/", { maxRedirects: 0 });
  expect([page.status(), page.headers().location]).toEqual([307, expect.stringContaining("/login?to=")]);
  const state = await visitor.get("/api/state");
  expect([state.status(), await state.json()]).toEqual([401, { error: "Zaloguj się albo odśwież stronę." }]);
  await visitor.dispose();
});

test("the same drawing stands over the parts, another budget is tried without a model, and what is taken can be undone", async ({ page }) => {
  await ask(page, "Komputer do gier w 1440p, do 12000 zł");
  await propose(page);
  const first = await edit(page);
  const drawing = page.getByRole("img", { name: /^Rysunek montażowy/ });
  const slider = page.getByRole("slider", { name: "A gdyby budżet był" });
  await expect(drawing).toHaveCount(1);
  await expect(slider).toBeEnabled();
  const now = () => first.locator(".slots .what b").allInnerTexts();
  const own = await now();
  const asked: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/api/")) asked.push(new URL(request.url()).pathname); });
  const note = page.getByRole("region", { name: "Co się zmienia" });
  const take = note.getByRole("button", { name: /^Weź budżet/ });
  while (!(await take.count())) await slider.press("ArrowRight");
  await expect(first).toBeHidden();
  const list = page.getByRole("list", { name: "Lista części" });
  const wanted = await list.locator("li:not(.total) strong").allInnerTexts();
  await page.screenshot({ path: "test-results/5-trial.png", fullPage: true });
  expect(asked).toEqual([]);
  await take.click();
  await expect(first).toBeVisible();
  expect((await now()).filter((name) => name !== "z zestawu procesora")).toEqual(wanted.filter((name) => name !== "Z zestawu procesora"));
  await expect.poll(() => asked).toEqual(["/api/budgets"]);
  await page.getByRole("button", { name: "Cofnij", exact: true }).click();
  await expect(first).toBeVisible();
  expect(await now()).toEqual(own);
  await expect(slider).toHaveAttribute("aria-valuetext", /^12 000 zł\. To zestaw/);
});

test("a part that the person chose stays in every budget, and the slider fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  await ask(page, "Komputer do gier w 1440p, do 12000 zł");
  await propose(page);
  const first = await edit(page);
  const slot = first.getByTestId("slot-storage");
  await change(slot).click();
  await options(slot).and(page.locator("[data-fit=ok]")).first().click();
  const chosen = await slot.locator(".what b").innerText();
  const slider = page.getByRole("slider", { name: "A gdyby budżet był" });
  await expect(slider).toBeEnabled();
  await slider.press("End");
  await expect(page.getByTestId("part-storage")).toContainText(chosen);
  await expect(page.getByTestId("part-storage")).not.toContainText("zmiana");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/6-trial-phone.png", fullPage: true });
});

test("a late answer about the build from before a change does not take the slider away", async ({ page }) => {
  await ask(page, "Komputer do gier w 1440p, do 12000 zł");
  await propose(page);
  let letGo = () => {};
  const held = new Promise<void>((done) => { letGo = done; });
  await page.route("**/api/budgets", async (route) => {
    const response = await route.fetch();
    await held;
    await route.fulfill({ response });
  }, { times: 1 });
  const first = await edit(page);
  const slot = first.getByTestId("slot-storage");
  await change(slot).click();
  await options(slot).and(page.locator("[data-fit=ok]")).first().click();
  const slider = page.getByRole("slider", { name: "A gdyby budżet był" });
  await expect(slider).toBeEnabled();
  const late = page.waitForResponse("**/api/budgets");
  letGo();
  await (await late).finished();
  await slider.press("End");
  await page.getByRole("button", { name: /^Weź budżet/ }).click();
  await expect(page.getByRole("button", { name: "Cofnij", exact: true })).toBeVisible();
});

test("money that the build of now leaves gives a better one for the same budget, which can be taken and undone", async ({ page }) => {
  await ask(page, "Komputer do gier w 1440p, do 12000 zł");
  await propose(page);
  const first = await edit(page);
  const about = page.getByRole("region", { name: "O tym zestawie" });
  const now = () => first.locator(".slots .what b").allInnerTexts();
  const own = await now();
  await expect(about).toContainText("W tym budżecie zmieści się lepszy zestaw.");
  await about.getByRole("button", { name: "Pokaż" }).click();
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", /^12 000 zł\. Zmienione części/);
  const note = page.getByRole("region", { name: "Co się zmienia" });
  await expect(note).toContainText("Zyskujesz");
  await expect(note.getByRole("button", { name: /^Weź budżet/ })).toHaveCount(0);
  await note.getByRole("button", { name: "Wróć do swojego zestawu" }).click();
  expect(await now()).toEqual(own);
  await about.getByRole("button", { name: "Pokaż" }).click();
  await note.getByRole("button", { name: "Weź ten zestaw" }).click();
  await expect(page.getByText("Wzięty lepszy zestaw w tym samym budżecie.")).toBeVisible();
  await expect(page.getByTestId("needs-line")).toContainText("12 000 zł");
  await expect(page.getByRole("slider")).toBeEnabled();
  await expect(about).not.toContainText("lepszy zestaw");
  expect(await now()).not.toEqual(own);
  await page.getByRole("button", { name: "Cofnij", exact: true }).click();
  expect(await now()).toEqual(own);
});
