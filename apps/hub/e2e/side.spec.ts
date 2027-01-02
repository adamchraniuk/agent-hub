import { expect, type Page, test } from "@playwright/test";

const side = (page: Page) => page.getByRole("complementary", { name: "Menu" });
const list = (page: Page) => side(page).getByRole("region", { name: "Twoje rozmowy" });
const talk = (page: Page, name: string) => list(page).getByRole("link", { name });
const field = (page: Page) => page.getByRole("textbox", { name: "Wiadomość", exact: true });
const title = (page: Page, name: string | RegExp) => page.getByRole("heading", { level: 1, name });
const DESK = /^(Od czego zaczniemy|Nic na Ciebie nie czeka|Czeka|Biurko)/;
const opener = (page: Page) => page.getByRole("button", { name: "Menu i rozmowy" });
const widthOf = async (page: Page) => (await side(page).boundingBox())!.width;
const say = async (page: Page, text: string) => { await field(page).fill(text); await field(page).press("Enter"); };
const ended = (page: Page, id: string) => expect.poll(async () => ((await (await page.request.get("/api/conversations")).json()) as { id: string; active: boolean }[]).find((one) => one.id === id)?.active).toBe(false);
const make = async (page: Page, ...texts: string[]) => {
  const ids: string[] = [];
  for (const text of texts) {
    const id = `lista-${crypto.randomUUID()}`;
    expect((await page.request.post("/api/chat", { data: { id, text, files: [], context: { parcelVariant: 0, parcelOpen: false } } })).ok()).toBe(true);
    await ended(page, id);
    ids.push(id);
  }
  return ids;
};

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(async ({ page }) => {
  await page.request.get("http://127.0.0.1:3042/reset");
  await page.goto("/");
});

test("a conversation is opened, found and deleted from the list, and only the open one leaves the page", async ({ page }) => {
  await page.goto("/");
  await expect(list(page)).toContainText("Tu pojawią się Twoje rozmowy.");
  const ids = await make(page, ...Array.from({ length: 11 }, (_, i) => `Potrzebuję ${20 + i} ryz papieru A4`));
  await page.goto("/artifacts");
  await expect(list(page).getByRole("list", { name: "Dzisiaj" }).getByRole("listitem")).toHaveCount(11);
  await expect(list(page).getByRole("link").first()).toHaveText("Potrzebuję 30 ryz papieru A4");

  const find = list(page).getByRole("searchbox", { name: "Szukaj rozmowy" });
  await find.fill("potrzebuje 25");
  await expect(list(page).getByRole("listitem")).toHaveCount(1);
  await talk(page, "Potrzebuję 25 ryz papieru A4").click();
  await expect(page).toHaveURL(`/?c=${ids[5]}`);
  await expect(talk(page, "Potrzebuję 25 ryz papieru A4")).toHaveAttribute("aria-current", "page");
  await find.fill("toner");
  await expect(list(page)).toContainText("Żadna rozmowa nie pasuje.");
  await find.fill("");

  const asked: string[] = [];
  let yes = false;
  page.on("dialog", (dialog) => { asked.push(dialog.message()); void (yes ? dialog.accept() : dialog.dismiss()); });
  const drop = (name: string) => list(page).getByRole("button", { name: `Usuń z listy: ${name}` });
  await drop("Potrzebuję 24 ryz papieru A4").focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => asked).toEqual([expect.stringContaining("Usunąć tę rozmowę i jej przebiegi z huba?")]);
  expect(asked[0]).toContain("Przy poprawionym tekście zostanie też to, jak brzmiał przed poprawkami.");
  await expect(talk(page, "Potrzebuję 24 ryz papieru A4")).toBeVisible();
  yes = true;
  await page.keyboard.press("Enter");
  await expect(talk(page, "Potrzebuję 24 ryz papieru A4")).toHaveCount(0);
  await expect(talk(page, "Potrzebuję 23 ryz papieru A4")).toBeFocused();
  await expect(page).toHaveURL(`/?c=${ids[5]}`);
  await drop("Potrzebuję 25 ryz papieru A4").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/");
  await expect(title(page, DESK)).toBeVisible();
  await expect(talk(page, "Potrzebuję 25 ryz papieru A4")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
});

test("the folded column stays folded after a reload, already in the first drawing, and its icons keep their names", async ({ page }) => {
  await page.goto("/artifacts");
  expect(await widthOf(page)).toBeGreaterThan(200);
  await side(page).getByRole("button", { name: "Zwiń listę" }).click();
  expect(await widthOf(page)).toBeLessThan(80);
  expect(await (await page.request.get("/artifacts")).text()).toMatch(/<aside[^>]*class="side folded/);
  await page.reload();
  expect(await widthOf(page)).toBeLessThan(80);
  await expect(list(page)).toBeHidden();
  await side(page).getByRole("link", { name: "Biurko" }).click();
  await expect(title(page, DESK)).toBeVisible();
  await side(page).locator(".account > summary").click();
  await expect(page.getByText("Rozmawiasz jako gość.")).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await side(page).getByRole("button", { name: "Rozwiń listę" }).click();
  await page.reload();
  expect(await widthOf(page)).toBeGreaterThan(200);
});

test("on a phone the list is a drawer: Escape, a click beside it and a choice close it", async ({ page }) => {
  const [first] = await make(page, "Potrzebuję 33 ryz papieru A4");
  await page.setViewportSize({ width: 380, height: 800 });
  await page.goto("/");
  await expect(list(page)).toBeHidden();
  await opener(page).click();
  await expect(talk(page, "Potrzebuję 33 ryz papieru A4")).toBeVisible();
  await expect(side(page).getByRole("button", { name: "Zwiń listę" })).toBeFocused();
  await expect(page.locator(".page")).toHaveJSProperty("inert", true);
  for (const one of await side(page).locator("a:visible, button:visible, summary:visible").all()) expect((await one.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press("Escape");
  await expect(list(page)).toBeHidden();
  await expect(opener(page)).toBeFocused();
  await opener(page).click();
  await page.mouse.click(365, 400);
  await expect(list(page)).toBeHidden();
  await expect(opener(page)).toBeFocused();
  await opener(page).click();
  await talk(page, "Potrzebuję 33 ryz papieru A4").click();
  await expect(page).toHaveURL(`/?c=${first}`);
  await expect(list(page)).toBeHidden();
  await opener(page).click();
  await side(page).getByRole("link", { name: "Nowa rozmowa" }).click();
  await expect(field(page)).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("files that are not sent are not dropped by the list without a question", async ({ page }) => {
  const [first, second] = await make(page, "Potrzebuję 35 ryz papieru A4", "Potrzebuję 36 ryz papieru A4");
  await page.goto(`/?c=${first}`);
  await expect(talk(page, "Potrzebuję 35 ryz papieru A4")).toHaveAttribute("aria-current", "page");
  await page.getByTestId("files").setInputFiles({ name: "faktura.xml", mimeType: "application/xml", buffer: Buffer.from("<a/>") });
  const asked: string[] = [];
  let yes = false;
  page.on("dialog", (dialog) => { asked.push(dialog.message()); void (yes ? dialog.accept() : dialog.dismiss()); });
  await talk(page, "Potrzebuję 36 ryz papieru A4").click();
  await side(page).getByRole("link", { name: "Nowa rozmowa" }).click();
  await list(page).getByRole("button", { name: "Usuń z listy: Potrzebuję 35 ryz papieru A4" }).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => asked).toEqual(Array(3).fill("Masz tu tekst albo pliki, które nie są zapisane ani wysłane. Porzucić je?"));
  await expect(page).toHaveURL(`/?c=${first}`);
  yes = true;
  await talk(page, "Potrzebuję 36 ryz papieru A4").click();
  await expect(page).toHaveURL(`/?c=${second}`);
});

test("a conversation in which an agent works says so, and stops saying it", async ({ page }) => {
  await page.goto("/");
  await say(page, "papier wolno");
  await expect(page).toHaveURL(/\?c=/);
  const id = new URL(page.url()).searchParams.get("c")!;
  await side(page).getByRole("link", { name: "Artefakty" }).click();
  await expect(talk(page, "papier wolno")).toContainText("agent pracuje");
  await talk(page, "papier wolno").click();
  await page.getByRole("button", { name: /^Zatrzymaj/ }).click();
  await ended(page, id);
  await expect(talk(page, "papier wolno")).not.toContainText("agent pracuje");
});

test("two hundred conversations scroll inside the column, the open one is in sight, and the same titles have their time", async ({ page }) => {
  const now = new Date();
  const rows = Array.from({ length: 200 }, (_, i) => ({ id: `dawna-${i}`, title: i % 50 ? `Rozmowa numer ${i}` : "Pokaż działkę", updatedAt: new Date(now.getTime() - i * 6 * 3_600_000).toISOString(), active: false }));
  await page.route(/\/api\/conversations$/, (route) => route.fulfill({ json: rows }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?c=dawna-150");
  const items = list(page).getByRole("listitem");
  await expect(items).toHaveCount(200);
  await expect(list(page).locator("[aria-current]")).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  await expect(side(page).locator(".account > summary")).toBeInViewport({ ratio: 1 });
  await expect(list(page).getByRole("link", { name: "Wszystkie rozmowy" })).toBeInViewport({ ratio: 1 });
  const same = items.filter({ hasText: "Pokaż działkę" }).locator("small");
  await expect(same).toHaveCount(4);
  expect(new Set(await same.allTextContents()).size).toBe(4);
  await expect(items.filter({ hasText: "Rozmowa numer 7" }).first().locator("small")).toHaveCount(0);
  await list(page).getByRole("searchbox").fill("numer 199");
  await expect(items).toHaveCount(1);
});

test("the column works from the keyboard in the order in which it is seen, and the button to delete shows itself", async ({ page }) => {
  await make(page, "Potrzebuję 37 ryz papieru A4");
  for (const width of [1440, 380]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const fold = side(page).getByRole("button", { name: "Zwiń listę" });
    if (width === 380) {
      await opener(page).focus();
      await page.keyboard.press("Enter");
      await expect(fold).toBeFocused();
    } else await fold.focus();
    await expect(talk(page, "Potrzebuję 37 ryz papieru A4")).toBeVisible();
    const drop = list(page).getByRole("button", { name: /^Usuń z listy/ });
    for (const next of [side(page).getByRole("link", { name: "Nowa rozmowa" }), side(page).getByRole("link", { name: "Biurko" }), side(page).getByRole("link", { name: "Artefakty" }), side(page).getByRole("navigation", { name: "Aplikacje" }).getByRole("link", { name: "Faktury" }), side(page).getByRole("navigation", { name: "Aplikacje" }).getByRole("link", { name: "Działki" }), talk(page, "Potrzebuję 37 ryz papieru A4"), drop, list(page).getByRole("link", { name: "Wszystkie rozmowy" }), side(page).locator(".account > summary")]) {
      await page.keyboard.press("Tab");
      await expect(next).toBeFocused();
      if (next === drop) await expect(drop).toHaveCSS("opacity", "1");
    }
    if (width === 1440) continue;
    await page.keyboard.press("Enter");
    await expect(page.getByText("Rozmawiasz jako gość.")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Rozmawiasz jako gość.")).toBeHidden();
    await expect(list(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(list(page)).toBeHidden();
    await expect(opener(page)).toBeFocused();
  }
});
