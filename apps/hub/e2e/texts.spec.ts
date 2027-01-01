import { expect, type Locator, type Page, test } from "@playwright/test";

const AGENTS = "http://127.0.0.1:3042";
const TEXT = "Zapraszamy na warsztaty ceramiczne, które odbendą się 14 stycznia o 17:00. Udział kosztuje 120 zł a ilość miejsc jest ograniczona. Zapisy: zapisy@example.com.";
const READY = "Zapraszamy na warsztaty ceramiczne, które odbędą się 14 stycznia o 17:00. Udział kosztuje 120 zł, a liczba miejsc jest ograniczona. Zapisy: zapisy@example.com.";
const say = async (page: Page, text: string) => {
  const box = page.getByRole("textbox", { name: "Wiadomość", exact: true });
  await box.fill(text);
  await box.press("Enter");
};
const card = (page: Page) => page.locator(".text-card");
const shown = (page: Page) => page.getByRole("dialog", { name: "Okno tekstu" });
const open = (page: Page) => card(page).last().getByRole("button", { name: /^(Zobacz różnice|Otwórz tekst)$/ }).click();
const view = (page: Page, name: string) => shown(page).getByRole("group", { name: "Widok" }).getByRole("button", { name });
const versions = (page: Page) => shown(page).getByRole("region", { name: "Wersje" }).getByRole("listitem");
const sideways = (at: Locator) => at.evaluate((one) => one.scrollWidth - one.clientWidth);
const lastBody = async (page: Page) => (await (await page.request.get(`${AGENTS}/stats`)).json()).bodies.at(-1).body;

test.beforeEach(async ({ page }) => {
  await page.request.get(`${AGENTS}/reset`);
  await page.goto("/");
  await say(page, `Popraw błędy: ${TEXT}`);
  await expect(card(page)).toBeVisible();
  await expect(page.getByText(/^Artefakt: .* v1$/)).toBeVisible();
});

test("the card is short and says that a change was left out, and only a click opens the differences", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await expect(card(page)).toContainText(READY);
  await expect(card(page)).toContainText("Zmiany pominięte, bo coś by zniknęło: 1");
  await expect(card(page).locator("button")).toHaveText(["Kopiuj", "Zobacz różnice"]);
  await expect(shown(page)).toHaveCount(0);

  await open(page);
  await expect(shown(page).getByRole("heading", { level: 2 })).toBeFocused();
  await expect(shown(page).locator(".prose del")).toHaveText(["odbendą", "ilość"]);
  await expect(shown(page).locator(".prose ins")).toHaveText(["odbędą", ",", "liczba"]);
  await expect(shown(page).locator(".prose mark")).toContainText("zapisy@example.com");
  const why = shown(page).getByRole("region", { name: "Co i dlaczego" });
  await expect(why.getByRole("listitem")).toHaveCount(4);
  await expect(why.getByRole("listitem").first()).toContainText("Pominięta, bo zniknęłoby: e-mail „zapisy@example.com”");
  await expect(why).toContainText("błąd ortograficzny");
  await expect(why.getByRole("listitem").nth(2)).toHaveText("zł,przecinek przed „a”");
  await expect(why).toContainText("Uwaga: Potwierdź, że godzina jest aktualna.");
  await expect(shown(page)).toContainText("Słowa: 22, wcześniej 22");
  await expect(page.locator("iframe")).toHaveCount(0);

  await view(page, "Obok siebie").click();
  await expect(shown(page).locator(".both .prose")).toHaveText([TEXT, READY].map((text) => text.replace("zapisy@example.com", "zapisy@example.com (zmiana pominięta)")));
  await view(page, "Gotowy tekst").click();
  await expect(shown(page).locator(".prose")).toHaveText(READY);
  await shown(page).getByRole("button", { name: "Kopiuj" }).click();
  await expect(shown(page).getByRole("button", { name: "Skopiowane" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(READY);

  await page.keyboard.press("Escape");
  await expect(shown(page)).toBeHidden();
  await expect(card(page).getByRole("button", { name: "Zobacz różnice" })).toBeFocused();
  await open(page);
  await page.goBack();
  await expect(shown(page)).toBeHidden();
});

test("a new version made in the window takes its place, says what is missing, and an older one can be seen", async ({ page }) => {
  await open(page);
  await shown(page).getByRole("button", { name: "Przetłumacz" }).click();
  await expect(shown(page).getByRole("heading", { level: 2 })).toHaveText("Tłumaczenie na angielski");
  expect(await lastBody(page)).toMatchObject({ text: "A teraz przetłumacz to", last: { result: READY }, artifact: expect.any(String) });
  await expect(versions(page)).toHaveCount(2);
  await expect(shown(page)).toContainText("W wyniku brakuje: liczba „120”.");
  await expect(view(page, "Różnice")).toHaveCount(0);
  await expect(shown(page).locator(".both .prose").first()).toHaveText(READY);
  await expect(shown(page).locator(".both h3").first()).toHaveText("Przed");

  await versions(page).filter({ hasText: "Wersja 1" }).getByRole("button").click();
  await expect(shown(page).getByRole("heading", { level: 2 })).toHaveText("Tekst, wersja 1");
  await expect(shown(page).locator(".prose del")).toHaveText(["odbendą", "ilość"]);
  await expect(shown(page).getByRole("button", { name: "Przetłumacz" })).toHaveCount(0);
  await expect(shown(page).getByRole("textbox")).toHaveCount(0);
  await shown(page).getByRole("button", { name: "Pokaż go" }).click();
  await expect(shown(page).getByRole("heading", { level: 2 })).toHaveText("Tłumaczenie na angielski");

  await shown(page).getByRole("textbox", { name: "Co zrobić z tekstem" }).fill("A teraz znowu po angielsku");
  await shown(page).getByRole("button", { name: "Wyślij" }).click();
  await expect(card(page)).toHaveCount(3);
  await expect(shown(page)).toBeVisible();
});

test("a corrected text without mistakes says so, and a translated message is shown as it was written", async ({ page }) => {
  await open(page);
  await shown(page).getByRole("button", { name: "Popraw jeszcze raz" }).click();
  await expect(shown(page)).toContainText("Agent nic nie zmienił.");
  await expect(versions(page)).toHaveCount(2);
  await page.keyboard.press("Escape");
  await say(page, "Przetłumacz na angielski: Spotkanie 5 stycznia o 10:00 w sali 12.");
  await expect(card(page)).toHaveCount(3);
  await open(page);
  await expect(shown(page).locator(".both h3").first()).toHaveText("Twoja wiadomość");
  await expect(shown(page).locator(".both .prose")).toHaveText(["Przetłumacz na angielski: Spotkanie 5 stycznia o 10:00 w sali 12.", "Meeting on January 5 at 10:00 in room 12."]);
  await expect(shown(page)).not.toContainText("wcześniej");
});

test("the page of the artifact shows the differences of each version, and what stays when the conversation is gone", async ({ page }) => {
  await page.getByRole("article").getByRole("link", { name: /^Poprawiony tekst: / }).click();
  const version = page.getByRole("region", { name: "Wersja 1" });
  await expect(version.locator(".prose del")).toHaveText(["odbendą", "ilość"]);
  await page.getByRole("button", { name: "Kontynuuj od v1" }).click();
  await expect(card(page)).toBeVisible();
  await page.route(/\/api\/artifacts\/[^/]+\/versions\/\d+$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), before: null } });
  });
  await page.getByRole("article").getByRole("link", { name: /^Poprawiony tekst: / }).click();
  await expect(version).toContainText("Nie ma już rozmowy, w której powstał ten tekst");
  await expect(version.locator(".prose")).toHaveText(READY);
  await expect(version.getByRole("listitem")).toHaveCount(4);
});

test("the text fits beside the chat and on a phone, in both modes, with every button large enough for a finger", async ({ page, context }) => {
  await open(page);
  await page.getByRole("group", { name: "Położenie okna" }).getByRole("button", { name: "Z prawej" }).click();
  await expect(versions(page)).toHaveCount(1);
  expect(await sideways(shown(page).locator(".pane"))).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 390, height: 844 });
  const colours = new Set<string>();
  for (const mode of ["light", "dark"]) {
    await context.addCookies([{ name: "agent-hub.mode", value: mode, domain: "127.0.0.1", path: "/" }]);
    await page.reload();
    expect(await sideways(page.locator("html"))).toBeLessThanOrEqual(0);
    await open(page);
    await expect(versions(page)).toHaveCount(1);
    expect(await sideways(shown(page).locator(".pane"))).toBeLessThanOrEqual(0);
    expect(await shown(page).locator(".pane").getByRole("button").evaluateAll((all) => all.filter((one) => Math.round(one.getBoundingClientRect().height) < 44).map((one) => one.textContent))).toEqual([]);
    colours.add(await shown(page).evaluate((one) => getComputedStyle(one).backgroundColor));
    await page.goBack();
  }
  expect(colours.size).toBe(2);
});
