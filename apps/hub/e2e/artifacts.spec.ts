import { expect, type Page, test } from "@playwright/test";

const AGENTS = "http://127.0.0.1:3042";
const say = async (page: Page, text: string) => {
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).fill(text);
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).press("Enter");
};
const OPEN = /^(Otwórz faktury|Popraw albo wyślij)$/;
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("artifacts: found on their page, opened in an earlier version, continued from it, renamed and deleted", async ({ page }) => {
  await page.goto("/");
  await say(page, "Komputer do gier w 1440p do 9000 zł");
  await expect(page.getByTestId("build")).toHaveCount(2);
  await say(page, "Zrób to ciszej");
  await expect(page.getByText(/^Artefakt: Komputer: .* v2$/)).toBeVisible();
  await page.getByRole("link", { name: "Nowa rozmowa" }).click();
  await expect(page.getByRole("heading", { name: /^(Od czego zaczniemy|Nic na Ciebie nie czeka|Czeka|Biurko)/ })).toBeVisible();
  await say(page, "Popraw błędy: Wczoraj poszłem do sklepu po 2 chleby i masło");
  await expect(page.getByText(/^Artefakt: Poprawiony tekst: .* v1$/)).toBeVisible();

  await page.getByRole("link", { name: "Artefakty" }).click();
  const list = page.getByRole("list", { name: "Lista artefaktów" }).getByRole("listitem");
  const builds = list.filter({ hasText: "Składanie komputera" });
  await expect(builds.first()).toBeVisible();
  await page.getByRole("group", { name: "Agent" }).getByRole("button", { name: "Tłumaczenie i korekta" }).click();
  await expect(list.first()).toContainText("Poprawiony tekst");
  await expect(builds).toHaveCount(0);
  await page.getByRole("group", { name: "Agent" }).getByRole("button", { name: "Wszystkie" }).click();
  await expect(builds.first()).toBeVisible();
  await page.screenshot({ path: "test-results/artifacts.png" });
  await page.getByLabel("Szukaj po nazwie").fill("KOMPUTER: GRY");
  await expect(list.filter({ hasText: "Poprawiony" })).toHaveCount(0);
  await list.first().getByRole("link").click();

  const history = page.getByRole("region", { name: "Historia wersji" }).getByRole("listitem");
  await expect(history).toHaveCount(2);
  await expect(history.last()).toContainText("Komputer do gier w 1440p do 9000 zł");
  await page.getByRole("button", { name: "Pokaż v1" }).click();
  await page.getByRole("region", { name: "Wersja 1" }).getByRole("button", { name: "Porównanie" }).click();
  await expect(page.getByRole("region", { name: "Wersja 1" }).getByTestId("build")).toHaveCount(2);
  await page.screenshot({ path: "test-results/artifact.png" });
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await fits(page)).toBe(true);
  await page.screenshot({ path: "test-results/phone-artifact.png" });
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole("button", { name: "Kontynuuj od v1" }).click();
  await expect(page.getByText("Od tej wersji zaczynasz.")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(5);
  await page.screenshot({ path: "test-results/artifact-continued.png" });
  await say(page, "Zrób to jeszcze ciszej");
  await expect(page.getByRole("article")).toHaveCount(7);
  await expect(page.getByRole("article").last()).toContainText("Artefakt:");
  const { bodies } = await (await page.request.get(`${AGENTS}/stats`)).json();
  expect(bodies.at(-1).body).toMatchObject({ text: "Zrób to jeszcze ciszej", artifact: expect.any(String), last: { needs: { budget: 9000 } } });

  await page.getByRole("article").last().getByRole("link", { name: /^Komputer: / }).click();
  await page.getByRole("button", { name: "Zmień nazwę" }).click();
  await page.getByLabel("Nazwa").fill("Prezent");
  await page.getByRole("button", { name: "Zapisz" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Prezent");
  page.once("dialog", (dialog) => void dialog.dismiss());
  await page.getByRole("button", { name: "Usuń", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Prezent");
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Usuń", exact: true }).click();
  await expect(page).toHaveURL("/artifacts");
  await expect(list.filter({ hasText: "Prezent" })).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 800 });
  expect(await fits(page)).toBe(true);
  await page.screenshot({ path: "test-results/phone-artifacts.png" });
});

test("a plot: one artifact that opens its current project, and the way back to the chat after the conversation is deleted", async ({ page }) => {
  await page.request.get(`${AGENTS}/reset`);
  await page.goto("/");
  await say(page, "Odczytaj plan działki 326201_1.4119.16/9");
  await expect(page.getByText("Artefakt: Działka 326201_1.4119.16/9", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Zatrzymaj" })).toHaveCount(0);

  const dialogs: string[] = [];
  page.on("dialog", (dialog) => { dialogs.push(dialog.message()); void dialog.accept(); });
  const talk = page.getByRole("button", { name: /^Usuń rozmowę: Odczytaj plan działki/ }).first();
  await page.getByRole("link", { name: "Rozmowy", exact: true }).click();
  await expect(talk).toBeVisible();
  const before = await page.getByRole("list", { name: "Lista rozmów" }).getByRole("listitem").count();
  await talk.click();
  await expect(page.getByRole("button", { name: /^Usuń rozmowę/ })).toHaveCount(before - 1);
  expect(dialogs).toEqual([expect.stringContaining("Artefakty, które w niej powstały, zostaną")]);

  await page.getByRole("link", { name: "Artefakty" }).click();
  const plots = page.getByRole("list", { name: "Lista artefaktów" }).getByRole("listitem").filter({ hasText: "Działki" });
  await expect(plots).toHaveCount(1);
  await expect(plots).toContainText(/zmiany: \d/);
  await plots.getByRole("link").click();
  await expect(page.getByRole("button", { name: "Otwórz działkę" })).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  const history = page.getByRole("region", { name: "Historia zmian" });
  await expect(history.getByRole("listitem").first()).toContainText("Rozmowa jest usunięta.");
  await expect(history.getByRole("button")).toHaveCount(0);
  await page.screenshot({ path: "test-results/artifact-plot.png" });
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await fits(page)).toBe(true);
  await page.screenshot({ path: "test-results/phone-artifact-plot.png" });
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole("button", { name: "Kontynuuj w czacie" }).click();
  await expect(page.getByText("Pracujesz dalej na tej działce.")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.getByRole("button", { name: "Otwórz działkę" }).click();
  await expect(page.frameLocator("iframe").getByRole("heading")).toHaveText("Edytor 326201_1.4119.16/9");
  await page.screenshot({ path: "test-results/artifact-plot-continued.png" });
  await page.goBack();
  await say(page, "Ułóż na działce dom wolnostojący");
  await expect(page.getByRole("article")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Zatrzymaj" })).toHaveCount(0);
  const { bodies } = await (await page.request.get(`${AGENTS}/stats`)).json();
  expect(bodies.at(-1).body).toMatchObject({ last: { parcelId: "326201_1.4119.16/9" }, artifact: "326201_1.4119.16/9" });
});

test("a plot opens from its page in the same window as in the chat, and a message there goes to the conversation about it", async ({ page }) => {
  await page.request.get(`${AGENTS}/reset`);
  await page.goto("/");
  await say(page, "Odczytaj plan działki 326201_1.4119.16/9");
  await expect(page.getByRole("button", { name: "Zatrzymaj" })).toHaveCount(0);
  await page.getByRole("article").getByRole("link", { name: "Działka 326201_1.4119.16/9" }).click();
  await expect(page).toHaveURL(/\/artifacts\//);
  const address = page.url();
  const card = page.getByRole("button", { name: "Otwórz działkę" });
  const shown = page.getByRole("dialog", { name: "Okno działki" });
  const note = page.frameLocator("iframe").getByLabel("Notatka");
  await card.click();
  await expect(page.frameLocator("iframe").getByRole("heading")).toHaveText("Edytor 326201_1.4119.16/9");
  await page.screenshot({ path: "test-results/artifact-plot-window.png" });
  await page.getByRole("button", { name: "Z prawej" }).click();
  expect(await fits(page)).toBe(true);
  await page.screenshot({ path: "test-results/artifact-plot-beside.png" });
  for (const close of [() => page.goBack(), () => page.keyboard.press("Escape"), () => note.press("Escape")]) {
    if (await shown.isHidden()) await card.click();
    await expect(shown).toBeVisible();
    await close();
    await expect(shown).toBeHidden();
    await expect(card).toBeFocused();
    expect(page.url()).toBe(address);
  }

  await page.setViewportSize({ width: 390, height: 800 });
  await card.click();
  await expect(shown.getByRole("button", { name: "Zamknij okno" })).toHaveText("Do artefaktu");
  expect(await fits(page)).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await note.fill("niezapisane");
  await page.getByLabel("Co zmienić").fill("Ułóż na działce dom wolnostojący");
  page.once("dialog", (dialog) => void dialog.dismiss());
  await shown.getByRole("button", { name: "Wyślij" }).click();
  await expect(page.getByLabel("Co zmienić")).toHaveValue("Ułóż na działce dom wolnostojący");
  await expect(note).toHaveValue("niezapisane");
  await note.fill("");
  await page.frameLocator("iframe").getByRole("button", { name: "Wariant 2" }).click();
  await shown.getByRole("button", { name: "Wyślij" }).click();
  await expect(page).toHaveURL(/\/\?c=/);
  await expect(page.getByText("Ułóż na działce dom wolnostojący").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Zatrzymaj" })).toHaveCount(0);
  const { bodies } = await (await page.request.get(`${AGENTS}/stats`)).json();
  expect(bodies.at(-1).body).toMatchObject({ text: "Ułóż na działce dom wolnostojący", last: { parcelId: "326201_1.4119.16/9" } });
});

test("a month report: in the chat, saved in the panel without and with a change, both versions drawn from their own content, and continued", async ({ page }) => {
  await page.request.get(`${AGENTS}/reset`);
  await page.goto("/");
  await say(page, "Przygotuj raport miesiąca Kwarcowej Piekarni");
  const card = page.getByRole("region", { name: /^Raport: Kwarcowa Piekarnia/ });
  await expect(card).toContainText("8357,97");
  await expect(card.getByText("Do wyjaśnienia: 2")).toBeVisible();
  await expect(page.getByText(/^Artefakt: Kwarcowa Piekarnia: raport za listopad 2026 · v1$/)).toBeVisible();
  await page.screenshot({ path: "test-results/report-chat.png" });
  await card.getByRole("button", { name: OPEN }).click();
  const panel = page.getByRole("dialog", { name: "Okno faktur" });
  const keep = page.frameLocator("iframe").getByRole("button", { name: "Zapisz w Artefaktach" });
  await keep.click();
  await expect(panel.getByText(/^Nic się nie zmieniło, więc nie ma nowej wersji:/)).toContainText("v1");
  const compared = page.frameLocator("iframe").locator("#kept");
  await expect(compared).toHaveText(/ 1 bez zmian$/);
  await page.request.post(`${AGENTS}/invoices/reject`);
  await page.frameLocator("iframe").getByRole("button", { name: "Porównaj" }).click();
  await expect(compared).toHaveText(/ 1 inne dane$/);
  await keep.click();
  await expect(panel.getByText(/^Zapisane w Artefaktach:/)).toContainText("v2");
  await expect(compared).toHaveText(/ 2 bez zmian$/);
  await panel.getByRole("link", { name: /raport za/ }).click();

  await expect(page.getByRole("region", { name: "Wersja 2" })).toContainText("7719,70");
  await expect(page.getByRole("region", { name: "Historia wersji" }).getByRole("listitem").first()).toContainText("Bez rozmowy.");
  await page.screenshot({ path: "test-results/report-artifact.png", fullPage: true });
  await page.getByRole("button", { name: "Pokaż v1" }).click();
  await expect(page.getByRole("region", { name: "Wersja 1" })).toContainText("8357,97");
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await fits(page)).toBe(true);
  await page.screenshot({ path: "test-results/report-artifact-phone.png" });
  await page.getByRole("button", { name: "Kontynuuj od v1" }).click();
  await expect(card.first()).toBeVisible();
  await say(page, "A koszty według kategorii?");
  await expect(page.getByRole("region", { name: /^Kwarcowa Piekarnia/ })).toBeVisible();
  const { bodies } = await (await page.request.get(`${AGENTS}/stats`)).json();
  expect(bodies.at(-1).body).toMatchObject({ last: { company: "Kwarcowa Piekarnia", month: "2026-11" }, artifact: expect.stringMatching(/2026-11$/) });
});

test("a question from a button on the screen of invoices goes to its agent, and the window stays where the person is", async ({ page }) => {
  await page.request.get(`${AGENTS}/reset`);
  await page.goto("/");
  await say(page, "Przygotuj raport miesiąca Kwarcowej Piekarni");
  await page.getByRole("button", { name: OPEN }).click();
  const showing = page.frameLocator("iframe").getByRole("heading");
  await expect(showing).toHaveText("2026-11 lista");
  const title = page.getByRole("dialog", { name: "Okno faktur" }).getByText(/^Odpowiedź o: /);
  const about = (await title.first().textContent())!;
  await page.frameLocator("iframe").getByRole("button", { name: "Napisz do firmy" }).click();
  await expect(page.getByRole("article")).toHaveCount(4);
  await expect(page.getByRole("dialog", { name: "Okno faktur" })).toBeVisible();
  await expect.poll(async () => (await (await page.request.get(`${AGENTS}/stats`)).json()).bodies.at(-1).body.text).toBe("A koszty według kategorii?");
  await expect(title.first()).toHaveText(about);
});

test("a message to a company: the draft in the chat, an edit and the sending in the panel, one after another, are versions of one artifact", async ({ page }) => {
  await page.request.get(`${AGENTS}/reset`);
  await page.goto("/");
  await say(page, "Napisz do Kwarcowej Piekarni wiadomość o uwagach z zeszłego miesiąca");
  const card = page.getByRole("region", { name: "Wiadomość do firmy Kwarcowa Piekarnia" });
  await expect(card).toContainText("Szkic agenta");
  await expect(card).toContainText("kwarcowa-piekarnia@example.com");
  await expect(card).toContainText("obecny stan jest w oknie");
  await expect(page.getByText(/^Artefakt: Kwarcowa Piekarnia: wiadomość, listopad 2026 · v1$/)).toBeVisible();
  await page.screenshot({ path: "test-results/message-chat.png" });
  await card.getByRole("button", { name: OPEN }).click();
  const panel = page.getByRole("dialog", { name: "Okno faktur" });
  const keep = page.frameLocator("iframe").getByRole("button", { name: "Zapisz w Artefaktach" });

  let slow = true;
  await page.route("**/api/artifacts", async (route) => {
    const answer = await route.fetch();
    if (slow) await page.waitForTimeout(800);
    slow = false;
    await route.fulfill({ response: answer });
  });
  await page.request.post(`${AGENTS}/invoices/edit`, { data: { body: "Moje <b>słowa</b>" } });
  const edited = page.waitForRequest("**/api/artifacts");
  await keep.click();
  await edited;
  await page.waitForTimeout(300);
  await page.request.post(`${AGENTS}/invoices/send`);
  await keep.click();
  await expect(panel.getByText(/^Zapisane w Artefaktach:/)).toContainText("v3");

  await panel.getByRole("link", { name: /wiadomość/ }).click();
  await expect(page.getByRole("region", { name: "Wersja 3" })).toContainText("Wysłana (symulacja)");
  await expect(page.getByRole("region", { name: "Wersja 3" })).toContainText("Moje <b>słowa</b>");
  await page.screenshot({ path: "test-results/message-artifact.png", fullPage: true });
  await page.getByRole("button", { name: "Pokaż v1" }).click();
  await expect(page.getByRole("region", { name: "Wersja 1" })).toContainText("Szkic agenta");
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await fits(page)).toBe(true);
  await page.screenshot({ path: "test-results/message-artifact-phone.png" });
  await page.getByRole("button", { name: "Pokaż v2" }).click();
  await page.getByRole("button", { name: "Kontynuuj od v2" }).click();
  await expect(page.getByText(/^Zaczynasz od tekstu tej wersji/)).toBeVisible();
});

test("the open page shows that an agent is at work, and a new artifact without a reload", async ({ page, context }) => {
  await page.request.get(`${AGENTS}/reset`);
  await page.goto("/");
  await say(page, "papier wolno");
  await expect(page.getByRole("button", { name: /^Zatrzymaj/ })).toBeVisible();
  const artifacts = await context.newPage();
  await artifacts.goto("/artifacts");
  const status = artifacts.getByRole("status");
  await expect(status).toContainText("Agent jeszcze pracuje");
  await expect(status.getByRole("link", { name: "papier wolno" })).toHaveAttribute("href", /^\/\?c=/);
  await artifacts.setViewportSize({ width: 390, height: 800 });
  expect(await fits(artifacts)).toBe(true);
  await artifacts.screenshot({ path: "test-results/phone-artifacts-working.png" });
  await artifacts.setViewportSize({ width: 1440, height: 900 });
  await artifacts.screenshot({ path: "test-results/artifacts-working.png" });

  const names = artifacts.getByRole("list", { name: "Lista artefaktów" }).getByRole("listitem");
  const fresh = names.filter({ hasText: "326201_1.4119.16/9" }).filter({ hasText: /zmiany: \d/ });
  const before = (await fresh.count()) ? await fresh.first().innerText() : "";
  await say(page, "Odczytaj plan działki 326201_1.4119.16/9");
  await expect(page.getByText("Artefakt: Działka 326201_1.4119.16/9", { exact: true })).toBeVisible();
  await expect(fresh).toHaveCount(1);
  await expect.poll(() => fresh.first().innerText()).not.toBe(before);

  await page.getByRole("button", { name: /^Zatrzymaj/ }).first().click();
  await expect(status).toBeEmpty();
});
