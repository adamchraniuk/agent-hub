import { expect, type Locator, type Page, test } from "@playwright/test";

const AGENTS = "http://127.0.0.1:3042";
const say = async (page: Page, text: string) => {
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).fill(text);
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).press("Enter");
};
const cards = (page: Page) => page.getByRole("region", { name: "Zestawy komputerowe" });
const shown = (page: Page) => page.getByRole("dialog", { name: "Okno zestawów" });
const open = (at: Page | Locator) => at.getByRole("button", { name: "Zobacz zestawy" });
const view = (page: Page, name: string) => shown(page).getByRole("group", { name: "Co widać" }).getByRole("button", { name });
const slider = (page: Page) => shown(page).getByRole("slider", { name: "A gdyby budżet był" });
const note = (page: Page) => shown(page).getByRole("region", { name: "Co się zmienia" });
const parts = (page: Page) => shown(page).getByRole("list", { name: "Lista części" });
const drawing = (page: Page) => shown(page).getByRole("img", { name: /^Rysunek montażowy/ });
const names = (page: Page) => parts(page).locator("li:not(.total) strong").allInnerTexts();
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const lastBodyOfChat = async (page: Page) => (await (await page.request.get(`${AGENTS}/stats`)).json()).bodies.findLast((one: { path: string }) => one.path.endsWith("/chat")).body;
const lastBody = async (page: Page) => (await (await page.request.get(`${AGENTS}/stats`)).json()).bodies.at(-1).body;

test.beforeEach(async ({ page }) => {
  await page.request.get(`${AGENTS}/reset`);
  await page.goto("/");
  await say(page, "Komputer do gier w 1440p do 9000 zł");
  await expect(open(page)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Zatrzymaj/ })).toHaveCount(0);
});

test("the card says each build in short, and only a click opens the drawing, with the comparison one click away", async ({ page }) => {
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

  await open(page).click();
  await expect(shown(page).getByRole("heading", { level: 2 })).toBeFocused();
  await expect(drawing(page)).toBeVisible();
  await view(page, "Porównanie").click();
  await expect(shown(page).getByTestId("build")).toHaveCount(2);
  const row = shown(page).getByRole("row", { name: /^Zasilacz/ });
  await expect(row.getByRole("cell").first()).toHaveText("MSI MAG A550BN 550W 80+ Bronze250 złNajtańsza część, która pasuje.");
  await expect(page.locator("iframe")).toHaveCount(0);
  await page.screenshot({ path: "test-results/builds-window.png" });
  await page.keyboard.press("Escape");
  await expect(shown(page)).toBeHidden();
  await expect(open(page)).toBeFocused();
  await open(page).click();
  await page.goBack();
  await expect(shown(page)).toBeHidden();
});

test("a build chosen in the window is the one that a request in it changes, and the window shows the answer", async ({ page }) => {
  await open(page).click();
  await view(page, "Cichy i z zapasem").click();
  await expect(view(page, "Cichy i z zapasem")).toHaveAttribute("aria-pressed", "true");
  await view(page, "Porównanie").click();
  await expect(shown(page).getByRole("button", { name: "Zmiany dotyczą tego zestawu" })).toHaveCount(1);
  await shown(page).getByRole("textbox", { name: "Co zmienić" }).fill("Zrób to ciszej");
  await shown(page).getByRole("button", { name: "Wyślij" }).click();
  await expect(cards(page)).toHaveCount(2);
  expect(await lastBody(page)).toMatchObject({ text: "Zrób to ciszej", selected: "Cichy i z zapasem" });
  await expect(shown(page)).toBeVisible();
  await expect(shown(page).getByRole("textbox", { name: "Co zmienić" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(cards(page).first().getByRole("button", { name: /^Zmieniaj ten zestaw/ })).toHaveCount(0);
  await open(cards(page).first()).click();
  await expect(shown(page)).toContainText("W rozmowie są już nowsze zestawy.");
  await view(page, "Najwięcej mocy w budżecie").click();
  await expect(slider(page)).toBeEnabled();
  await slider(page).press("ArrowRight");
  await expect(note(page)).toContainText("Zyskujesz");
  await expect(note(page).getByRole("button", { name: /^Weź budżet/ })).toHaveCount(0);
  await view(page, "Porównanie").click();
  await expect(shown(page).getByRole("button", { name: /^Zmieniaj ten zestaw/ })).toHaveCount(0);
  await shown(page).getByRole("button", { name: "Pokaż je" }).click();
  await view(page, "Porównanie").click();
  await expect(shown(page).getByRole("button", { name: /^Zmieniaj ten zestaw/ })).toHaveCount(1);
});

test("the comparison stands beside the chat, and fits a phone", async ({ page }) => {
  await open(page).click();
  await view(page, "Porównanie").click();
  await page.getByRole("group", { name: "Położenie okna" }).getByRole("button", { name: "Z prawej" }).click();
  await expect(shown(page).getByRole("row", { name: /^Obudowa/ })).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/builds-beside.png" });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(open(page)).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  const low = (at: Locator) => at.getByRole("button").evaluateAll((all) => all.filter((one) => one.getBoundingClientRect().height < 44).map((one) => one.textContent));
  expect(await low(cards(page))).toEqual([]);
  await page.screenshot({ path: "test-results/builds-phone-card.png" });
  await open(page).click();
  await view(page, "Porównanie").click();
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

test("the slider shows another budget without asking again, and the build that is taken is the one that was shown", async ({ page }) => {
  let asked = 0;
  page.on("request", (request) => { if (request.url().endsWith("/api/budgets")) asked++; });
  await open(page).click();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^9000 zł/);
  const own = await names(page);
  await slider(page).press("ArrowRight");
  await slider(page).press("ArrowRight");
  await expect(slider(page)).toBeFocused();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "9500 zł. Zmienione części: 4.");
  await expect(note(page)).toContainText("Zyskujesz");
  await expect(drawing(page)).toHaveAccessibleName(/\(zmiana\)/);
  await expect(parts(page).getByRole("deletion").first()).toBeVisible();
  const wanted = await names(page);
  expect(wanted).not.toEqual(own);
  await note(page).getByRole("button", { name: "Wróć do 9000 zł" }).click();
  await expect(slider(page)).toBeFocused();
  expect(await names(page)).toEqual(own);
  await slider(page).press("ArrowRight");
  await slider(page).press("ArrowRight");
  expect([asked, await cards(page).count()]).toEqual([1, 1]);

  await note(page).getByRole("button", { name: "Weź budżet 9500 zł" }).click();
  await expect(cards(page)).toHaveCount(2);
  expect(await lastBodyOfChat(page)).toMatchObject({ act: { take: "budget", name: "Najwięcej mocy w budżecie", budget: 9500, from: expect.any(String), seen: expect.any(String) }, artifact: expect.any(String) });
  await expect(parts(page).getByRole("deletion")).toHaveCount(0);
  expect(await names(page)).toEqual(wanted);
  await expect(shown(page).locator(".pc-sheet")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByText("· v2")).toBeVisible();
});

test("a better build for the budget of now is offered, shown as a trial and taken with the same budget", async ({ page }) => {
  await open(page).click();
  const about = shown(page).getByRole("region", { name: "O tym zestawie" });
  await expect(about).toContainText("W tym budżecie zmieści się lepszy zestaw.");
  await about.getByRole("button", { name: "Pokaż" }).click();
  await expect(slider(page)).toBeFocused();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^9000 zł\. Zmienione części/);
  await expect(drawing(page)).toHaveAccessibleName(/\(zmiana\)/);
  await expect(note(page)).toContainText("Zyskujesz");
  const wanted = await names(page);
  await note(page).getByRole("button", { name: "Weź ten zestaw" }).click();
  await expect(cards(page)).toHaveCount(2);
  expect(await lastBodyOfChat(page)).toMatchObject({ text: expect.stringContaining("lepszy zestaw w budżecie 9000 zł"), act: { take: "budget", budget: 9000 } });
  expect(await lastBodyOfChat(page)).not.toHaveProperty("act.better");
  expect(await names(page)).toEqual(wanted);
});

test("a budget that is too small is said and not offered, and so is money that buys nothing better", async ({ page }) => {
  await open(page).click();
  await expect(slider(page)).toBeEnabled();
  await slider(page).press("Home");
  await expect(note(page)).toContainText("Za mało na taki komputer");
  await expect(note(page).getByRole("button", { name: /^Weź budżet/ })).toHaveCount(0);
  await expect(note(page)).toContainText("Ceny są szacunkowe.");
  await expect(shown(page).getByRole("heading", { name: "Twój zestaw teraz, nie na tę kwotę" })).toBeVisible();
  await slider(page).press("End");
  await expect(note(page)).toContainText("zostaje w kieszeni");
});

test("an agent that does not answer leaves the drawing, and asking again works", async ({ page }) => {
  let broken = true;
  await page.route("**/api/budgets", (route) => (broken ? route.fulfill({ status: 502, json: { error: "Agent nie odpowiada." } }) : route.continue()));
  await open(page).click();
  await expect(shown(page)).toContainText("Agent nie odpowiada.");
  await expect(drawing(page)).toBeVisible();
  await expect(slider(page)).toBeDisabled();
  broken = false;
  await shown(page).getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(slider(page)).toBeEnabled();
});

test("on a phone the drawing is first and the slider stays at hand", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 760 });
  await open(page).click();
  await expect(slider(page)).toBeEnabled();
  // While the window slides in, the browser gives 43.99997 for a height of 44.
  await shown(page).evaluate((one) => Promise.all(one.getAnimations({ subtree: true }).map(({ finished }) => finished)));
  const top = async (at: Locator) => (await at.boundingBox())!.y;
  expect(await top(drawing(page))).toBeLessThan(await top(slider(page)));
  expect(await top(slider(page))).toBeLessThan(await top(parts(page)));
  await slider(page).press("ArrowRight");
  const small = () => shown(page).locator(".pc-window :is(button, input)").evaluateAll((all) => all.filter((one) => one.getBoundingClientRect().height < 44).map((one) => one.textContent));
  expect(await small()).toEqual([]);
  await parts(page).locator(".total").scrollIntoViewIfNeeded();
  await expect(slider(page)).toBeInViewport();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await shown(page).locator(".pane").evaluate((pane) => pane.scrollWidth - pane.clientWidth)).toBeLessThanOrEqual(0);
});

test("a saved version, also an older one, can be tried, and taking it begins with going on from it", async ({ page }) => {
  await open(page).click();
  await expect(slider(page)).toBeEnabled();
  await slider(page).press("ArrowRight");
  await note(page).getByRole("button", { name: /^Weź budżet/ }).click();
  await expect(cards(page)).toHaveCount(2);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: /^Komputer: / }).last().click();
  const at = page.getByRole("slider", { name: "A gdyby budżet był" });
  const changes = page.getByRole("region", { name: "Co się zmienia" });
  for (const version of [2, 1]) {
    if (version === 1) await page.getByRole("button", { name: "Pokaż v1" }).click();
    await expect(page.getByRole("region", { name: `Wersja ${version}` })).toBeVisible();
    await expect(at).toBeEnabled();
    await at.press("ArrowRight");
    await expect(changes).toContainText(`kliknij „Kontynuuj od v${version}”`);
    await expect(changes.getByRole("button", { name: /^Weź budżet/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: `Kontynuuj od v${version}` })).toBeVisible();
  }
});
