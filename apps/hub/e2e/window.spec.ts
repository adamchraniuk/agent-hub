import { expect, type Locator, type Page, test } from "@playwright/test";

const say = async (page: Page, text: string) => {
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).fill(text);
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).press("Enter");
};
const box = async (what: Locator) => (await what.boundingBox())!;
const open = (page: Page) => page.getByRole("button", { name: "Otwórz działkę" });
const shown = (page: Page) => page.getByRole("dialog", { name: "Okno działki" });
const editor = (page: Page) => page.frameLocator("iframe");
const opened = (page: Page) => page.getByRole("navigation", { name: "Otwarte" });
const go = (page: Page, place: string) => page.getByRole("group", { name: "Położenie okna" }).getByRole("button", { name: place }).click();
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test.beforeEach(async ({ page }) => {
  await page.request.get("http://127.0.0.1:3042/reset");
  await page.goto("/");
  await say(page, "Pokaż działkę 326201_1.4119.16/9");
  await expect(open(page)).toBeVisible();
});

test("an answer opens nothing, and a click on its card opens the whole screen with the focus in it", async ({ page }) => {
  await expect(page.getByRole("button", { name: /^Zatrzymaj/ })).toHaveCount(0);
  await expect(page.locator("iframe")).toHaveCount(0);
  await open(page).click();
  await expect(shown(page).getByRole("heading")).toBeFocused();
  await expect(shown(page)).toHaveAttribute("aria-modal", "true");
  await expect.poll(() => box(shown(page))).toEqual({ x: 0, y: 0, width: 1440, height: 900 });
  expect(await page.locator("#shell").evaluate((shell: HTMLElement) => shell.inert)).toBe(true);
});

test("Back, Escape, the button and Escape in the editor close it, and the focus comes back to the card", async ({ page }) => {
  const address = page.url();
  for (const close of [() => page.goBack(), () => page.keyboard.press("Escape"), () => page.getByRole("button", { name: "Zamknij okno" }).click(), () => editor(page).getByLabel("Notatka").press("Escape")]) {
    await open(page).click();
    await expect(shown(page)).toBeVisible();
    await expect(editor(page).locator("#version")).not.toBeEmpty();
    await close();
    await expect(shown(page)).toBeHidden();
    await expect(open(page)).toBeFocused();
    await expect(page.getByRole("article")).toHaveCount(2);
    expect(page.url()).toBe(address);
  }
  await page.goForward();
  await expect(shown(page)).toBeVisible();
});

test("the window is dragged by its header, resized by its corner, and docks at the edge of the screen", async ({ page }) => {
  await open(page).click();
  await go(page, "Okno");
  await expect(shown(page)).toHaveAttribute("aria-modal", "false");
  const start = await box(shown(page));
  const by = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2);
    await page.mouse.move(to.x, to.y);
    await page.mouse.up();
  };
  const title = { x: start.x + 60, y: start.y + 20 };
  await by(title, { x: title.x - 200, y: title.y + 40 });
  expect(await box(shown(page))).toMatchObject({ x: start.x - 200, y: start.y + 40 });
  const moved = await box(shown(page));
  const corner = { x: moved.x + moved.width - 8, y: moved.y + moved.height - 8 };
  await by(corner, { x: corner.x - 150, y: corner.y - 100 });
  expect(await box(shown(page))).toMatchObject({ x: moved.x, y: moved.y, width: moved.width - 150, height: moved.height - 100 });
  await by({ x: moved.x + 60, y: moved.y + 20 }, { x: 5, y: 300 });
  await expect(page.getByRole("button", { name: "Z lewej" })).toHaveAttribute("aria-pressed", "true");
  expect((await box(shown(page))).height).toBe(900);
});

for (const [place, before] of [["Z lewej", true], ["Z prawej", false]] as const)
  test(`docked "${place}" it stands beside the chat, and the divider moves with the mouse and the keyboard`, async ({ page }) => {
    await open(page).click();
    await go(page, place);
    const chat = page.locator("#shell");
    const apart = async () => {
      const [window, page_] = [await box(shown(page)), await box(chat)];
      return before ? page_.x - (window.x + window.width) : window.x - (page_.x + page_.width);
    };
    expect(Math.abs(await apart())).toBeLessThan(2);
    const divider = page.getByRole("separator", { name: "Podział ekranu" });
    await expect(divider).toHaveAttribute("aria-valuenow", "46");
    await divider.focus();
    await page.keyboard.press("ArrowRight");
    await expect(divider).toHaveAttribute("aria-valuenow", "48");
    await page.keyboard.press("Shift+ArrowLeft");
    await expect(divider).toHaveAttribute("aria-valuenow", "38");
    const at = await box(divider);
    await page.mouse.move(at.x + 7, 200);
    await page.mouse.down();
    await page.mouse.move(720, 200, { steps: 4 });
    await page.mouse.up();
    await expect(divider).toHaveAttribute("aria-valuenow", "50");
    expect(Math.abs(await apart())).toBeLessThan(2);
    await page.mouse.move(720, 200);
    await page.mouse.down();
    await page.mouse.move(1430, 200, { steps: 4 });
    await page.mouse.up();
    await expect(divider).toHaveAttribute("aria-valuenow", "75");
    await say(page, "Pokaż działkę 326201_1.4119.16/9");
    await expect(page.getByRole("article")).toHaveCount(4);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

test("the keyboard alone moves and resizes the window", async ({ page }) => {
  await open(page).press("Enter");
  await page.getByRole("button", { name: "Okno", exact: true }).press("Enter");
  const start = await box(shown(page));
  const grip = page.getByRole("button", { name: /^Przesuń okno/ });
  await grip.press("ArrowLeft");
  await grip.press("ArrowDown");
  expect(await box(shown(page))).toMatchObject({ x: start.x - 24, y: start.y + 24, width: start.width });
  await grip.press("Shift+ArrowLeft");
  await grip.press("Shift+ArrowUp");
  expect(await box(shown(page))).toMatchObject({ x: start.x - 24, width: start.width - 24, height: start.height - 24 });
});

test("the frame loads once, and an edit survives each change of the window, closing and a change of the mode", async ({ page }) => {
  let loads = 0;
  page.on("request", (request) => { if (request.isNavigationRequest() && request.frame() !== page.mainFrame()) loads++; });
  await open(page).click();
  const note = editor(page).getByLabel("Notatka");
  await note.fill("niezapisane");
  await page.locator("iframe").evaluate((frame) => Object.assign(window, { first: frame }));
  const kept = async () => {
    await expect(note).toHaveValue("niezapisane");
    expect(await page.locator("iframe").evaluate((frame) => frame === (window as unknown as { first: Element }).first)).toBe(true);
    expect(loads).toBe(1);
  };
  await page.getByLabel("Co zmienić").fill("napisane w oknie");
  for (const place of ["Okno", "Z lewej", "Z prawej", "Okno", "Pełny ekran"]) {
    await go(page, place);
    await kept();
  }
  await expect(page.getByLabel("Co zmienić")).toHaveValue("napisane w oknie");
  await page.setViewportSize({ width: 390, height: 800 });
  await kept();
  await page.setViewportSize({ width: 1440, height: 900 });
  await go(page, "Z prawej");
  await page.locator(".account > summary").click();
  await page.getByRole("button", { name: "Ciemny" }).click();
  await expect(editor(page).locator("html")).toHaveAttribute("data-mode", "dark");
  await kept();
  await page.goBack();
  await expect(shown(page)).toBeHidden();
  await open(page).click();
  await expect(note).toBeVisible();
  await kept();
});

test("on a phone the window is always the whole screen, and Back closes it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await open(page).click();
  await expect.poll(() => box(shown(page))).toEqual({ x: 0, y: 0, width: 390, height: 800 });
  await expect(page.getByRole("group", { name: "Położenie okna" })).toHaveCount(0);
  await expect(editor(page).getByRole("heading")).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.goBack();
  await expect(shown(page)).toBeHidden();
  await page.getByRole("button", { name: "Menu i rozmowy" }).click();
  await page.locator("summary", { hasText: "Konto" }).click();
  await expect(page.getByRole("navigation", { name: "Pozostałe strony" }).getByRole("link")).toHaveCount(7);
  const menu = await box(page.locator(".side .account > div"));
  expect(menu.x + menu.width).toBeLessThanOrEqual(390);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("a window beside the chat stays with the conversation it was opened in", async ({ page }) => {
  const first = page.url();
  await open(page).click();
  await go(page, "Z prawej");
  await page.getByRole("link", { name: "Nowa rozmowa" }).click();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /^(Od czego zaczniemy|Nic na Ciebie nie czeka|Czeka|Biurko)/ })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(first);
  await expect(open(page)).toBeVisible();
});

test("after a change of conversation Back and Close only close the window", async ({ page }) => {
  await open(page).click();
  await go(page, "Z prawej");
  await page.getByRole("link", { name: "Nowa rozmowa" }).click();
  await expect(page.getByRole("heading", { name: /^(Od czego zaczniemy|Nic na Ciebie nie czeka|Czeka|Biurko)/ })).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  await say(page, "Pokaż działkę 326201_1.4119.16/9");
  await expect(open(page)).toBeVisible();
  const second = page.url();
  await open(page).click();
  await expect(shown(page)).toBeVisible();
  await page.goBack();
  await expect(shown(page)).toBeHidden();
  await open(page).click();
  await expect(shown(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(shown(page)).toBeHidden();
  await expect(page).toHaveURL(second);
});

test("each mode comes from the cookie with the first drawing, and the system decides before a choice", async ({ page, context }) => {
  const paper = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(paper).toBe("rgb(19, 26, 23)");
  await open(page).click();
  await expect(editor(page).locator("html")).toHaveAttribute("data-mode", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(editor(page).locator("html")).toHaveAttribute("data-mode", "light");
  await context.addCookies([{ name: "agent-hub.mode", value: "dark", url: page.url() }]);
  expect(await (await page.request.get(page.url())).text()).toContain('data-mode="dark"');
  for (const path of ["/", "/conversations", "/artifacts", "/runs", "/monitoring", "/log", "/agents", "/skills", "/graphs", "/evals"]) {
    await page.goto(path);
    expect(await paper()).toBe("rgb(19, 26, 23)");
  }
});

/** Answers the next question of the page, and says what it was. */
const answer = (page: Page, yes: boolean) => new Promise<string>((done) => page.once("dialog", (dialog) => { done(`${dialog.type()} ${dialog.message()}`); void (yes ? dialog.accept() : dialog.dismiss()); }));

test("text that is not saved in the window: the hub asks before each way that would lose it, and closing the window loses nothing", async ({ page }) => {
  const asked: string[] = [];
  page.on("dialog", (dialog) => asked.push(dialog.message()));
  const first = page.url();
  await page.getByRole("link", { name: "Nowa rozmowa" }).click();
  await expect(page.getByRole("heading", { name: /^(Od czego zaczniemy|Nic na Ciebie nie czeka|Czeka|Biurko)/ })).toBeVisible();
  await say(page, "Pokaż działkę 326201_1.4119.16/9");
  await expect(open(page)).toBeVisible();
  const own = page.url();
  await page.goto(first);
  await page.goto(own);
  await open(page).click();
  const note = editor(page).getByLabel("Notatka");
  await note.fill("niezapisane");
  await page.keyboard.press("Escape");
  await expect(shown(page)).toBeHidden();
  expect(asked).toEqual([]);

  const ways = [
    () => page.getByRole("link", { name: "Nowa rozmowa" }).click(),
    () => page.getByRole("link", { name: "Biurko" }).click(),
    () => page.getByRole("link", { name: "Wszystkie rozmowy" }).click(),
    () => opened(page).getByRole("link").first().click(),
    () => opened(page).getByRole("button", { name: /^Zamknij kartę/ }).last().click(),
    () => page.getByRole("link", { name: "Artefakty" }).click(),
  ];
  for (const way of ways) {
    const said = answer(page, false);
    await way();
    expect(await said).toBe("confirm W oknie jest niezapisany tekst. Porzucić go?");
    await expect(page).toHaveURL(own);
  }
  await open(page).click();
  await expect(note).toHaveValue("niezapisane");
  await page.keyboard.press("Escape");
  await expect(shown(page)).toBeHidden();

  const closing = answer(page, false);
  await page.evaluate(() => { setTimeout(() => location.reload()); });
  expect(await closing).toMatch(/^beforeunload/);
  await expect(page).toHaveURL(own);

  const count = asked.length;
  await open(page).click();
  await note.fill("");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Artefakty" }).click();
  await expect(page).toHaveURL("/artifacts");
  expect(asked).toHaveLength(count);
});

test("a person who drops the text goes on, also to another artifact, and Back asks too", async ({ page }) => {
  await page.getByRole("link", { name: "Artefakty" }).click();
  await expect(page).toHaveURL("/artifacts");
  await page.getByRole("link", { name: "Biurko" }).click();
  await say(page, "Czego brakuje w fakturach Kwarcowej Piekarni w zeszłym miesiącu?");
  await page.getByRole("button", { name: "Otwórz faktury" }).click();
  const screen = page.frameLocator("iframe");
  await screen.getByLabel("Notatka").fill("powód");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Okno faktur" })).toBeHidden();
  await say(page, "Pokaż działkę 326201_1.4119.16/9");
  await expect(open(page)).toBeVisible();
  const kept = answer(page, false);
  await open(page).click();
  expect(await kept).toContain("niezapisany tekst");
  await expect(shown(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Otwórz faktury" }).click();
  await expect(screen.getByLabel("Notatka")).toHaveValue("powód");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Okno faktur" })).toBeHidden();

  const here = page.url();
  const back = answer(page, false);
  await page.evaluate(() => history.go(-1));
  expect(await back).toContain("niezapisany tekst");
  await expect(page).toHaveURL(here);

  const dropped = answer(page, true);
  await open(page).click();
  await dropped;
  await expect(shown(page)).toBeVisible();
  await expect(editor(page).getByRole("heading")).toHaveText("Edytor 326201_1.4119.16/9");
});

test("a link clicked just before an answer ends still leads to its page", async ({ page }) => {
  await say(page, "papier wolno");
  await expect(page.getByRole("status")).toContainText("Zamówienia z hurtowni: agent pracuje");
  await page.route((url) => url.pathname === "/artifacts", async (route) => { await new Promise((next) => setTimeout(next, 1_500)); await route.continue(); });
  await page.getByRole("link", { name: "Artefakty" }).click();
  await page.getByRole("button", { name: "Zatrzymaj: Zamówienia z hurtowni" }).click();
  await expect(page.getByText("Zatrzymane. Ta odpowiedź może być niepełna.")).toBeVisible({ timeout: 1_400 });
  await expect(page).toHaveURL("/artifacts");
});
