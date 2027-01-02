import { expect, type Page, test } from "@playwright/test";
import { plotWaits } from "../src/testing/desk";

const AGENTS = "http://127.0.0.1:3042";
const PLOT = "326201_1.4119.16/9";
const side = (page: Page) => page.getByRole("complementary", { name: "Menu" });
const places = (page: Page) => side(page).getByRole("navigation", { name: "Działki" });
const field = (page: Page) => page.getByRole("textbox", { name: "Wiadomość", exact: true });
const chat = (page: Page) => page.getByRole("region", { name: "Czat" });
const heading = (page: Page) => page.frameLocator("iframe").getByRole("heading");
const last = async (page: Page) => ((await (await page.request.get(`${AGENTS}/stats`)).json()) as { bodies: { path: string; body: object }[] }).bodies.findLast(({ path }) => path.endsWith("/chat"));
const ended = (page: Page) => expect.poll(async () => ((await (await page.request.get("/api/conversations")).json()) as { active: boolean }[]).some(({ active }) => active)).toBe(false);
const ask = async (page: Page, text: string) => {
  await field(page).fill(text);
  await field(page).press("Enter");
  await expect.poll(async () => (await last(page))?.body).toMatchObject({ text });
  await ended(page);
  return (await last(page))!;
};

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(async ({ page }) => {
  await page.request.get(`${AGENTS}/reset`);
  await page.goto("/");
});

test("the plots are an app for a guest too: their places have addresses, and another place closes the open project", async ({ page }) => {
  await side(page).getByRole("navigation", { name: "Aplikacje" }).getByRole("link", { name: /^Działki/ }).click();
  await expect(page).toHaveURL(/\/apps\/plots\/projects$/);
  await expect(page).toHaveTitle("Działki · Agent Hub");
  await expect(places(page).getByRole("link")).toHaveText([/^Projekty/, /^Zadania/]);
  await page.frameLocator("iframe").getByRole("button", { name: "Otwórz projekt" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects\\?parcel=${encodeURIComponent(PLOT)}&step=design$`));
  await places(page).getByRole("link", { name: "Zadania" }).click();
  await expect(page).toHaveURL(/\/apps\/plots\/tasks$/);
  await expect(heading(page)).toHaveText("zadania");
  await page.goBack();
  await expect(heading(page)).toHaveText(`projekt ${PLOT} wariant 0`);
  await side(page).getByRole("link", { name: "Nowa działka" }).click();
  await expect(heading(page)).toHaveText("mapa");
  await page.goto("/apps/plots/projects?parcel=https://example.com&variant=x&step=design");
  await expect(heading(page)).toHaveText("projekty");
});

test("a question goes with the open project, which is named at the field, and without it when the person says so", async ({ page }) => {
  await page.goto("/apps/plots/projects");
  const about = page.locator(".subject");
  await expect(heading(page)).toHaveText("projekty");
  await expect(about).toHaveCount(0);
  await page.frameLocator("iframe").getByRole("button", { name: "Otwórz projekt" }).click();
  await expect(about).toContainText("Dotyczy: Dom dla rodziców");
  await page.frameLocator("iframe").getByRole("button", { name: "Wariant 2" }).click();
  await expect(page).toHaveURL(/variant=1/);
  expect(await ask(page, "Ile ma działka?")).toMatchObject({ path: "/parcel/api/agent/chat", body: { open: PLOT, selected: 1 } });

  await about.getByRole("button", { name: "Zapytaj bez projektu: Dom dla rodziców" }).press("Enter");
  await expect(field(page)).toBeFocused();
  await expect(about).not.toContainText("Dotyczy");
  expect((await ask(page, "Pokaż inną działkę")).body).not.toHaveProperty("open");
  await about.getByRole("button", { name: "Zapytaj o: Dom dla rodziców" }).click();
  await expect(about).toContainText("Dotyczy");

  await about.getByRole("button", { name: /^Zapytaj bez/ }).click();
  await places(page).getByRole("link", { name: /^Projekty/ }).click();
  await expect(about).toHaveCount(0);
  await page.goBack();
  await expect(about).toContainText("Dotyczy: Dom dla rodziców");
});

test("a card leads the page to its plot only when it is pressed, also an earlier one, and its map to the new plot", async ({ page }) => {
  await page.goto("/apps/plots/tasks");
  await expect(heading(page)).toHaveText("zadania");
  await ask(page, `Pokaż działkę ${PLOT}`);
  await expect(chat(page).getByRole("button", { name: "Otwórz działkę" })).toBeVisible();
  await expect(heading(page)).toHaveText("zadania");
  await ask(page, "Chcę wybrać inną działkę");
  await chat(page).getByRole("button", { name: "Otwórz działkę" }).click();
  await expect(page).toHaveURL(/\/apps\/plots\/projects\?parcel=.+&c=/);
  await expect(heading(page)).toHaveText(`projekt ${PLOT} wariant 0`);
  await expect(page.locator("iframe")).toHaveCount(1);
  await chat(page).getByRole("button", { name: "Otwórz mapę" }).click();
  await expect(page).toHaveURL(/\/apps\/plots\/new\?c=/);
  await expect(heading(page)).toHaveText(/^mapa/);
});

test("the number of the plots is there only when all are counted, and the hub asks by itself until then", async ({ page }) => {
  const has = (waiting: object) => page.request.post(`${AGENTS}/waiting`, { data: waiting });
  const count = side(page).getByRole("link", { name: /^Działki/ }).locator(".count > span").first();
  const answers: object[] = [];
  page.on("response", (response) => { if (response.url().endsWith("/api/waiting/parcel")) void response.json().then((answer) => answers.push(answer), () => {}); });
  await has({ plots: [plotWaits(), plotWaits({ id: "326201_1.4119.2", plot: "326201_1.4119.2" })], counting: 4 });
  await page.goto("/");
  await expect.poll(() => answers.length).toBeGreaterThan(1);
  await expect(side(page).getByRole("navigation", { name: "Aplikacje" }).locator(".count")).toHaveCount(0);
  await expect(count).toHaveText("2");
  expect(answers.at(-1)).toMatchObject({ matters: 2 });
  await page.goto("/apps/plots/projects");
  await expect(places(page).getByRole("link", { name: /^Projekty/ }).locator(".count > span").first()).toHaveText("2");
  await expect(places(page).getByRole("link", { name: /^Zadania/ }).locator(".count")).toHaveCount(0);
});

test("on a phone the project is named at the field, and nothing goes past the edge", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  await page.goto(`/apps/plots/projects?parcel=${encodeURIComponent(PLOT)}`);
  await expect(page.locator(".subject")).toContainText("Dom dla rodziców");
  const size = (await page.getByRole("button", { name: /^Zapytaj bez/ }).boundingBox())!;
  expect([size.width, size.height]).toEqual([44, 44]);
  expect((await page.locator(".subject").boundingBox())!.height).toBe(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
