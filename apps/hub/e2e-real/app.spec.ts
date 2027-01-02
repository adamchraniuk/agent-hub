import { expect, type Page, test } from "@playwright/test";
import { companyOf, history as imports, invoices, monthOf, rows, viewOf } from "../../invoice-assistant/e2e/screen";

const side = (page: Page) => page.getByRole("complementary", { name: "Menu" });
const places = (page: Page) => side(page).getByRole("navigation", { name: "Faktury" });
const talks = (page: Page) => side(page).getByRole("region", { name: "Rozmowy o fakturach" });
const field = (page: Page) => page.getByRole("textbox", { name: "Wiadomość", exact: true });
const screenOf = (page: Page) => page.frameLocator("iframe");
const at = (page: Page) => { const { pathname, searchParams } = new URL(page.url()); return [pathname, ...[...searchParams.keys()].sort()].join(" "); };
/** The frame keeps this only as long as nobody loads it again. */
const leaveMark = (page: Page) => screenOf(page).locator("body").evaluate(() => { (window as { mark?: true }).mark = true; });
const hasMark = (page: Page) => screenOf(page).locator("body").evaluate(() => (window as { mark?: true }).mark === true);

test("each place of the invoices has an address, and reload, Back and Forward keep it without loading the screen again", async ({ page }) => {
  await page.goto("/");
  const apps = side(page).getByRole("navigation", { name: "Aplikacje" });
  await apps.getByRole("link", { name: /^Faktury/ }).click();
  await expect.poll(() => at(page)).toBe("/apps/invoices/start");
  const screen = screenOf(page);
  await expect(screen.getByRole("region", { name: "Start", exact: true })).toBeVisible();
  await places(page).getByRole("link", { name: /^Faktury/ }).click();
  await expect.poll(() => at(page)).toBe("/apps/invoices/list");
  await expect(rows(screen).first()).toBeVisible();
  await expect(screen.getByRole("navigation", { name: "Widok" })).toHaveCount(0);
  await expect(places(page).getByRole("link")).toHaveText([/^Start/, /^Faktury/, /^Do sprawdzenia/, /^Wiadomości/, /^Raporty/]);
  await leaveMark(page);

  await companyOf(screen).selectOption({ label: "Kwarcowa Piekarnia" });
  await expect.poll(() => at(page)).toBe("/apps/invoices/list company");
  await invoices(screen).first().click();
  await expect.poll(() => at(page)).toBe("/apps/invoices/list company invoice");
  const opened = page.url();
  const heading = await screen.getByRole("heading", { level: 2 }).first().textContent();

  await places(page).getByRole("link", { name: /^Do sprawdzenia/ }).click();
  await expect.poll(() => at(page)).toBe("/apps/invoices/queue company");
  await expect(screen.getByRole("region", { name: "Po kolei", exact: true })).toBeVisible();
  await expect(places(page).getByRole("link", { name: /^Do sprawdzenia/ })).toHaveAttribute("aria-current", "page");
  await places(page).getByRole("link", { name: "Raporty" }).click();
  await expect(screen.getByRole("region", { name: "Raport miesiąca" })).toBeVisible();

  await page.goBack();
  await expect(screen.getByRole("region", { name: "Po kolei", exact: true })).toBeVisible();
  await page.goBack();
  await expect(screen.getByRole("heading", { level: 2 }).first()).toHaveText(heading!);
  expect(page.url()).toBe(opened);
  await page.goForward();
  await expect(screen.getByRole("region", { name: "Po kolei", exact: true })).toBeVisible();
  expect(await hasMark(page)).toBe(true);

  await page.goto(opened);
  await expect(screen.getByRole("heading", { level: 2 }).first()).toHaveText(heading!);
  await expect(companyOf(screen).locator("option:checked")).toHaveText("Kwarcowa Piekarnia");
  await page.reload();
  await expect(screen.getByRole("heading", { level: 2 }).first()).toHaveText(heading!);

  await side(page).getByRole("link", { name: "Cały Agent Hub" }).click();
  await expect.poll(() => at(page)).toBe("/");
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("a question beside the invoices goes to their agent, its card leads the screen, and the conversation is in both lists", async ({ page }) => {
  await page.goto("/apps/invoices/report");
  const screen = screenOf(page);
  await expect(screen.getByRole("region", { name: "Raport miesiąca" })).toBeVisible();
  await leaveMark(page);
  await expect(field(page)).toHaveAttribute("placeholder", "Zapytaj o faktury…");
  // The words alone would lead the router to the orders.
  const question = "Czego brakuje w Kwarcowej Piekarni w zeszłym miesiącu, a nie w zamówieniach papieru?";
  await field(page).fill(question);
  await field(page).press("Enter");
  const card = page.getByRole("region", { name: /^Kwarcowa Piekarnia/ });
  await expect(card.getByText(/^Do wyjaśnienia: /)).toBeVisible();
  await expect.poll(() => at(page)).toBe("/apps/invoices/report c");
  await expect(screen.getByRole("region", { name: "Raport miesiąca" })).toBeVisible();
  await expect(talks(page).getByRole("link", { name: question.slice(0, 40) })).toHaveAttribute("aria-current", "page");

  await card.getByRole("button", { name: "Opakowania Szary Zając" }).click();
  await expect(screen.getByRole("heading", { name: /OZ\// })).toBeVisible();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/apps/invoices/list");
  await expect(card).toBeVisible();
  expect(await hasMark(page)).toBe(true);

  await field(page).press("Escape");
  await expect(card).toBeHidden();
  await expect(screen.getByRole("heading", { name: /OZ\// })).toBeVisible();
  await expect(field(page)).toBeFocused();
  await page.goBack();
  await expect(card).toBeVisible();
  await page.reload();
  await expect(card).toBeVisible();
  await expect(screen.getByRole("heading", { name: /OZ\// })).toBeVisible();

  await side(page).getByRole("link", { name: "Cały Agent Hub" }).click();
  await side(page).getByRole("region", { name: "Twoje rozmowy" }).getByRole("link", { name: question.slice(0, 40) }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Czego brakuje");
  await expect(page.getByRole("region", { name: /^Kwarcowa Piekarnia/ })).toBeVisible();
});

test.describe("in an Office of its own", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("one number of matters stands at the invoices everywhere, goes down with a decision, and is named when the queue is only of one company", async ({ page }) => {
    await page.goto("/");
    await page.goto("/apps/invoices/queue");
    const screen = screenOf(page);
    const matter = screen.getByRole("region", { name: "Po kolei", exact: true });
    await expect(matter).toContainText(/Sprawa 1 z \d+/);
    const all = Number(/Sprawa 1 z (\d+)/.exec((await matter.textContent())!)![1]);
    const count = places(page).getByRole("link", { name: /^Do sprawdzenia/ }).locator(".count > span").first();
    await expect(count).toHaveText(String(all));
    const heading = matter.getByRole("heading", { level: 2 });
    for (let n = 2; !/^Gdzie jest faktura/.test((await heading.textContent())!); n++) {
      await matter.getByRole("button", { name: "Zostaw na później" }).click();
      await expect(matter).toContainText(`Sprawa ${n} z ${all}`);
    }
    await matter.getByRole("button", { name: "To jest w porządku…" }).click();
    await matter.getByRole("textbox").first().fill("Umowa zakończona");
    await matter.getByRole("textbox").first().press("Enter");
    await expect(matter).toContainText(`zostało: ${all - 1}`);
    await expect(count).toHaveText(String(all - 1));

    await places(page).getByRole("link", { name: /^Faktury/ }).click();
    await companyOf(screen).selectOption({ label: "Kwarcowa Piekarnia" });
    await expect.poll(() => at(page)).toBe("/apps/invoices/list company");
    await places(page).getByRole("link", { name: /^Do sprawdzenia/ }).click();
    await expect(matter).toContainText(`w całym biurze: ${all - 1}`);
    const colors = await matter.locator(".prog span").evaluate((line) => [line, line.querySelector("small")!].map((one) => getComputedStyle(one).color));
    expect(colors[1]).toBe(colors[0]);
    await expect(count).toHaveText(String(all - 1));

    await page.setViewportSize({ width: 380, height: 800 });
    await expect(page.getByRole("main").getByRole("navigation", { name: "Faktury" }).getByRole("link", { name: /^Do sprawdzenia/ }).locator(".count > span").first()).toHaveText(String(all - 1));
    await page.setViewportSize({ width: 1440, height: 900 });
    await side(page).getByRole("link", { name: "Cały Agent Hub" }).click();
    await expect(side(page).getByRole("navigation", { name: "Aplikacje" }).getByRole("link", { name: /^Faktury/ }).locator(".count > span").first()).toHaveText(String(all - 1));
  });

  test("a deleted invoice leaves the address of the hub and the number in the column, and an old address of it leads back to the list", async ({ page }) => {
    await page.goto("/");
    await page.goto("/apps/invoices/add");
    const screen = screenOf(page);
    const count = places(page).getByRole("link", { name: /^Do sprawdzenia/ }).locator(".count");
    await expect(count).toBeVisible();
    const before = await count.textContent();
    await screen.getByTestId("files").setInputFiles("../invoice-assistant/samples/cost-bakery.xml");
    await imports(screen).getByRole("button", { name: "OR/2026/12/308" }).click();
    await expect.poll(() => at(page)).toBe("/apps/invoices/list invoice");
    await expect(count).not.toHaveText(before!);
    const old = page.url();
    await viewOf(screen).getByRole("button", { name: "Usuń fakturę i plik" }).click();
    await screen.getByRole("dialog", { name: "Usunąć fakturę i plik?" }).getByRole("button", { name: "Usuń", exact: true }).click();
    await expect.poll(() => at(page)).toBe("/apps/invoices/list");
    await expect(count).toHaveText(before!);

    await page.goto(old);
    await expect(viewOf(screen).getByRole("heading", { name: "Tej faktury już nie ma" })).toBeVisible();
    await expect(viewOf(screen).getByRole("button", { name: "Spróbuj ponownie" })).toHaveCount(0);
    await viewOf(screen).getByRole("button", { name: "Wróć do listy" }).click();
    await expect.poll(() => at(page)).toBe("/apps/invoices/list");
    await expect(rows(screen).first()).toBeVisible();
  });
});

test("text that is not saved on the screen is asked about once, also from the column and with Back", async ({ page }) => {
  await page.goto("/apps/invoices/list");
  const screen = screenOf(page);
  await places(page).getByRole("link", { name: /^Do sprawdzenia/ }).click();
  const matter = screen.getByRole("region", { name: "Po kolei", exact: true });
  await expect(matter).toBeVisible();
  await matter.getByRole("button", { name: "To jest w porządku…" }).first().click();
  await matter.getByRole("textbox").first().fill("coś innego");
  const asked: string[] = [];
  let leaves = false;
  page.on("dialog", (dialog) => { asked.push(dialog.message()); void (leaves ? dialog.accept() : dialog.dismiss()); });
  await places(page).getByRole("link", { name: "Raporty" }).click();
  expect(asked).toHaveLength(1);
  expect(at(page)).toBe("/apps/invoices/queue");
  await expect(matter.getByRole("textbox").first()).toHaveValue("coś innego");
  await page.evaluate(() => history.back());
  await expect.poll(() => asked.length).toBe(2);
  expect(at(page)).toBe("/apps/invoices/queue");
  leaves = true;
  await places(page).getByRole("link", { name: "Raporty" }).click();
  await expect(screen.getByRole("region", { name: "Raport miesiąca" })).toBeVisible();
  expect(asked).toHaveLength(3);
  await places(page).getByRole("link", { name: /^Wiadomości/ }).click();
  await expect.poll(() => at(page)).toBe("/apps/invoices/messages");
  expect(asked).toHaveLength(3);
});

test("on a phone the places are a row at the top, and the conversation lies over the screen", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  await page.goto("/apps/invoices/list");
  const screen = screenOf(page);
  const row = page.getByRole("main").getByRole("navigation", { name: "Faktury" });
  await expect(rows(screen).first()).toBeVisible();
  await row.getByRole("link", { name: /^Do sprawdzenia/ }).click();
  await expect(screen.getByRole("region", { name: "Po kolei", exact: true })).toBeVisible();
  await field(page).fill("Czego brakuje w Kwarcowej Piekarni w zeszłym miesiącu?");
  await page.getByRole("button", { name: "Wyślij" }).click();
  const card = page.getByRole("region", { name: /^Kwarcowa Piekarnia/ });
  await expect(card).toBeVisible();
  await expect(page.locator("iframe")).toBeHidden();
  await card.getByRole("button", { name: "Opakowania Szary Zając" }).click();
  await expect(screen.getByRole("heading", { name: /OZ\// })).toBeVisible();
  await expect(card).toBeHidden();
  await page.goBack();
  await expect(card).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test.describe("the start", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the desk, the column and the start say one number, and each part of the start leads where it says and back", async ({ page }) => {
    await page.goto("/apps/invoices");
    const start = screenOf(page).getByRole("region", { name: "Start", exact: true });
    const title = start.getByRole("heading", { level: 2 });
    await expect(title).toHaveText(/^\d+ spraw(y czekają|a? czeka) na Twoją decyzję$/);
    const all = Number(/\d+/.exec((await title.textContent())!)![0]);
    await side(page).getByRole("link", { name: "Cały Agent Hub" }).click();
    const first = page.getByRole("list", { name: "Co na Ciebie czeka" }).getByRole("listitem");
    await expect(first).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(`${all} rzeczy`);
    const way = first.getByRole("link", { name: `Przejdź do Faktur (${all})` });
    const desk = await first.getByRole("heading").textContent();
    await way.click();
    await expect.poll(() => at(page)).toBe("/apps/invoices/start");

    const pile = start.getByRole("button", { name: /^Otwórz sprawę: / });
    expect(desk!.split(": ")[1]).toBeTruthy();
    await expect(pile).toContainText(desk!.split(": ")[1]!);
    await pile.click();
    await expect.poll(() => at(page)).toBe("/apps/invoices/queue");
    const queue = screenOf(page).getByRole("region", { name: "Po kolei", exact: true });
    await expect(queue).toContainText(`Sprawa 1 z ${all}`);
    await page.goBack();
    const third = start.getByRole("list", { name: "Następne sprawy" }).getByRole("button").nth(1);
    const name = await third.locator("b").textContent();
    await third.click();
    await expect.poll(() => at(page)).toBe("/apps/invoices/queue");
    await expect(queue).toContainText(`Sprawa 3 z ${all}`);
    await expect(queue.getByRole("heading", { level: 2 }).locator("xpath=ancestor::section[1]")).toContainText(name!);

    await page.goBack();
    await start.getByRole("list", { name: "Koszty bez odnotowanej zapłaty według terminu" }).getByRole("button").first().click();
    await expect.poll(() => at(page)).toBe("/apps/invoices/list invoice");
    await screenOf(page).getByRole("button", { name: "Wróć do startu" }).click();
    await expect.poll(() => at(page)).toBe("/apps/invoices/start");
    await expect(title).toBeFocused();
    const account = start.getByRole("list", { name: "Koszty według firm" }).getByRole("button").first();
    const sum = await account.locator(".num").first().textContent();
    await account.click();
    await expect.poll(() => at(page)).toBe("/apps/invoices/report company month");
    await expect(screenOf(page).getByRole("group", { name: "Koszty" }).locator("b")).toHaveText(sum!);
    await page.goBack();
    await expect.poll(() => at(page)).toBe("/apps/invoices/start");

    await companyOf(screenOf(page)).selectOption({ label: "Kwarcowa Piekarnia" });
    await expect.poll(() => at(page)).toBe("/apps/invoices/start company");
    await expect(start).toContainText(`w całym biurze: ${all}`);
    await expect(start.getByRole("list", { name: "Koszty według firm" }).getByRole("listitem")).toHaveCount(1);
    const own = Number(/\d+/.exec((await title.textContent())!)![0]);
    expect(own).toBeLessThan(all);
    await start.getByRole("combobox", { name: "Miesiąc kosztów" }).selectOption({ index: 2 });
    await expect.poll(() => at(page)).toBe("/apps/invoices/start company month");
    await expect(title).toContainText(String(own));
    await start.getByRole("button", { name: "Sprawdzaj po kolei" }).click();
    await expect(queue).toContainText(`z ${own} · w całym biurze: ${all}`);
  });
});
