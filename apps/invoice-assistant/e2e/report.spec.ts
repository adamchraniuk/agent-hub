import { expect, type Page, test } from "@playwright/test";
import { framing, REPORTING, REPORTING_GUEST } from "./setup.ts";

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => expect(errors).toEqual([]));

type Where = Pick<Page, "getByRole" | "getByLabel">;
const report = (where: Where) => where.getByRole("region", { name: "Raport miesiąca" });
const total = (where: Where, side: string) => report(where).getByRole("group", { name: side, exact: true });
async function choose(where: Where) {
  await expect(where.getByRole("button", { name: "Raport miesiąca" })).toBeDisabled();
  await where.getByLabel("Firma").selectOption({ label: "Kwarcowa Piekarnia" });
  await where.getByLabel("Miesiąc").selectOption({ index: 2 });
  await where.getByRole("button", { name: "Raport miesiąca" }).click();
}

test.describe("alone", () => {
  test.use({ storageState: REPORTING });

  test("a button makes the report of a Company and a month, which follows the decisions of the person and has nothing about artifacts", async ({ page }) => {
    await page.goto("/");
    await choose(page);
    await expect(report(page).getByRole("heading", { level: 2 })).toHaveText(/^Kwarcowa Piekarnia · /);
    await expect(total(page, "Koszty")).toContainText("8357,97 zł");
    await expect(report(page).getByRole("table", { name: "Koszty według kategorii" })).toContainText("Energia i media");
    await expect(report(page).getByRole("table", { name: "Sumy według stawki VAT" })).toContainText("Różnica");
    await expect(report(page).getByRole("table", { name: "Faktury" }).getByRole("row")).toHaveCount(9);
    await expect(report(page).getByRole("button", { name: "Zapisz w Artefaktach" })).toHaveCount(0);
    await page.screenshot({ path: "test-results/report.png", fullPage: true });

    await report(page).getByRole("button", { name: /^RL-/ }).click();
    const invoice = page.getByRole("region", { name: "Faktura", exact: true });
    await expect(invoice.getByRole("heading", { name: /^RL-/ })).toBeVisible();
    await page.screenshot({ path: "test-results/report-invoice.png" });
    await invoice.getByRole("button", { name: "Odrzuć" }).click();
    await page.getByRole("dialog", { name: "Odrzucić faktury?" }).getByRole("button", { name: "Odrzuć: 1" }).click();
    await expect(total(page, "Koszty")).toContainText("7719,70 zł");
    await invoice.getByRole("button", { name: "Wróć do raportu" }).click();
    await report(page).getByRole("button", { name: "Wróć do listy" }).click();
    await expect(page.getByRole("list", { name: "Faktury", exact: true })).toBeVisible();
    await expect(page.getByLabel("Firma").locator("option:checked")).toHaveText("Kwarcowa Piekarnia");
  });

  test("a Company that is not in the Office does not stay in the filter", async ({ page }) => {
    await page.goto("/?company=00000000-0000-4000-8000-000000000000&month=2026-11&report=1");
    await expect(page.getByRole("list", { name: "Faktury", exact: true }).getByRole("listitem").first()).toBeVisible();
    await expect(page).toHaveURL(/\?month=2026-11$/);
  });

  test("the agent asked for a report opens it, also on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/");
    await page.getByLabel("Pytanie").fill("Przygotuj raport Northdesk za zeszły miesiąc");
    await page.getByRole("button", { name: "Zapytaj" }).click();
    await expect(page.getByText("Raport jest na karcie.")).toBeVisible();
    await expect(report(page).getByRole("heading", { level: 2 })).toHaveText(/^Northdesk · /);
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
    await page.evaluate(() => {
      const said: unknown[] = Object.assign(window, { said: [] }).said;
      addEventListener("message", ({ data }) => said.push(data));
    });
    const screen = page.frameLocator("iframe");
    await choose(screen);
    await report(screen).getByRole("button", { name: "Zapisz w Artefaktach" }).click();
    const said = () => page.evaluate(() => (window as unknown as { said: { type: string }[] }).said.filter(({ type }) => type === "artifact"));
    await expect.poll(said).toEqual([{ type: "artifact", kind: "monthReport", key: expect.stringMatching(/^[0-9a-f-]{36}\/\d{4}-\d{2}$/) }]);
    await page.screenshot({ path: "test-results/report-framed.png" });
  });
});
