import { expect, test } from "@playwright/test";
import { companyOf, host, listen, monthOf, overflows, rows, tab, viewOf, type Where } from "./screen.ts";
import { framing, REPORTING, REPORTING_GUEST } from "./setup.ts";

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => expect(errors).toEqual([]));

const report = (where: Where) => where.getByRole("region", { name: "Raport miesiąca" });
const total = (where: Where, side: string) => report(where).getByRole("group", { name: side, exact: true });
async function choose(where: Where) {
  await tab(where, "Raport").click();
  await expect(report(where)).toContainText("Raport jest dla jednej firmy i jednego miesiąca.");
  await companyOf(where).selectOption({ label: "Kwarcowa Piekarnia" });
  await monthOf(where).selectOption({ index: 2 });
}

test.describe("alone", () => {
  test.use({ storageState: REPORTING });

  test("a button makes the report of a Company and a month, which follows the decisions of the person and has nothing about artifacts", async ({ page }) => {
    await page.goto("/");
    await choose(page);
    await expect(report(page).getByRole("heading", { level: 2 })).toHaveText(/^Raport miesiąca: /);
    await expect(total(page, "Koszty")).toContainText("8357,97 zł");
    await expect(report(page)).toContainText("Koszty brutto według kategorii");
    await expect(report(page).getByText("Energia i media")).toBeVisible();
    await expect(report(page).getByRole("table").first()).toContainText("Różnica");
    await expect(report(page).getByRole("table").last().getByRole("row")).toHaveCount(9);
    await expect(report(page).getByRole("button", { name: "Zapisz w Artefaktach" })).toHaveCount(0);
    await page.screenshot({ path: "test-results/report.png", fullPage: true });

    await report(page).getByRole("button", { name: /^RL-/ }).click();
    const invoice = viewOf(page);
    await expect(invoice.getByRole("heading", { name: /RL-/ })).toBeVisible();
    await page.screenshot({ path: "test-results/report-invoice.png" });
    await invoice.getByRole("button", { name: "Odrzuć" }).click();
    await expect(invoice.getByText("Odrzucona, nie wchodzi do sum.")).toBeVisible();
    await invoice.getByRole("button", { name: "Wróć do raportu" }).click();
    await expect(total(page, "Koszty")).toContainText("7719,70 zł");
    await tab(page, "Miesiąc").click();
    await expect(rows(page).first()).toBeVisible();
    await expect(companyOf(page).locator("option:checked")).toHaveText("Kwarcowa Piekarnia");
  });

  test("a Company that is not in the Office does not stay in the filter", async ({ page }) => {
    await page.goto("/?company=00000000-0000-4000-8000-000000000000&month=2026-11&report=1");
    await expect(rows(page).first()).toBeVisible();
    await expect(page).toHaveURL(/\?month=2026-11$/);
  });

  test("the agent asked for a report opens it, also on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/");
    await page.getByLabel("Pytanie").fill("Przygotuj raport Northdesk za zeszły miesiąc");
    await page.getByRole("button", { name: "Zapytaj" }).click();
    await expect(page.getByText("Raport jest na karcie.")).toBeVisible();
    await expect(report(page).getByRole("heading", { level: 2 })).toHaveText(/^Raport miesiąca: /);
    await expect(companyOf(page).locator("option:checked")).toHaveText("Northdesk");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: "test-results/report-phone-answer.png" });
    await page.getByRole("button", { name: "Zwiń" }).click();
    await page.screenshot({ path: "test-results/report-phone.png" });
  });
});

test.describe("in the hub's frame", () => {
  test.use({ storageState: REPORTING_GUEST });

  test("saving tells the hub only the kind and the key of the report", async ({ page, baseURL }) => {
    await page.goto(framing(`${baseURL}/?embed=1`, 760));
    const said = await listen(page);
    const screen = page.frameLocator("iframe");
    await choose(screen);
    await report(screen).getByRole("button", { name: "Zapisz w Artefaktach" }).click();
    const result = { kind: "monthReport", key: expect.stringMatching(/^[0-9a-f-]{36}\/\d{4}-\d{2}$/) };
    await expect.poll(() => said("artifact")).toEqual([{ type: "artifact", ...result }]);
    expect(await said("compare")).toEqual([{ type: "compare", ...result }]);
    const { kind, key } = (await said("artifact"))[0] as unknown as { kind: string; key: string };

    await host(page, { version: "1", kept: { kind, key, version: 1, same: true } });
    await expect(report(screen).getByText("Zapisany w Artefaktach, wersja 1. Dane się od tego czasu nie zmieniły.")).toBeVisible();
    await expect(report(screen).getByRole("button", { name: /Zapisz/ })).toHaveCount(0);
    await host(page, { version: "1", kept: { kind, key, version: 1, same: false } });
    await expect(report(screen).getByText(/^Dane są już inne niż w zapisanym raporcie \(wersja 1\)\./)).toBeVisible();
    await report(screen).getByRole("button", { name: "Zapisz nową wersję" }).click();
    await expect.poll(async () => (await said("artifact")).length).toBe(2);
    expect(await overflows(screen.locator("body"))).toBe(false);
    await companyOf(screen).selectOption({ label: "Studio Trzmiel" });
    await expect(report(screen).getByRole("button", { name: "Zapisz w Artefaktach" })).toBeVisible();
    await page.screenshot({ path: "test-results/report-framed.png" });
  });
});
