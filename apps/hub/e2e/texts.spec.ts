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
const open = (page: Page) => card(page).last().getByRole("button", { name: /^(Przejrzyj poprawki|Otwórz tekst)$/ }).click();
const view = (page: Page, name: string) => shown(page).getByRole("group", { name: "Widok" }).getByRole("button", { name });
const versions = (page: Page) => shown(page).getByRole("region", { name: "Wersje" }).getByRole("listitem");
const onPage = (page: Page) => shown(page).locator(".prose");
const heading = (page: Page) => shown(page).locator(".lead h3");
/** A fix in the text, by its number. */
const fix = (page: Page, number: number) => shown(page).getByRole("button", { name: new RegExp(`^Poprawka ${number}:`) });
const notes = (page: Page) => shown(page).getByRole("list", { name: "Poprawki i powody" }).getByRole("listitem");
const copied = async (page: Page) => {
  await shown(page).getByRole("button", { name: /^(Kopiuj|Skopiowane)$/ }).click();
  await expect(shown(page).getByRole("button", { name: "Skopiowane" })).toBeVisible();
  return page.evaluate(() => navigator.clipboard.readText());
};
const save = (page: Page) => shown(page).getByRole("button", { name: "Zapisz tę wersję" });
/** What the page shows now, without the words that are crossed out. */
const reads = (page: Page) => onPage(page).evaluate((one) => { const copy = one.cloneNode(true) as HTMLElement; for (const gone of copy.querySelectorAll("del, .vh")) gone.remove(); return copy.textContent; });
const sideways = (at: Locator) => at.evaluate((one) => one.scrollWidth - one.clientWidth);
const lastBody = async (page: Page) => (await (await page.request.get(`${AGENTS}/stats`)).json()).bodies.at(-1).body;

test.beforeEach(async ({ page }) => {
  await page.request.get(`${AGENTS}/reset`);
  await page.goto("/");
  await say(page, `Popraw błędy: ${TEXT}`);
  await expect(card(page)).toBeVisible();
  await expect(page.getByText(/^Artefakt: .* v1$/)).toBeVisible();
});

test("the card is short and says that a change was left out, and a click opens the correction with every fix taken", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await expect(card(page)).toContainText(READY);
  await expect(card(page)).toContainText("Poprawki: 3");
  await expect(card(page)).toContainText("Zmiany pominięte, bo coś by zniknęło: 1");
  await expect(card(page).locator("button")).toHaveText(["Kopiuj", "Przejrzyj poprawki"]);
  await expect(shown(page)).toHaveCount(0);

  await open(page);
  await expect(shown(page).getByRole("heading", { level: 2 })).toBeFocused();
  await expect(heading(page)).toHaveText("Przyjęte poprawki: 3 z 3");
  await expect(onPage(page).locator("del")).toHaveText(["odbendą", "ilość"]);
  await expect(onPage(page).locator("ins")).toHaveText(["odbędą", ",", "liczba"]);
  await expect(onPage(page).locator("mark")).toContainText("zapisy@example.com");
  expect(await reads(page)).toBe(READY);
  await expect(notes(page)).toHaveCount(4);
  await expect(notes(page).first()).toContainText("błąd ortograficzny");
  await expect(notes(page).first()).toContainText("Przyjęta.");
  await expect(notes(page).nth(1).getByRole("heading")).toHaveText("zł,");
  await expect(notes(page).last()).toContainText("Pominięta, bo zniknęłoby: e-mail „zapisy@example.com”");
  await expect(notes(page).last().getByRole("button")).toHaveCount(0);
  await expect(shown(page)).toContainText("Uwaga: Potwierdź, że godzina jest aktualna.");
  await expect(shown(page)).toContainText("Słowa: 22");
  await expect(shown(page)).not.toContainText("wcześniej");
  await expect(save(page)).toHaveCount(0);
  await expect(page.locator("iframe")).toHaveCount(0);

  await view(page, "Obok siebie").click();
  await expect(shown(page).locator(".both .prose")).toHaveText([TEXT, READY]);
  await view(page, "Gotowy tekst").click();
  await expect(onPage(page)).toHaveText(READY);
  expect(await copied(page)).toBe(READY);

  await page.keyboard.press("Escape");
  await expect(shown(page)).toBeHidden();
  await expect(card(page).getByRole("button", { name: "Przejrzyj poprawki" })).toBeFocused();
  await open(page);
  await page.goBack();
  await expect(shown(page)).toBeHidden();
});

test("each fix is left or taken by a click, in the margin or from the keyboard, and the copy is what the page shows", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await expect(fix(page, 1)).toHaveAccessibleName("Poprawka 1: „odbendą” na „odbędą”. Przyjęta.");
  await fix(page, 3).click();
  await expect(fix(page, 3)).toHaveAccessibleName("Poprawka 3: „ilość” na „liczba”. Zostaje Twoje.");
  await expect(heading(page)).toHaveText("Przyjęte poprawki: 2 z 3");
  await expect(notes(page).nth(2)).toContainText("Propozycja: „liczba”");
  const own = READY.replace("liczba", "ilość");
  expect(await reads(page)).toBe(own);
  expect(await copied(page)).toBe(own);

  await shown(page).getByRole("button", { name: "Zostaw moje: bez „,”" }).click();
  expect(await reads(page)).toBe(TEXT.replace("odbendą", "odbędą"));
  await shown(page).getByRole("button", { name: "Przyjmij: „ilość” na „liczba”" }).click();
  expect(await reads(page)).toBe(READY.replace("zł,", "zł"));

  await fix(page, 1).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await expect(fix(page, 2)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(heading(page)).toHaveText("Przyjęte poprawki: 2 z 3");
  const kept = READY.replace("odbędą", "odbendą");
  await view(page, "Gotowy tekst").click();
  await expect(onPage(page)).toHaveText(kept);
  await view(page, "Korekta").click();
  await shown(page).getByRole("button", { name: "Cofnij wybór" }).click();
  await expect(heading(page)).toHaveText("Przyjęte poprawki: 3 z 3");
  await expect(save(page)).toHaveCount(0);
});

test("saving makes a new version with exactly the text on the page, and a later choice begins from it", async ({ page }) => {
  await open(page);
  await fix(page, 3).click();
  await fix(page, 2).click();
  await save(page).click();
  await expect(versions(page)).toHaveCount(2);
  expect(await lastBody(page)).toMatchObject({ text: "Zapisz tę wersję. Zostaw moje: bez „,”, „ilość”.", act: { left: [1, 2] }, last: { result: READY, source: { text: TEXT } }, artifact: expect.any(String) });
  await expect(heading(page)).toHaveText("Przyjęte poprawki: 1 z 3");
  const own = TEXT.replace("odbendą", "odbędą");
  expect(await reads(page)).toBe(own);
  await expect(save(page)).toHaveCount(0);
  await expect(card(page).last()).toContainText(own);
  await expect(card(page).last()).toContainText("Poprawki: 1, Twoje: 2");

  await fix(page, 2).click();
  await fix(page, 3).click();
  await save(page).click();
  await expect(versions(page)).toHaveCount(3);
  expect(await lastBody(page)).toMatchObject({ text: "Zapisz tę wersję ze wszystkimi poprawkami.", act: { left: [] }, last: { result: own } });
  await expect(heading(page)).toHaveText("Przyjęte poprawki: 3 z 3");

  await versions(page).filter({ hasText: "Wersja 2" }).getByRole("button").click();
  await expect(shown(page).getByRole("heading", { level: 2 })).toHaveText("Tekst, wersja 2");
  await expect(heading(page)).toHaveText("Przyjęte poprawki: 1 z 3");
  await fix(page, 1).click();
  await expect(shown(page)).toContainText("Zapisać wybór można tylko w ostatnim tekście rozmowy.");
  await expect(save(page)).toHaveCount(0);
});

test("a choice that the agent refuses stays on the page and can be saved again", async ({ page }) => {
  await open(page);
  await fix(page, 1).click();
  await page.route("**/api/chat", async (route) => {
    const body = route.request().postDataJSON();
    body.act.data.of = "other";
    await route.continue({ postData: JSON.stringify(body) });
  }, { times: 1 });
  await save(page).click();
  await expect(shown(page)).toContainText("Ten wybór nie pasuje już do ostatniego tekstu");
  await expect(versions(page)).toHaveCount(1);
  await expect(heading(page)).toHaveText("Przyjęte poprawki: 2 z 3");
  await save(page).click();
  await expect(versions(page)).toHaveCount(2);
});

test("while a choice is being saved nothing else can be chosen, so a late answer replaces no newer choice", async ({ page }) => {
  await open(page);
  await fix(page, 1).click();
  let held: unknown;
  await page.route("**/api/chat", (route) => { held = route.request().postDataJSON(); return route.fulfill({ json: {} }); }, { times: 1 });
  await save(page).click();
  await expect.poll(() => held).toBeTruthy();
  await page.waitForTimeout(300);
  await expect(shown(page).getByRole("button", { name: "Zapisuję…" })).toBeDisabled();
  await fix(page, 2).click({ force: true });
  await expect(heading(page)).toHaveText("Przyjęte poprawki: 2 z 3");
  expect((await page.request.post("/api/chat", { data: held })).ok()).toBe(true);
  await expect(versions(page)).toHaveCount(2);
  await fix(page, 2).click();
  await expect(heading(page)).toHaveText("Przyjęte poprawki: 1 z 3");
});

test("leaving with a choice that is not saved asks first", async ({ page }) => {
  const asked: string[] = [];
  let answer = false;
  page.on("dialog", (dialog) => { asked.push(dialog.message()); void (answer ? dialog.accept() : dialog.dismiss()); });
  await open(page);
  await shown(page).getByRole("button", { name: "Krócej" }).click();
  await expect(versions(page)).toHaveCount(2);
  await versions(page).filter({ hasText: "Wersja 1" }).getByRole("button").click();
  await fix(page, 1).click();
  expect(asked).toEqual([]);

  await versions(page).filter({ hasText: "Wersja 2" }).getByRole("button").click();
  await shown(page).getByRole("link", { name: "Otwórz wersję 1 w Artefaktach" }).click();
  await shown(page).getByRole("button", { name: "Pokaż go" }).click();
  expect(asked).toHaveLength(3);
  await expect(heading(page)).toHaveText("Przyjęte poprawki: 2 z 3");
  answer = true;
  await versions(page).filter({ hasText: "Wersja 2" }).getByRole("button").click();
  await expect(shown(page).getByRole("heading", { level: 2 })).toHaveText("Krótsza wersja");
  expect(asked).toHaveLength(4);
});

test("a question with a choice that is not saved asks first too, and the answer then takes the window", async ({ page }) => {
  await open(page);
  await fix(page, 1).click();
  page.once("dialog", (dialog) => void dialog.dismiss());
  await shown(page).getByRole("button", { name: "Oficjalnie" }).click();
  await expect(heading(page)).toHaveText("Przyjęte poprawki: 2 z 3");
  await expect(versions(page)).toHaveCount(1);
  page.once("dialog", (dialog) => void dialog.accept());
  await shown(page).getByRole("button", { name: "Oficjalnie" }).click();
  await expect(shown(page).getByRole("heading", { level: 2 })).toHaveText("Oficjalna wersja");
  await expect(versions(page)).toHaveCount(2);
});

test("a shorter and a formal version come from the model after a click that says so, and the earlier ones stay", async ({ page }) => {
  await open(page);
  const shorter = shown(page).getByRole("group", { name: "A gdyby napisać" }).getByRole("button", { name: "Krócej" });
  await expect(shorter).toHaveAccessibleDescription(/Napisze to model i powstanie nowa wersja/);
  await shorter.click();
  await expect(shown(page).getByRole("heading", { level: 2 })).toHaveText("Krótsza wersja");
  expect(await lastBody(page)).toMatchObject({ text: "Napisz to krócej", last: { result: READY } });
  expect(await lastBody(page)).not.toHaveProperty("act");
  await expect(shown(page)).toContainText("Słowa: 13, wcześniej 22");
  await expect(view(page, "Korekta")).toHaveCount(0);
  await expect(shown(page).locator(".both .prose").first()).toHaveText(READY);
  await expect(shown(page).locator(".both .prose").last()).toContainText("Warsztaty ceramiczne 14 stycznia");
  await shown(page).getByRole("button", { name: "Przetłumacz" }).click();
  await expect(shown(page).getByRole("heading", { level: 2 })).toHaveText("Tłumaczenie na angielski");
  await shown(page).getByRole("button", { name: "Oficjalnie" }).click();
  await expect(shown(page).getByRole("heading", { level: 2 })).toHaveText("Oficjalna wersja");
  await expect(versions(page)).toHaveCount(4);
  await versions(page).filter({ hasText: "Wersja 1" }).getByRole("button").click();
  await expect(heading(page)).toHaveText("Przyjęte poprawki: 3 z 3");
});

test("a translation says what is missing, and an older version can be seen", async ({ page }) => {
  await open(page);
  await shown(page).getByRole("button", { name: "Przetłumacz" }).click();
  await expect(shown(page).getByRole("heading", { level: 2 })).toHaveText("Tłumaczenie na angielski");
  expect(await lastBody(page)).toMatchObject({ text: "A teraz przetłumacz to", last: { result: READY }, artifact: expect.any(String) });
  await expect(versions(page)).toHaveCount(2);
  await expect(shown(page)).toContainText("W wyniku brakuje: liczba „120”.");
  await expect(shown(page).locator(".both .prose").first()).toHaveText(READY);
  await expect(shown(page).locator(".both h3").first()).toHaveText("Przed");

  await versions(page).filter({ hasText: "Wersja 1" }).getByRole("button").click();
  await expect(shown(page).getByRole("heading", { level: 2 })).toHaveText("Tekst, wersja 1");
  await expect(onPage(page).locator("del")).toHaveText(["odbendą", "ilość"]);
  await expect(shown(page).getByRole("button", { name: "Przetłumacz" })).toHaveCount(0);
  await expect(shown(page).getByRole("group", { name: "A gdyby napisać" })).toHaveCount(0);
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
  await expect(heading(page)).toHaveText("Agent nic nie zmienił");
  await expect(versions(page)).toHaveCount(2);
  await page.keyboard.press("Escape");
  await say(page, "Przetłumacz na angielski: Spotkanie 5 stycznia o 10:00 w sali 12.");
  await expect(card(page)).toHaveCount(3);
  await open(page);
  await expect(shown(page).locator(".both h3").first()).toHaveText("Twoja wiadomość");
  await expect(shown(page).locator(".both .prose")).toHaveText(["Przetłumacz na angielski: Spotkanie 5 stycznia o 10:00 w sali 12.", "Meeting on January 5 at 10:00 in room 12."]);
  await expect(shown(page)).not.toContainText("wcześniej");
});

test("a text from before the agent sent its places opens as it did, and a choice in it can be copied", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await say(page, `Popraw dawno temu: ${TEXT}`);
  await expect(card(page)).toHaveCount(2);
  await open(page);
  await expect(onPage(page).locator("del")).toHaveText(["odbendą", "ilość"]);
  await fix(page, 1).click();
  await expect(shown(page)).toContainText("Ten tekst powstał, zanim agent umiał zapisać wybór.");
  await expect(save(page)).toHaveCount(0);
  expect(await copied(page)).toBe(READY.replace("odbędą", "odbendą"));
});

test("the page of the artifact has the same correction, and saving there goes on in the conversation", async ({ page }) => {
  await page.getByRole("article").getByRole("link", { name: /^Poprawiony tekst: / }).click();
  const version = page.getByRole("region", { name: "Wersja 1" });
  await expect(version.locator(".prose del")).toHaveText(["odbendą", "ilość"]);
  await version.getByRole("button", { name: /^Poprawka 3:/ }).click();
  await expect(version).toContainText("Przyjęte poprawki: 2 z 3");
  page.once("dialog", (dialog) => void dialog.dismiss());
  await page.getByRole("button", { name: "Kontynuuj od v1" }).click();
  await expect(version).toContainText("Przyjęte poprawki: 2 z 3");
  await version.getByRole("button", { name: "Zapisz tę wersję" }).click();
  await expect(card(page).last()).toContainText("Poprawki: 2, Twoje: 1");
  await expect(page.getByText(/^Artefakt: .* v2$/)).toBeVisible();
  expect(await lastBody(page)).toMatchObject({ act: { left: [2] }, last: { result: READY } });
});

test("when the conversation of an old text is gone, its page shows the finished text and says why", async ({ page }) => {
  await say(page, `Popraw dawno temu: ${TEXT}`);
  await expect(card(page)).toHaveCount(2);
  await page.route(/\/api\/artifacts\/[^/]+\/versions\/\d+$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), before: null } });
  });
  await page.getByRole("article").getByRole("link", { name: /^Poprawiony tekst: / }).last().click();
  const version = page.getByRole("region", { name: "Wersja 1" });
  await expect(version).toContainText("Nie ma już rozmowy, w której powstał ten tekst");
  await expect(version.locator(".prose")).toHaveText(READY);
  await expect(version.getByRole("listitem")).toHaveCount(4);
  await expect(version.getByRole("button", { name: /^(Poprawka|Zostaw moje)/ })).toHaveCount(0);
});

test("the notes stand beside their places on a wide screen and under the text on a phone", async ({ page }) => {
  await open(page);
  const laid = () => shown(page).locator(".spread").evaluate((root) => {
    const box = (one: Element) => { const { left, right, top, bottom } = one.getBoundingClientRect(); return { left, right, top, bottom }; };
    return { paper: box(root.querySelector(".doc")!), text: box(root.querySelector(".prose")!), notes: [...root.querySelectorAll<HTMLElement>("[data-note]")].map((note) => ({ note: box(note), title: box(note.querySelector("h3")!), place: box(root.querySelector(`[data-of="${note.dataset.note}"]`)!) })) };
  });
  await expect(async () => {
    const { paper, notes } = await laid();
    notes.forEach(({ note }, at) => {
      expect(note.left).toBeGreaterThan(paper.right);
      if (at) expect(note.top).toBeGreaterThanOrEqual(notes[at - 1]!.note.bottom);
    });
    expect(Math.abs(notes[0]!.title.top - notes[0]!.place.top)).toBeLessThan(14);
  }).toPass();
  await page.setViewportSize({ width: 380, height: 800 });
  await expect(async () => {
    const { text, notes } = await laid();
    for (const { note } of notes) expect(note.top).toBeGreaterThanOrEqual(text.bottom);
  }).toPass();
  await fix(page, 1).click();
  await expect(save(page)).toBeInViewport();
});

test("the text fits beside the chat and on a phone, in both modes, with every button large enough for a finger", async ({ page, context }) => {
  await open(page);
  await page.getByRole("group", { name: "Położenie okna" }).getByRole("button", { name: "Z prawej" }).click();
  await expect(versions(page)).toHaveCount(1);
  expect(await sideways(shown(page).locator(".pane"))).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 380, height: 844 });
  const colours = new Set<string>();
  for (const mode of ["light", "dark"]) {
    await context.addCookies([{ name: "agent-hub.mode", value: mode, domain: "127.0.0.1", path: "/" }]);
    await page.reload();
    expect(await sideways(page.locator("html"))).toBeLessThanOrEqual(0);
    await open(page);
    await expect(versions(page)).toHaveCount(1);
    expect(await sideways(shown(page).locator(".pane"))).toBeLessThanOrEqual(0);
    expect(await shown(page).locator(".pane").getByRole("button").evaluateAll((all) => all.filter((one) => !one.closest(".prose") && Math.round(one.getBoundingClientRect().height) < 44).map((one) => one.textContent))).toEqual([]);
    colours.add(await shown(page).evaluate((one) => getComputedStyle(one).backgroundColor));
    await page.goBack();
  }
  expect(colours.size).toBe(2);
});
