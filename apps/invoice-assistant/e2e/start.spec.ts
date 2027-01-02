import { expect, type Page, test } from "@playwright/test";
import type { StartSums } from "../shared/types.ts";
import { companyOf, host, overflows, rows, shoot, watch } from "./screen.ts";
import { framing, GUEST } from "./setup.ts";

test.use({ storageState: GUEST });
const openStart = async (page: Page, baseURL: string, width = 1200) => {
  await page.goto(framing(`${baseURL}/?embed=app`, width));
  const screen = page.frameLocator("iframe");
  return { screen, start: screen.getByRole("region", { name: "Start", exact: true }) };
};
const slip = (n: number, gross = 1000) => ({ id: `i${n}`, companyId: "k", partner: `Dostawca ${n}`, number: `F/${n}`, gross });
/** The real Office with other sums: the counting itself has its tests in the API. */
const withSums = (page: Page, change: (sums: StartSums) => StartSums) => page.route(/\/api\/start\?/, async (route) => route.fulfill({ json: change(await (await route.fetch()).json()) }));

test("the screen begins with the start only as an app, and with the list everywhere else", async ({ page, baseURL }) => {
  const errors = watch(page);
  const { start } = await openStart(page, baseURL!);
  await expect(start.getByRole("heading", { level: 2 })).toContainText("na Twoją decyzję");
  await expect(start.getByRole("heading", { level: 3 })).toHaveText(["Koszty bez odnotowanej zapłaty", /^Koszty brutto: /, "Ostatnio dodane"]);
  await expect(start.getByText("Nic jeszcze nie dodano.")).toBeVisible();
  const twice = start.locator(".book .twice");
  await expect(twice).toContainText("ta suma może liczyć dwa razy: Regały Łasica Sp. z o.o.");
  await shoot(page, "start");
  await page.goto(framing(`${baseURL}/?embed=1`));
  await expect(rows(page.frameLocator("iframe")).first()).toBeVisible();
  await expect(start).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("more than thirty payments stay one short line: a full day is folded, and the later days open with their sum", async ({ page, baseURL }) => {
  await withSums(page, (sums) => ({ ...sums, today: "2027-01-02", payments: { late: 5000, undated: 2, waiting: 1, outside: [{ currency: "EUR", gross: 120_000, invoices: 2 }, { currency: null, gross: 0, invoices: 1 }], twice: [{ id: "i1", partner: "Dostawca 1", number: "F/1" }], days: Array.from({ length: 35 }, (_, n) => ({ dueOn: new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10), gross: n ? 1000 : 5000, invoices: n ? [slip(n + 10)] : [1, 2, 3, 4, 5].map((one) => slip(one)) })) } }));
  for (const width of [1200, 380]) {
    const { screen, start } = await openStart(page, baseURL!, width);
    const line = start.getByRole("list", { name: "Koszty bez odnotowanej zapłaty według terminu" });
    await expect(line.getByRole("listitem")).toHaveCount(11);
    await expect(start.getByText(/^Termin minął: 50,00/)).toBeVisible();
    await expect(start.getByText(/nie ma ich w tych kwotach: 1200,00\s€ \(2 faktury\), kwota nieodczytana \(1 faktura\)\./)).toBeVisible();
    const day = line.getByRole("listitem").first();
    await expect(day).toContainText("wczoraj");
    await expect(line.getByRole("listitem").nth(1)).toContainText("dzisiaj");
    await expect(day.getByRole("button")).toHaveCount(2);
    await day.locator("summary", { hasText: /^i jeszcze 3, 30,00/ }).click();
    await expect(day.getByRole("button")).toHaveCount(5);
    await expect(start).toContainText("Bez terminu na dokumencie, więc nie ma ich wyżej: 2 faktury.");
    await expect(start).toContainText("nie ma ich w tych kwotach: 1 faktura.");
    await expect(start.locator("section > .twice").first()).toContainText("Dostawca 1 F/1");
    await line.getByRole("button", { name: /i jeszcze 25 terminów/ }).click();
    await expect(line.getByRole("listitem")).toHaveCount(35);
    expect(await overflows(screen.locator("body"))).toBe(false);
  }
});

test("many companies are folded after the eighth, and the sum stays whole", async ({ page, baseURL }) => {
  await withSums(page, (sums) => ({ ...sums, costs: { ...sums.costs, gross: 120_000, companies: Array.from({ length: 12 }, (_, n) => ({ id: sums.costs.companies[0]!.id, gross: 10_000, categories: [{ category: "rent" as const, gross: 10_000 - n }] })) } }));
  const { start } = await openStart(page, baseURL!);
  await expect(start.getByRole("list", { name: "Koszty według firm" }).getByRole("listitem")).toHaveCount(8);
  await expect(start.locator("summary", { hasText: /^i jeszcze 4 firmy, 400,00/ })).toBeVisible();
  await expect(start.locator(".sum")).toContainText("1200,00");
});

test("an Office without an invoice says how to begin, and what could not be counted can be asked for again", async ({ page, baseURL }) => {
  await page.route(/\/api\/(invoices|findings)\?/, async (route) => route.fulfill({ json: { ...(await (await route.fetch()).json()), ...(route.request().url().includes("/findings") ? { findings: [], matters: 0 } : { invoices: [] }) } }));
  const { screen, start } = await openStart(page, baseURL!);
  await expect(start.getByRole("heading", { level: 2 })).toHaveText("Nie ma jeszcze żadnej faktury");
  await companyOf(screen).selectOption({ index: 1 });
  await expect(start.getByRole("heading", { level: 2 })).toHaveText("Ta firma nie ma jeszcze żadnej faktury");
  await start.getByRole("button", { name: "Dodaj faktury" }).click();
  await expect(screen.getByTestId("files")).toBeAttached();
  await page.unrouteAll();

  await page.route(/\/api\/start\?/, (route) => route.fulfill({ status: 500, json: { error: "Nie udało się policzyć." } }));
  await openStart(page, baseURL!);
  await expect(start.getByRole("alert")).toContainText("Nie udało się policzyć.");
  await expect(start.getByRole("button", { name: /^Otwórz sprawę: / })).toBeVisible();
  await page.unrouteAll();
  await start.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(start.getByRole("heading", { name: "Koszty bez odnotowanej zapłaty" })).toBeVisible();
});

test("the keyboard goes through the start in its order, an old link still opens its invoice, and English has its own words", async ({ page, baseURL, browser }) => {
  const { screen, start } = await openStart(page, baseURL!);
  const number = await start.getByRole("heading", { level: 2 }).textContent();
  await companyOf(screen).focus();
  await companyOf(screen).selectOption({ label: "Kwarcowa Piekarnia" });
  await expect(start.getByRole("heading", { level: 2 })).not.toHaveText(number!);
  await expect(companyOf(screen)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(start.getByRole("button", { name: /^Otwórz sprawę: / })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(start.getByRole("button", { name: "Sprawdzaj po kolei" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(screen.getByRole("region", { name: "Po kolei", exact: true })).toBeVisible();
  const { invoices } = await (await page.request.get("/api/invoices")).json();
  await host(page, { version: "1", showing: { key: "old", view: { invoice: invoices[0].id } } });
  await expect(screen.getByRole("region", { name: "Faktura", exact: true })).toBeVisible();

  const context = await browser.newContext({ storageState: GUEST, locale: "en-GB" });
  const english = await openStart(await context.newPage(), baseURL!);
  await expect(english.start.getByRole("heading", { level: 2 })).toContainText(/matters wait for your decision$/);
  await expect(english.start.getByRole("heading", { name: "Costs with no payment noted" })).toBeVisible();
  await context.close();
});
