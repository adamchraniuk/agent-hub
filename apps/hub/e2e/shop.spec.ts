import { expect, type Page, test } from "@playwright/test";

const AGENTS = "http://127.0.0.1:3042";
const PAPER = "Papier ksero A4 80 g, biały";
const TONER = "Toner czarny do drukarki Lira 200";
const NEED = "Potrzebuję: papier 30 ryz, toner 3 sztuki i segregatory 20 sztuk";
const say = async (page: Page, text: string) => {
  const box = page.getByRole("textbox", { name: "Wiadomość", exact: true });
  await box.fill(text);
  await box.press("Enter");
};
const chat = (page: Page) => page.getByRole("region", { name: "Czat" });
const shown = (page: Page) => page.getByRole("dialog", { name: "Okno zamówienia" });
const card = (page: Page) => chat(page).getByRole("region", { name: "Dostępność" });
const tab = (page: Page, name: string) => shown(page).getByRole("navigation").getByRole("button", { name });
const amount = (page: Page, name: string) => shown(page).getByRole("textbox", { name: `Ilość: ${name}` });
const draft = (page: Page) => shown(page).getByRole("region", { name: "Nowe zamówienie" });
const bar = (page: Page) => shown(page).getByRole("contentinfo", { name: "Podsumowanie" });
const stats = async (page: Page) => (await (await page.request.get(`${AGENTS}/stats`)).json()) as { orders: number; bodies: { path: string }[] };
const asked = async (page: Page) => (await stats(page)).bodies.filter(({ path }) => path === "/northdesk/api/chat").length;
const user = (page: Page) => page.locator(".message.user");
const sideways = (page: Page) => page.evaluate(() => Math.max(...[...document.querySelectorAll(".window .pane, .messages")].map((one) => one.scrollWidth - one.clientWidth)));

const openForm = (page: Page) => card(page).getByRole("button", { name: "Przejdź do zamówienia" }).click();

/** From the offer to the card that waits for the decision, all in the window. */
const prepare = async (page: Page) => {
  await card(page).getByRole("button", { name: "Przejdź do zamówienia" }).click();
  await shown(page).getByRole("button", { name: "Przygotuj z agentem" }).click();
  await expect(shown(page).getByRole("region", { name: "Czy wysłać to zamówienie?" })).toBeVisible();
};

test.beforeEach(async ({ page }) => {
  await page.request.get(`${AGENTS}/reset`);
  await page.goto("/");
  await say(page, NEED);
  await expect(card(page)).toBeVisible();
});

test("one card for all checked products, and only a click opens the window with its tabs", async ({ page }) => {
  await expect(card(page).getByRole("listitem")).toHaveCount(3);
  await expect(card(page)).toContainText("Od ręki 1 z 3");
  await expect(card(page)).toContainText(/1392,00/);
  await expect(shown(page)).toHaveCount(0);
  await card(page).getByRole("button", { name: "Przejdź do zamówienia" }).click();
  await expect(shown(page).getByRole("heading", { level: 2 })).toBeFocused();
  await expect(shown(page).getByRole("heading", { level: 3 })).toHaveText("Nowe zamówienie");
  await expect(draft(page)).toContainText("Od ręki brakuje części: 1 z 3 produktów");
  await expect(shown(page)).toContainText("Zamiennik: Toner zgodny Lira 200");
  await expect(shown(page)).toContainText("Całość do wysłania 12.01.2027");
  await tab(page, "Historia").click();
  await expect(tab(page, "Historia")).toHaveAttribute("aria-current", "page");
  await expect(shown(page)).toContainText("Agent nie pokazał jeszcze żadnych zamówień");
  await page.keyboard.press("Escape");
  await expect(card(page).getByRole("button", { name: "Przejdź do zamówienia" })).toBeFocused();
});

test("a changed quantity is counted at once, and the agent gets one question after the click", async ({ page }) => {
  await card(page).getByRole("button", { name: "Przejdź do zamówienia" }).click();
  const before = await asked(page);
  await amount(page, TONER).fill("");
  await amount(page, TONER).pressSequentially("15");
  await expect(draft(page).locator(".trial")).toHaveText(/A gdyby zamówić tyle\?Razem netto 1392,00.zł 3660,00.zł/);
  await expect(draft(page)).toContainText("Od ręki 1 z 15, 14 musi poczekać");
  await expect(bar(page)).toContainText("Ilości i termin sprawdzi agent.");
  await expect(shown(page)).toContainText("Termin poda agent, gdy sprawdzi tę ilość.");
  expect(await asked(page)).toBe(before);
  await shown(page).getByRole("button", { name: "Sprawdź te ilości" }).click();
  await expect(user(page).last()).toHaveText(`Sprawdź dostępność: ${TONER}: 15 szt.`);
  await expect(shown(page)).not.toContainText("A gdyby");
  await expect(amount(page, TONER)).toHaveValue("15");
  await expect(amount(page, PAPER)).toHaveValue("30");
  expect(await asked(page)).toBe(before + 1);
  await page.keyboard.press("Escape");
  await expect(card(page).first()).toContainText("W rozmowie jest już nowsza oferta.");
});

test("a quantity above the stock waits, and the way back restores the checked one", async ({ page }) => {
  await openForm(page);
  await expect(draft(page)).toContainText("Całość do wysłania 12.01.2027");
  await expect(bar(page)).toContainText(/Do zapłaty1712,16/);
  await amount(page, PAPER).fill("41");
  await expect(draft(page).getByRole("listitem").first()).toContainText("Od ręki 40 z 41, 1 musi poczekać");
  await expect(draft(page).getByRole("listitem").first()).toContainText("było 30");
  await expect(draft(page)).not.toContainText("Do wysłania");
  await expect(shown(page).getByText("Termin poda agent")).toHaveCount(1);
  await shown(page).getByRole("button", { name: "Wróć do poprzednich ilości" }).click();
  await expect(amount(page, PAPER)).toHaveValue("30");
  await expect(draft(page)).not.toContainText("A gdyby");
  await expect(draft(page)).toContainText("Do wysłania12.01.2027");
  await expect(shown(page).getByRole("button", { name: "Sprawdź te ilości" })).toHaveCount(0);
});

test("without a VAT rate from the agent only the net sum is shown", async ({ page }) => {
  await say(page, "Potrzebuję bez stawki: papier, toner i segregator");
  await card(page).last().getByRole("button", { name: "Przejdź do zamówienia" }).click();
  await expect(draft(page)).toContainText("VATdoliczy agent");
  await expect(bar(page)).toContainText(/Razem netto1392,00/);
  await expect(shown(page)).not.toContainText("Do zapłaty");
});

test("the main button of a new order is in sight without scrolling", async ({ page }) => {
  await openForm(page);
  await amount(page, TONER).fill("15");
  for (const [width, height] of [[1440, 900], [380, 800]] as const) {
    await page.setViewportSize({ width, height });
    for (const name of ["Sprawdź te ilości", "Przygotuj z agentem"]) await expect(bar(page).getByRole("button", { name })).toBeInViewport({ ratio: 1 });
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  }
  const [check, prepared] = await Promise.all(["Sprawdź te ilości", "Przygotuj z agentem"].map((name) => bar(page).getByRole("button", { name }).boundingBox()));
  expect(check!.y).toBe(prepared!.y);
});

test("a wrong quantity is named and cannot be sent, and zero leaves the product out", async ({ page }) => {
  await card(page).getByRole("button", { name: "Przejdź do zamówienia" }).click();
  await amount(page, TONER).fill("dwa");
  await amount(page, PAPER).fill("10");
  await expect(shown(page)).toContainText(`Wpisz całą liczbę od 0 do 10000: ${TONER}.`);
  await expect(shown(page).getByRole("button", { name: "Sprawdź te ilości" })).toBeDisabled();
  await amount(page, TONER).fill("0");
  await expect(shown(page)).toContainText("Pominięte");
  await shown(page).getByLabel("paragon").check();
  await shown(page).getByRole("button", { name: "Przygotuj z agentem" }).click();
  await expect(user(page).last()).toContainText(`Zamawiam: ${PAPER}: 10 ryz; Segregator A4, 75 mm: 20 szt. Bez: ${TONER}. Dokument: paragon.`);
  const confirmation = shown(page).getByRole("region", { name: "Czy wysłać to zamówienie?" });
  await expect(confirmation).toContainText("paragon");
  await expect(confirmation).not.toContainText(TONER);
});

test("typed quantities are not lost without a question", async ({ page }) => {
  await card(page).getByRole("button", { name: "Przejdź do zamówienia" }).click();
  await amount(page, TONER).fill("7");
  await tab(page, "Historia").click();
  await tab(page, "Zamówienie").click();
  await expect(amount(page, TONER)).toHaveValue("7");
  await page.keyboard.press("Escape");
  const questions: string[] = [];
  page.once("dialog", (dialog) => { questions.push(dialog.message()); void dialog.dismiss(); });
  await page.getByRole("link", { name: "Nowa rozmowa" }).first().click();
  expect(questions).toHaveLength(1);
  await card(page).getByRole("button", { name: "Przejdź do zamówienia" }).click();
  await expect(amount(page, TONER)).toHaveValue("7");
});

test("an order confirmed in the window goes out once, and the chat says the same", async ({ page }) => {
  await prepare(page);
  const region = shown(page).getByRole("region", { name: "Czy wysłać to zamówienie?" });
  for (const text of ["Studio Trzmiel, Warszawa", "biuro@trzmiel.example", "ul. Ulowa 14, 00-013 Warszawa", "faktura VAT", PAPER, TONER, "320,16", "Do zapłaty"]) await expect(region).toContainText(text);
  expect((await stats(page)).orders).toBe(0);
  await expect(region).toContainText("Czeka na Twoją decyzję");
  await expect(shown(page).locator(".form-lines input")).toHaveCount(0);
  let decisions = 0;
  await page.route("**/api/decisions", async (route) => { decisions++; await new Promise((done) => setTimeout(done, 600)); await route.continue(); });
  await region.getByRole("button", { name: "Potwierdzam" }).dblclick();
  await expect(region.getByRole("button", { name: "Potwierdzam" })).toBeDisabled();
  await expect(page.locator(".messages").getByText("Potwierdzam", { exact: true })).toBeDisabled();
  await expect(shown(page).getByRole("region", { name: "Prośba o zamówienie OR-TRZMI3" })).toContainText("Przekazane");
  expect([decisions, (await stats(page)).orders]).toEqual([1, 1]);
  await shown(page).getByRole("button", { name: "Zamów jeszcze raz" }).click();
  await expect(amount(page, TONER)).toHaveValue("3");
  await expect(shown(page)).toContainText("Te produkty są w prośbie OR-TRZMI3.");
  await page.keyboard.press("Escape");
  await expect(chat(page).getByRole("region", { name: "Prośba o zamówienie OR-TRZMI3" })).toContainText("Przekazane");
  await expect(page.getByRole("button", { name: "Potwierdzam" })).toHaveCount(0);
});

test("an order confirmed on the card in the chat is the same in the window beside it", async ({ page }) => {
  await prepare(page);
  await shown(page).getByRole("button", { name: "Z prawej" }).click();
  const inChat = chat(page).getByRole("region", { name: "Czy wysłać to zamówienie?" });
  await expect(inChat).toContainText("ul. Ulowa 14, 00-013 Warszawa");
  await inChat.getByRole("button", { name: "Potwierdzam" }).click();
  await expect(shown(page).getByRole("region", { name: "Prośba o zamówienie OR-TRZMI3" })).toBeVisible();
  await expect(chat(page).getByRole("region", { name: "Prośba o zamówienie OR-TRZMI3" })).toBeVisible();
  expect((await stats(page)).orders).toBe(1);
});

test("an order refused in the window sends nothing and can be changed", async ({ page }) => {
  await prepare(page);
  await shown(page).getByRole("button", { name: "Anuluj" }).click();
  await expect(shown(page)).toContainText("Anulowane na karcie, nic nie zostało wysłane.");
  await expect(chat(page)).toContainText("Zamówienie: anulowane na karcie, nic nie zostało wysłane.");
  expect((await stats(page)).orders).toBe(0);
  await expect(amount(page, PAPER)).toBeEnabled();
});

test("a decision that did not get through can be made again", async ({ page }) => {
  await prepare(page);
  await page.route("**/api/decisions", (route) => route.fulfill({ status: 500, json: { error: "Nie udało się." } }), { times: 1 });
  await shown(page).getByRole("button", { name: "Potwierdzam" }).click();
  await expect(shown(page).getByRole("button", { name: "Potwierdzam" })).toBeEnabled();
  await shown(page).getByRole("button", { name: "Potwierdzam" }).click();
  await expect(shown(page).getByRole("region", { name: "Prośba o zamówienie OR-TRZMI3" })).toBeVisible();
  expect((await stats(page)).orders).toBe(1);
});

test("after a confirmation that was cut off the window warns, and the agent can be asked about the order", async ({ page }) => {
  await say(page, "Zamawiam ten papier wolno");
  await chat(page).getByRole("button", { name: "Potwierdzam" }).click();
  await page.getByRole("button", { name: /^Zatrzymaj/ }).click();
  await expect(chat(page)).toContainText("Nie wiadomo, czy zamówienie doszło do Northdesk.");
  await card(page).getByRole("button").first().click();
  await tab(page, "Zamówienie").click();
  await expect(shown(page)).toContainText("Nie wiadomo, czy zamówienie doszło do Northdesk.");
  await expect(shown(page)).not.toContainText("Agent pracuje.");
  await shown(page).getByRole("button", { name: "Zapytaj o ostatnie zamówienia" }).click();
  await expect(user(page).last()).toHaveText("Pokaż moje ostatnie zamówienia.");
  await tab(page, "Historia").click();
  await expect(shown(page).getByRole("listitem")).toHaveCount(4);
  await tab(page, "Zamówienie").click();
  await amount(page, TONER).fill("5");
  await shown(page).getByRole("button", { name: "Sprawdź te ilości" }).click();
  await expect(shown(page)).not.toContainText("A gdyby");
  await expect(shown(page)).toContainText("Nie wiadomo, czy zamówienie doszło do Northdesk.");
  await expect(shown(page).getByRole("button", { name: "Przygotuj z agentem" })).toBeEnabled();
});

test("a request is withdrawn by a question to the agent, and every card says so", async ({ page }) => {
  await prepare(page);
  await shown(page).getByRole("button", { name: "Potwierdzam" }).click();
  await tab(page, "Historia").click();
  const withdraw = shown(page).getByRole("button", { name: "Wycofaj prośbę OR-TRZMI3" });
  await expect(withdraw).toBeEnabled();
  const before = await asked(page);
  page.once("dialog", (dialog) => void dialog.dismiss());
  await withdraw.click();
  expect(await asked(page)).toBe(before);
  page.once("dialog", (dialog) => void dialog.accept());
  await withdraw.click();
  await expect(user(page).last()).toHaveText("Wycofaj prośbę OR-TRZMI3.");
  await expect(shown(page).getByRole("listitem")).toContainText("Wycofane");
  await expect(withdraw).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(chat(page).getByRole("region", { name: "Prośba o zamówienie OR-TRZMI3" })).toContainText("Wycofane");
});

test("the history shows what the agent returned, and asks for it only through the agent", async ({ page }) => {
  await card(page).getByRole("button", { name: "Przejdź do zamówienia" }).click();
  await tab(page, "Historia").click();
  await shown(page).getByRole("button", { name: "Zapytaj o ostatnie zamówienia" }).click();
  await expect(shown(page).getByRole("listitem")).toHaveCount(4);
  await expect(shown(page).getByRole("listitem").first()).toContainText("OR-TRZMI2");
  await expect(shown(page).getByRole("link", { name: "Pokaż nić" })).toHaveAttribute("href", "/trails/order/OR-TRZMI2");
  await expect(shown(page)).toContainText("Dostarczone");
  await shown(page).getByRole("button", { name: "Pokaż prośbę OR-TRZMI2" }).click();
  await expect(shown(page).getByRole("region", { name: "Prośba o zamówienie OR-TRZMI2" })).toContainText(/Przekazane.*Segregator A4, 75 mm.*516,00/);
  await page.keyboard.press("Escape");
  await expect(chat(page).getByRole("region", { name: "Zamówienia: Studio Trzmiel" }).getByRole("button")).toHaveText("Zobacz wszystkie: 4");
});

test("a change of a request shows the whole request before the click", async ({ page }) => {
  await say(page, "Pokaż moje ostatnie zamówienia");
  await expect(chat(page).getByRole("region", { name: "Zamówienia: Studio Trzmiel" })).toBeVisible();
  await say(page, "Dorzuć toner do OR-TRZMI2");
  const change = chat(page).getByRole("region", { name: "Czy zmienić zamówienie OR-TRZMI2?" });
  await expect(change).toContainText(TONER);
  await change.getByRole("button", { name: "Potwierdzam zmianę" }).click();
  await expect(chat(page).getByRole("region", { name: "Zmienione zamówienie OR-TRZMI2" })).toBeVisible();
  expect((await stats(page)).orders).toBe(1);
});

test("products, matches and suggestions stay in the chat as answers", async ({ page }) => {
  await say(page, "Zamówienia z hurtowni: przegląd oferty papieru");
  for (const name of ["Produkty", "Pasuje do: Lira 200", "Może się przydać"]) await expect(chat(page).getByRole("region", { name })).toBeVisible();
  await expect(chat(page).getByRole("region", { name: "Pasuje do: Lira 200" })).toContainText("sprawdź kod na wkładzie");
});

test("on a phone everything fits and has a size for a finger", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  await card(page).getByRole("button", { name: "Przejdź do zamówienia" }).click();
  const fits = async () => {
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    const heights = await shown(page).locator(":is(.shop-body, .shop-bar) :is(button, input:not([type=radio]))").evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().height)));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
  };
  await fits();
  await tab(page, "Historia").click();
  await fits();
  await tab(page, "Zamówienie").click();
  await shown(page).getByRole("button", { name: "Przygotuj z agentem" }).click();
  await expect(shown(page).getByRole("region", { name: "Czy wysłać to zamówienie?" })).toBeVisible();
  await fits();
  await shown(page).getByRole("button", { name: "Potwierdzam" }).click();
  await expect(shown(page).getByRole("region", { name: "Prośba o zamówienie OR-TRZMI3" })).toBeVisible();
  await fits();
  await tab(page, "Historia").click();
  await shown(page).getByRole("button", { name: "Zapytaj o obecny stan" }).click();
  await expect(shown(page).getByRole("listitem")).toHaveCount(5);
  await fits();
  await page.keyboard.press("Escape");
  const recent = chat(page).getByRole("region", { name: "Zamówienia: Studio Trzmiel" }).getByRole("button");
  expect((await recent.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});
