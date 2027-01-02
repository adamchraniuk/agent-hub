import { expect, type Page, test } from "@playwright/test";

const [RECT, NARROW, SERVICE] = ["326201_1.2010.9/36", "326201_1.4119.16/9", "326201_1.4209.93/7"] as const;
const BESIDE = "326201_1.4119.16/10";
const PLOTS = `http://127.0.0.1:${process.env.PLOTS_TEST_PORT || 3021}`;
const side = (page: Page) => page.getByRole("complementary", { name: "Menu" });
const places = (page: Page) => side(page).getByRole("navigation", { name: "Działki" });
const field = (page: Page) => page.getByRole("textbox", { name: "Wiadomość", exact: true });
const chat = (page: Page) => page.getByRole("region", { name: "Czat" });
const screenOf = (page: Page) => page.frameLocator("iframe");
const title = (page: Page) => screenOf(page).getByRole("heading", { level: 1 });
const count = (page: Page) => places(page).getByRole("link", { name: /^Projekty/ }).locator(".count > span").first();
const at = (page: Page) => { const { pathname, searchParams } = new URL(page.url()); return [pathname, searchParams.get("parcel"), searchParams.get("variant"), searchParams.get("step")].filter(Boolean).join(" "); };
/** The frame keeps this only as long as nobody loads it again. */
const leaveMark = (page: Page) => screenOf(page).locator("body").evaluate(() => { (window as { mark?: true }).mark = true; });
const hasMark = (page: Page) => screenOf(page).locator("body").evaluate(() => (window as { mark?: true }).mark === true);
const garden = (x: number, name = "Mój ogród") => ({ corrections: 0, edited: false, layout: { name, priority: "", rationale: "", elements: [
  { id: "terrace", kind: "terrace", label: "Taras", x: 40, y: 25, width: 6, depth: 4, rotation: 0 },
  { id: "table", kind: "furniture", label: "Stół", x, y: 25, width: 2, depth: 1, rotation: 0, height: 0.8 }] } });
interface Listed { id: string; name: string; version: string }
const listed = async (page: Page) => ((await (await page.request.get(`${PLOTS}/api/projects`)).json()) as { projects: Listed[] }).projects;
const versionOf = async (page: Page, id: string) => (await listed(page)).find((p) => p.id === id)?.version;
async function put(page: Page, id: string, patch: object) {
  const version = await versionOf(page, id);
  expect((await page.request.put(`${PLOTS}/api/project`, { data: { id, patch, ...(version && { version }) } })).status()).toBe(200);
}
const broken = (page: Page) => put(page, RECT, { name: "Ogród babci", skillId: "garden", variants: [garden(400), garden(400, "Drugi")] });
const open = (id: string, more = "") => `/apps/plots/projects?parcel=${encodeURIComponent(id)}${more}`;

// Each test is a guest of its own.
test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(async ({ page }) => {
  await page.route(/geoportal\.gov\.pl|gugik\.gov\.pl|openstreetmap\.org/, (route) => route.abort());
  await page.goto("/");
  // The guest gets an account with the first page, and the agent knows it from then on.
  await expect(side(page).getByRole("navigation", { name: "Aplikacje" })).toBeVisible();
});

test("a guest goes through the places of the plots, and reload, Back and Forward keep them without loading the screen again", async ({ page }) => {
  await broken(page);
  await put(page, NARROW, { name: "Dom dla rodziców", tasks: [{ id: "map", title: "Zamówić mapę", person: "Anna", due: "2099-01-15", about: "map", done: false, result: "" }] });
  expect((await page.request.post(`${PLOTS}/api/site`, { data: { id: NARROW, plots: [NARROW, BESIDE], version: await versionOf(page, NARROW), check: false } })).status()).toBe(200);
  await side(page).getByRole("navigation", { name: "Aplikacje" }).getByRole("link", { name: /^Działki/ }).click();
  await expect(title(page)).toHaveText("1 projekt łamie zasady");
  await expect(screenOf(page).getByRole("navigation", { name: "Miejsca" })).toHaveCount(0);
  await expect(count(page)).toHaveText("1");
  await leaveMark(page);

  await screenOf(page).getByTestId("project").getByRole("heading", { name: "Dom dla rodziców" }).click();
  await expect(title(page)).toHaveText("Dom dla rodziców");
  await expect.poll(() => at(page)).toBe(`/apps/plots/projects ${NARROW} card`);
  await expect(page.locator(".subject")).toContainText("Dotyczy: Dom dla rodziców");
  await screenOf(page).getByRole("tab", { name: /Plan/ }).click();
  await expect.poll(() => at(page)).toBe(`/apps/plots/projects ${NARROW} plan`);
  await places(page).getByRole("link", { name: "Zadania" }).click();
  await expect(title(page)).toHaveText("Zadania ze wszystkich działek");
  await expect(page.locator(".subject")).toHaveCount(0);

  await page.goBack();
  await expect(title(page)).toHaveText("Dom dla rodziców");
  await expect(screenOf(page).getByRole("tab", { name: /Plan/ })).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(title(page)).toHaveText("1 projekt łamie zasady");
  await page.goForward();
  await expect(title(page)).toHaveText("Dom dla rodziców");
  expect(await hasMark(page)).toBe(true);
  await page.reload();
  await expect(screenOf(page).getByRole("tab", { name: /Plan/ })).toHaveAttribute("aria-selected", "true");

  await places(page).getByRole("link", { name: /^Projekty/ }).click();
  const link = screenOf(page).getByTestId("first").getByRole("heading").getByRole("link");
  await expect(link).toHaveAttribute("href", new RegExp(`:3041/apps/plots/projects\\?parcel=${encodeURIComponent(RECT)}&variant=0&step=design$`));
  await link.press("Enter");
  await expect.poll(() => at(page)).toBe(`/apps/plots/projects ${RECT} 0 design`);
});

test("the column and the heading count the same, in two tabs at once, and a corrected project leaves both", async ({ page, context }) => {
  await broken(page);
  await put(page, SERVICE, { skillId: "garden", variants: [garden(400)] });
  await page.goto("/apps/plots/projects");
  await expect(title(page)).toHaveText("2 projekty łamią zasady");
  await expect(count(page)).toHaveText("2");
  const other = await context.newPage();
  await other.goto(open(SERVICE, "&step=decision"));
  await screenOf(other).getByLabel("Powód").fill("Czekamy na geodetę.");
  await screenOf(other).getByRole("button", { name: "Zapisz decyzję" }).click();
  await expect(count(other)).toHaveText("1");
  await expect(title(page)).toHaveText("1 projekt łamie zasady");
  await expect(count(page)).toHaveText("1");
});

test("until all are counted neither the heading nor the column shows a number", async ({ page }) => {
  test.setTimeout(120_000);
  await broken(page);
  // The counting here is too quick to be seen, so its answers are held.
  let held = true;
  await page.context().route("**/api/projects/states", async (route) => { while (held) await new Promise((done) => setTimeout(done, 50)); await route.continue().catch(() => {}); });
  let asked = 0;
  await page.context().route("**/api/waiting/parcel", async (route) => { asked++; if (held) await route.fulfill({ json: { things: [], counting: true } }); else await route.continue(); });
  await put(page, SERVICE, { skillId: "garden", variants: [garden(400)] });
  await page.goto("/apps/plots/projects");
  await expect(title(page)).toHaveText("Projekty działek");
  await expect.poll(() => asked).toBeGreaterThan(3);
  await expect(places(page).locator(".count")).toHaveCount(0);
  held = false;
  await expect(title(page)).toHaveText("2 projekty łamią zasady");
  await expect(count(page)).toHaveText("2");
});

test("a question is about the open project, its answer names it, the editor waits only with changes, and a card leads to another project", async ({ page }) => {
  await broken(page);
  await put(page, NARROW, { name: "Dom dla rodziców" });
  await page.goto("/apps/plots/projects");
  await field(page).fill(`Pokaż działkę ${NARROW}`);
  await field(page).press("Enter");
  await expect(chat(page).getByRole("button", { name: "Otwórz działkę" })).toBeVisible();
  await expect(title(page)).toHaveText("1 projekt łamie zasady");

  await page.goto(`${open(RECT, "&variant=1&step=design")}&c=${new URL(page.url()).searchParams.get("c")}`);
  await expect(page.locator(".subject")).toContainText("Dotyczy: Ogród babci");
  await field(page).fill("Usuń stół");
  await field(page).press("Enter");
  await expect(chat(page).getByText(/\(Ogród babci, działka 326201_1\.2010\.9\/36\)/)).toBeVisible();
  const projects = await listed(page);
  expect(projects.map(({ id }) => id).sort()).toEqual([RECT, NARROW].sort());

  await chat(page).getByRole("button", { name: "Otwórz działkę" }).first().click();
  await expect(title(page)).toHaveText("Dom dla rodziców");
  await expect.poll(() => at(page)).toBe(`/apps/plots/projects ${NARROW} card`);
  await expect(page.locator(".subject")).toContainText("Dotyczy: Dom dla rodziców");
});

test("the project of somebody else and an unknown number give a plain answer and make no project", async ({ page, browser }) => {
  await broken(page);
  const before = await listed(page);
  const other = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await other.goto("/");
  await expect(side(other).getByRole("navigation", { name: "Aplikacje" })).toBeVisible();
  // For an unknown plot the server would ask the public register too.
  await other.route((url) => url.pathname === "/api/parcel" && url.searchParams.get("id") === "326201_1.9999.1", (route) => route.fulfill({ status: 404, json: { error: "Rejestr nie ma działki 326201_1.9999.1." } }));
  for (const [id, text] of [[RECT, "Zaprojektuj ogród z tarasem"], ["326201_1.9999.1", "Ile ma działka?"]] as const) {
    await other.goto(open(id));
    await field(other).fill(text);
    await field(other).press("Enter");
    await expect(chat(other).getByText(`Nie masz projektu działki ${id}, więc niczego nie zmieniam.`)).toBeVisible();
  }
  expect(await listed(other)).toEqual([]);
  expect(await listed(page)).toEqual(before);
  await other.context().close();
});

test("a plot chosen on the map becomes a project with an address of its own, and the next question is about it", async ({ page }) => {
  // The search asks the public register for a number, and the tests ask no public service.
  const outline = [[[14.6885, 53.3925], [14.689, 53.3925], [14.689, 53.393], [14.6885, 53.3925]]];
  await page.route("**/api/find**", (route) => route.fulfill({ json: { places: [{ id: NARROW, label: NARROW, where: "obręb Dąbie 119, Szczecin", outline }], area: null, problem: "" } }));
  await page.goto("/apps/plots/projects");
  await expect(title(page)).toHaveText("Mapa jest jeszcze pusta");
  await screenOf(page).getByRole("link", { name: "Wybierz działkę" }).click();
  await expect.poll(() => at(page)).toBe("/apps/plots/new");
  await screenOf(page).getByRole("searchbox").or(screenOf(page).getByRole("textbox", { name: "Adres, współrzędne albo numer działki" })).fill(NARROW);
  await screenOf(page).getByRole("button", { name: "Znajdź" }).click();
  await screenOf(page).getByRole("button", { name: "Analizuj tę działkę" }).click();
  await expect.poll(() => at(page)).toBe(`/apps/plots/projects ${NARROW} card`);
  await expect.poll(async () => (await listed(page)).map(({ id }) => id)).toEqual([NARROW]);
  await expect(page.locator(".subject")).toContainText("Dotyczy: Działka 16/9");
  await page.goBack();
  await expect(screenOf(page).getByTestId("map")).toBeVisible();
  await places(page).getByRole("link", { name: /^Projekty/ }).click();
  await expect(screenOf(page).getByTestId("first").getByRole("heading")).toHaveText("Działka 16/9");
});

test("the last change is saved on the way out, and one that cannot be saved is asked about", async ({ page }) => {
  await put(page, NARROW, { name: "Dom" });
  await page.goto(open(NARROW, "&step=card"));
  const rename = (name: string) => screenOf(page).getByLabel("Nazwa projektu").fill(name);
  await expect(title(page)).toHaveText("Dom");
  await rename("Dom letni");
  await places(page).getByRole("link", { name: "Zadania" }).click();
  await expect(title(page)).toHaveText("Nie ma jeszcze zadań");
  expect((await listed(page))[0]!.name).toBe("Dom letni");

  await page.goBack();
  await expect(title(page)).toHaveText("Dom letni");
  await page.context().route("**/api/project", (route) => route.abort());
  const said: string[] = [];
  let leaves = false;
  page.on("dialog", (dialog) => { said.push(dialog.message()); void (leaves ? dialog.accept() : dialog.dismiss()); });
  await rename("Dom zimowy");
  await expect(screenOf(page).getByText("Ostatnie zmiany nie są zapisane.")).toBeVisible();
  await places(page).getByRole("link", { name: "Zadania" }).click();
  await expect.poll(() => said.length).toBe(1);
  await expect(title(page)).toHaveText("Dom zimowy");
  expect(at(page)).toBe(`/apps/plots/projects ${NARROW} card`);
  leaves = true;
  await places(page).getByRole("link", { name: "Zadania" }).click();
  await expect(title(page)).toHaveText("Nie ma jeszcze zadań");
  await page.context().unroute("**/api/project");
  await page.waitForTimeout(6_000);
  expect((await listed(page))[0]!.name).toBe("Dom letni");
});

test("on a phone the places are a row at the top, and the list, the editor and the field fit", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  await broken(page);
  await page.goto("/apps/plots");
  const row = page.getByRole("main").getByRole("navigation", { name: "Działki" });
  await expect(title(page)).toHaveText("1 projekt łamie zasady");
  const fits = async () => { for (const where of [page.locator("body"), screenOf(page).locator("body")]) expect(await where.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); };
  await fits();
  await screenOf(page).getByTestId("first").getByRole("heading").getByRole("link").click();
  await expect(title(page)).toHaveText("Ogród babci");
  await expect(screenOf(page).getByTestId("drawing")).toBeVisible();
  await fits();
  await row.getByRole("link", { name: "Nowa działka" }).click();
  await expect(screenOf(page).getByTestId("map")).toBeVisible();
  await fits();
});
