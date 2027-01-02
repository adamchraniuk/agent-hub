import { expect, type Page, test } from "@playwright/test";
import { framing, GUEST_STATE, HOST, ownState } from "./setup";

const [WIDE, NARROW, SERVICE, FREE] = ["326201_1.2010.9/36", "326201_1.4119.16/9", "326201_1.4209.93/7", "326201_1.4114.111/4"] as const;
const BESIDE = "326201_1.4119.16/10";
const garden = (x: number, name = "Mój ogród") => ({ corrections: 0, edited: false, layout: { name, priority: "", rationale: "", elements: [
  { id: "terrace", kind: "terrace", label: "Taras", x: 40, y: 25, width: 6, depth: 4, rotation: 0 },
  { id: "bed", kind: "bed", label: "Rabata", x: 50, y: 30, width: 5, depth: 2, rotation: 0, plants: [{ name: "Lawenda", count: 12, spread: 0.4, height: 0.5 }] },
  { id: "table", kind: "furniture", label: "Stół", item: "trampoline", x, y: 25, width: 2, depth: 1, rotation: 0, height: 0.8 }] } });
const task = (id: string, title: string, due: string, more: object = {}) => ({ id, title, person: "Anna, projektantka", due, about: id, done: false, result: "", ...more });

const versions = async (page: Page) => new Map((await (await page.request.get("/api/projects")).json() as { projects: { id: string; version: string }[] }).projects.map((p) => [p.id, p.version]));
async function put(page: Page, id: string, patch: object) {
  const version = (await versions(page)).get(id);
  expect((await page.request.put("/api/project", { data: { id, patch, ...(version && { version }) } })).status()).toBe(200);
}
/** Four projects: a house site, one decided, one without a layout, and a garden that breaks a rule. */
async function four(page: Page) {
  await put(page, FREE, { brief: { buildingType: "dom", minArea: null, wishes: "" }, tasks: [task("map", "Zamówić mapę", "2099-01-15"), task("none", "Zapytać sąsiada", "")] });
  await put(page, WIDE, { skillId: "garden", variants: [garden(400)] });
  await put(page, SERVICE, { decision: { verdict: "hold", reason: "Czekamy.", person: "", at: "2026-12-30" }, tasks: [task("late", "Odebrać wypis", "2020-01-02"), task("old", "Zmierzyć spadek", "2020-01-01", { done: true, result: "Spadek 2%" })] });
  await put(page, NARROW, { name: "Dom dla rodziców", brief: { buildingType: "dom", minArea: null, wishes: "" } });
  expect((await page.request.post("/api/site", { data: { id: NARROW, plots: [NARROW, BESIDE], version: (await versions(page)).get(NARROW), check: false } })).status()).toBe(200);
}
const sheet = (page: Page, name: string) => page.getByTestId("project").filter({ has: page.getByRole("heading", { name, exact: true }) });

test.describe(() => {
  test.use({ storageState: ownState(52) });
  test("an empty list leads to the map", async ({ page }) => {
    await page.goto("/projects");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mapa jest jeszcze pusta");
    await page.getByRole("link", { name: "Wybierz działkę" }).click();
    await expect(page.getByRole("heading", { name: "Wybierz działkę" })).toBeVisible();
    await page.getByRole("link", { name: "Projekty" }).click();
    await page.getByRole("link", { name: "Zadania" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nie ma jeszcze zadań");
  });
});

test.describe(() => {
  test.use({ storageState: ownState(53) });
  test("the project that breaks a rule is the large sheet, the others stand in one scale, and a search finds them by name, number and place", async ({ page }) => {
    await four(page);
    const outside: string[] = [];
    page.on("request", (r) => { if (!r.url().startsWith("http://127.0.0.1")) outside.push(r.url()); });
    await page.goto("/projects");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("1 projekt łamie zasady");
    const first = page.getByTestId("first");
    await expect(first.getByRole("heading")).toHaveText("Działka 2010.9/36");
    await expect(first.locator(".mark")).toContainText("Wszystko mieści się na działce");
    await expect(first.locator(".marked")).toHaveCount(1);
    await expect(page.getByTestId("project")).toHaveCount(3);
    await expect(sheet(page, "Dom dla rodziców")).toContainText("Działki 4119.16/9, 4119.16/10");
    await expect(sheet(page, "Dom dla rodziców").locator(".parts")).toHaveCount(1);
    await expect(sheet(page, "Dom dla rodziców")).toContainText("Bez układu");
    await expect(sheet(page, "Działka 4209.93/7")).toContainText("Wstrzymane");
    const scales = await page.getByTestId("project").locator("svg").evaluateAll((all) => all.map((svg) => (svg as unknown as SVGSVGElement).getScreenCTM()!.a));
    expect(Math.max(...scales) - Math.min(...scales)).toBeLessThan(0.01);
    await page.screenshot({ path: "test-results/90-projects.png", fullPage: true });

    const search = page.getByRole("searchbox");
    for (const [words, found] of [["rodzic", 1], ["93/7", 1], ["16/10", 1], ["szczecin", 4], ["nie ma takiej", 0]] as const) {
      await search.fill(words);
      await expect(page.getByTestId("project")).toHaveCount(found);
    }
    await expect(page.getByText("Żaden projekt nie pasuje")).toBeVisible();
    await search.fill("");
    await first.getByRole("heading").getByRole("link").click();
    await page.getByRole("tab", { name: /Projekt/ }).click();
    await expect(page.getByTestId("rules-state")).toContainText("Naruszone");
    expect(outside).toEqual([]);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(54) });
  test("a name is given in the list and in the editor, and another tab shows it and the lost state at once", async ({ page, context }) => {
    await put(page, WIDE, { skillId: "garden", variants: [garden(400)] });
    await put(page, FREE, { brief: { buildingType: "dom", minArea: null, wishes: "" } });
    await page.goto("/projects");
    const other = await context.newPage();
    await other.goto("/projects");
    await expect(other.getByTestId("first")).toContainText("Wszystko mieści się na działce");

    const card = sheet(page, "Działka 4114.111/4");
    await card.getByRole("button", { name: /^Zmień nazwę/ }).click();
    const field = card.getByRole("textbox", { name: "Nazwa projektu" });
    await expect(field).toBeFocused();
    await field.fill("Nie ta");
    await field.press("Escape");
    await expect(card.getByRole("button", { name: /^Zmień nazwę/ })).toBeFocused();
    await card.getByRole("button", { name: /^Zmień nazwę/ }).press("Enter");
    await field.fill("Letni dom");
    await field.press("Enter");
    await expect(page.getByRole("heading", { name: "Letni dom" })).toBeVisible();
    await expect(other.getByRole("heading", { name: "Letni dom" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Zmień nazwę: Letni dom" })).toBeFocused();

    const editor = await context.newPage();
    await editor.goto(`/?parcel=${encodeURIComponent(FREE)}`);
    await expect(editor.getByRole("heading", { level: 1 })).toHaveText("Letni dom");
    await editor.getByLabel("Nazwa projektu").fill("Zimowy dom");
    await expect(other.getByRole("heading", { name: "Zimowy dom" })).toBeVisible();

    await other.route("**/api/projects/states", () => {});
    await editor.goto(`/?parcel=${encodeURIComponent(WIDE)}`);
    await editor.getByLabel("Nazwa projektu").fill("Ogród");
    await expect(other.getByRole("heading", { name: "Ogród" })).toBeVisible();
    await expect(other.getByText("Zasady jeszcze niepoliczone")).toBeVisible();
    await expect(other.getByText("Wszystko mieści się na działce")).toHaveCount(0);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(59) });
  test("leaving the page stops the counting", async ({ page }) => {
    await put(page, WIDE, { skillId: "garden", variants: [garden(401)] });
    await page.route("**/api/projects/states", () => {});
    const asked = page.waitForRequest("**/api/projects/states");
    await page.goto("/projects");
    const request = await asked;
    await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
    await expect.poll(() => request.failure()?.errorText).toContain("ABORTED");
  });
});

test.describe(() => {
  test.use({ storageState: ownState(58) });
  test("a renamed project that moves to the large sheet keeps the focus, and a rename after a change elsewhere is refused", async ({ page }) => {
    await put(page, WIDE, { name: "Pierwszy" });
    await put(page, FREE, { name: "Drugi" });
    await page.goto("/projects");
    await expect(page.getByTestId("first")).toContainText("Drugi");
    await page.getByRole("button", { name: "Zmień nazwę: Pierwszy" }).click();
    await page.getByRole("textbox", { name: "Nazwa projektu" }).fill("Nowy");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("first").getByRole("button", { name: "Zmień nazwę: Nowy" })).toBeFocused();
    await put(page, WIDE, { name: "Z innego okna" });
    await page.getByTestId("first").getByRole("button", { name: /^Zmień nazwę/ }).click();
    await page.getByRole("textbox", { name: "Nazwa projektu" }).fill("Stara karta");
    await page.keyboard.press("Enter");
    await expect(page.locator(".error")).toContainText("Projekt zmienił się w międzyczasie");
    await expect(page.getByTestId("first").getByRole("heading")).toHaveText("Z innego okna");
  });
});

test.describe(() => {
  test.use({ storageState: ownState(55) });
  test("tasks of all plots stand by date, one is done with a result and Enter, and comes back with it", async ({ page }) => {
    await four(page);
    await page.goto("/projects/tasks");
    const todo = page.getByRole("list", { name: "Do zrobienia" }).getByTestId("task");
    await expect(todo.locator("b")).toHaveText(["Odebrać wypis", "Zamówić mapę", "Zapytać sąsiada"]);
    await expect(todo.first().locator("time")).toHaveText("2 sty 2020, po terminie");
    await expect(todo.last()).toContainText("bez terminu");
    await todo.first().getByRole("button", { name: /^Zrobione/ }).click();
    const result = todo.first().getByRole("textbox", { name: "Wynik" });
    await expect(result).toBeFocused();
    await expect(todo.first().getByRole("button", { name: "Zapisz" })).toBeDisabled();
    await result.fill("Wypis jest w teczce");
    await page.screenshot({ path: "test-results/91-task.png" });
    await result.press("Enter");
    const done = page.getByRole("list", { name: "Zrobione" }).getByTestId("task");
    await expect(done).toHaveCount(2);
    await expect(page.getByText("Zrobione: Odebrać wypis.")).toBeFocused();
    await expect(todo).toHaveCount(2);
    await done.first().getByRole("button", { name: /^Przywróć/ }).click();
    await expect(todo).toHaveCount(3);
    await todo.first().getByRole("button", { name: /^Zrobione/ }).click();
    await expect(todo.first().getByRole("textbox")).toHaveValue("Wypis jest w teczce");
    await page.reload();
    await expect(todo).toHaveCount(3);
    await todo.first().getByRole("link").click();
    await expect(page.getByTestId("area")).toBeVisible();
  });
});

test.describe(() => {
  test.use({ storageState: GUEST_STATE });
  test("a guest has the list of their own projects only in the frame of the hub", async ({ page, baseURL }) => {
    await page.goto("/projects");
    await expect(page.getByRole("heading", { level: 1, name: /Mapa|Projekty|zasady/ })).toHaveCount(0);
    await put(page, FREE, { name: "Mój pierwszy" });
    await page.goto(HOST + framing(`${baseURL}/projects?embed=1`));
    const frame = page.frameLocator("iframe");
    await expect(frame.getByRole("heading", { name: "Mój pierwszy" })).toBeVisible();
    await frame.getByRole("link", { name: "Zadania" }).click();
    await expect(frame.getByRole("heading", { name: "Nie ma jeszcze zadań" })).toBeVisible();
    await frame.getByRole("link", { name: "Projekty" }).click();
    await frame.getByTestId("first").getByRole("heading").getByRole("link").click();
    await expect(frame.getByLabel("Nazwa projektu")).toHaveValue("Mój pierwszy");
  });
});

for (const [language, width, n] of [["pl", 380, 56], ["en", 380, 57]] as const) test.describe(() => {
  test.use({ storageState: ownState(n), viewport: { width, height: 800 }, hasTouch: true, isMobile: true });
  test(`on a phone everything fits and is large enough for a finger, ${language}`, async ({ page, context }) => {
    await four(page);
    await context.addCookies([{ name: "agent-hub.language", value: language, domain: "127.0.0.1", path: "/" }]);
    for (const path of ["/projects", "/projects/tasks"]) {
      await page.goto(path);
      await expect(page.getByTestId("task").first()).toBeVisible();
      if (path === "/projects") await expect(page.getByTestId("first").locator(".mark")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const small = await page.locator(".projects :is(button, input, summary, .desk-top a)").evaluateAll((all) => all.filter((e) => e.checkVisibility() && e.getBoundingClientRect().height < 44).map((e) => e.outerHTML.slice(0, 90)));
      expect(small).toEqual([]);
      if (path !== "/projects") await page.getByTestId("task").first().getByRole("button").click();
      const unreadable = await page.locator(".projects :is(input, button, summary)").evaluateAll((all) => all.filter((e) => e.checkVisibility() && getComputedStyle(e).color === getComputedStyle(e).backgroundColor).map((e) => e.outerHTML.slice(0, 90)));
      expect(unreadable).toEqual([]);
      if (language === "en") expect(await page.locator(".projects").innerText()).not.toMatch(/Złaman|Zadani|zmiana|Zmień|Projekty/);
      await page.screenshot({ path: `test-results/92-phone-${language}-${path.length}.png`, fullPage: true });
    }
  });
});
