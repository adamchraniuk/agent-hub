import { expect, type Locator, type Page, test } from "@playwright/test";

const AGENTS = "http://127.0.0.1:3042";
const say = async (page: Page, text: string) => {
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).fill(text);
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).press("Enter");
};
const cards = (page: Page) => page.getByRole("region", { name: "Zestawy komputerowe" });
const shown = (page: Page) => page.getByRole("dialog", { name: "Okno zestawów" });
const compare = (at: Page | Locator) => at.getByRole("button", { name: "Porównaj zestawy" });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const lastBody = async (page: Page) => (await (await page.request.get(`${AGENTS}/stats`)).json()).bodies.at(-1).body;

test.beforeEach(async ({ page }) => {
  await page.request.get(`${AGENTS}/reset`);
  await page.goto("/");
  await say(page, "Komputer do gier w 1440p do 9000 zł");
  await expect(compare(page)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Zatrzymaj/ })).toHaveCount(0);
});

test("the card says each build in short, and only a click opens the comparison with reasons", async ({ page }) => {
  const build = cards(page).getByTestId("build").first();
  await expect(build).toContainText("Najwięcej mocy w budżecie");
  await expect(build).toContainText("ASUS Prime Radeon RX 9070 GRE EVO OC Edition 12GB GDDR6");
  await expect(build).toContainText("8050 zł");
  await expect(build).toContainText("zostaje 950 zł");
  await expect(build).toContainText("Części pasują do siebie według sprawdzonych reguł");
  await expect(cards(page)).not.toContainText("Zasilacz");
  await expect(cards(page).locator("button.main")).toHaveCount(1);
  await expect(shown(page)).toHaveCount(0);
  await page.screenshot({ path: "test-results/builds-card.png" });

  await compare(page).click();
  await expect(shown(page).getByRole("heading", { level: 2 })).toBeFocused();
  await expect(shown(page).getByTestId("build")).toHaveCount(2);
  const row = shown(page).getByRole("row", { name: /^Zasilacz/ });
  await expect(row.getByRole("cell").first()).toHaveText("MSI MAG A550BN 550W 80+ Bronze250 złNajtańsza część, która pasuje.");
  await expect(page.locator("iframe")).toHaveCount(0);
  await page.screenshot({ path: "test-results/builds-window.png" });
  await page.keyboard.press("Escape");
  await expect(shown(page)).toBeHidden();
  await expect(compare(page)).toBeFocused();
  await compare(page).click();
  await page.goBack();
  await expect(shown(page)).toBeHidden();
});

test("a build chosen in the window is the one that a request in it changes, and the window shows the answer", async ({ page }) => {
  await compare(page).click();
  await shown(page).getByRole("button", { name: "Zmieniaj ten zestaw: Cichy i z zapasem" }).click();
  await expect(shown(page).getByRole("button", { name: "Zmiany dotyczą tego zestawu" })).toHaveCount(1);
  await shown(page).getByRole("textbox", { name: "Co zmienić" }).fill("Zrób to ciszej");
  await shown(page).getByRole("button", { name: "Wyślij" }).click();
  await expect(cards(page)).toHaveCount(2);
  expect(await lastBody(page)).toMatchObject({ text: "Zrób to ciszej", selected: "Cichy i z zapasem" });
  await expect(shown(page)).toBeVisible();
  await expect(shown(page).getByRole("textbox", { name: "Co zmienić" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(cards(page).first().getByRole("button", { name: /^Zmieniaj ten zestaw/ })).toHaveCount(0);
  await compare(cards(page).first()).click();
  await expect(shown(page)).toContainText("W rozmowie są już nowsze zestawy.");
  await expect(shown(page).getByRole("button", { name: /^Zmieniaj ten zestaw/ })).toHaveCount(0);
  await shown(page).getByRole("button", { name: "Pokaż je" }).click();
  await expect(shown(page).getByRole("button", { name: /^Zmieniaj ten zestaw/ })).toHaveCount(1);
});

test("the comparison stands beside the chat, and fits a phone", async ({ page }) => {
  await compare(page).click();
  await page.getByRole("group", { name: "Położenie okna" }).getByRole("button", { name: "Z prawej" }).click();
  await expect(shown(page).getByRole("row", { name: /^Obudowa/ })).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/builds-beside.png" });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(compare(page)).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  const low = (at: Locator) => at.getByRole("button").evaluateAll((all) => all.filter((one) => one.getBoundingClientRect().height < 44).map((one) => one.textContent));
  expect(await low(cards(page))).toEqual([]);
  await page.screenshot({ path: "test-results/builds-phone-card.png" });
  await compare(page).click();
  await shown(page).getByRole("row", { name: /^Obudowa/ }).scrollIntoViewIfNeeded();
  for (const build of await shown(page).getByTestId("build").all()) await expect(build.locator("strong")).toBeInViewport();
  expect(await low(shown(page).locator(".pane"))).toEqual([]);
  const top = (at: Locator) => at.evaluate((one) => one.getBoundingClientRect().top);
  expect(await top(shown(page).locator("thead"))).toBeCloseTo(await top(shown(page).locator(".pane")), 0);
  for (const width of await shown(page).getByRole("row", { name: /^Procesor/ }).getByRole("cell").evaluateAll((all) => all.map((one) => one.getBoundingClientRect().width))) expect(width).toBeGreaterThan(150);
  expect(await shown(page).locator(".pane").evaluate((pane) => pane.scrollWidth - pane.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/builds-phone-window.png" });
});

test("a saved version is drawn in full, with what differs, what is missing and what to check, and one from before the cards still says what it was", async ({ page }) => {
  let old = false;
  await page.route(/\/api\/artifacts\/[^/]+\/versions\/\d+$/, async (route) => {
    const response = await route.fetch();
    const version = await response.json();
    const [first, second] = version.content.cards;
    second.lines = [...second.lines.slice(0, -1).map((line: { kind: string }) => (line.kind === "Dysk" ? { ...line, name: "Inny dysk 2 TB" } : line)), { kind: "Chłodzenie", name: "Ciche chłodzenie", reason: "Jest ciche.", price: "159 zł" }];
    first.checks = [{ title: "Długość karty", detail: "Porównaj ze stroną producenta." }];
    if (old) delete version.content.cards;
    await route.fulfill({ response, json: version });
  });
  await cards(page).locator("xpath=..").getByRole("link", { name: /^Komputer: / }).click();
  const view = page.getByRole("region", { name: "Porównanie zestawów" });
  await expect(view.getByRole("row", { name: /^Dysk/ })).not.toHaveClass(/same/);
  await expect(view.getByRole("row", { name: /^Procesor/ })).toHaveClass(/same/);
  await expect(view.getByRole("row", { name: /^Chłodzenie/ }).getByRole("cell")).toHaveText(["nie ma w tym zestawie", "Ciche chłodzenie159 złJest ciche."]);
  await expect(view.getByRole("row", { name: /^Obudowa/ }).getByRole("cell").last()).toHaveText("nie ma w tym zestawie");
  await expect(view.getByRole("row", { name: /^Sprawdzenie/ })).toContainText("Długość karty. Porównaj ze stroną producenta.");
  await expect(view.getByRole("button")).toHaveCount(0);
  await page.screenshot({ path: "test-results/builds-artifact.png" });
  old = true;
  await page.reload();
  await expect(page.getByText('Karta z wcześniejszej wersji huba: "Najwięcej mocy w budżecie", "Cichy i z zapasem".')).toBeVisible();
});
