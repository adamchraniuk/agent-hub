import { expect, test } from "@playwright/test";
import { ASKING, framing, GUEST, SEARCHING } from "./setup.ts";

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => expect(errors).toEqual([]));

test.describe("the agent alone", () => {
  test.use({ storageState: ASKING });

  test("a person asks on the screen, which shows what the answer is about, and asks on", async ({ page }) => {
    await page.goto("/");
    const agent = page.getByRole("region", { name: "Zapytaj agenta" });
    const field = agent.getByLabel("Pytanie");
    await field.fill("Czego brakuje w Kwarcowej Piekarni w zeszłym miesiącu?");
    await field.press("Enter");
    await expect(agent.getByText("Brakujące faktury: 1.")).toBeVisible();
    await expect(page.getByLabel("Firma").locator("option:checked")).toHaveText("Kwarcowa Piekarnia");
    const month = await page.getByLabel("Miesiąc").inputValue();
    expect(month).toMatch(/^\d{4}-\d{2}$/);
    await page.screenshot({ path: "test-results/alone.png" });
    await agent.getByRole("button", { name: /Brak faktury/ }).click();
    await expect(page.getByRole("region", { name: "Faktura", exact: true }).getByRole("heading", { name: /^TS\// })).toBeVisible();
    await page.screenshot({ path: "test-results/alone-invoice.png" });

    await field.fill("a jakie koszty według kategorii?");
    await field.press("Enter");
    await expect(agent.getByText("Towary i materiały")).toBeVisible();
    await expect(field).toBeFocused();
    await expect(page.getByRole("region", { name: "Faktura", exact: true })).toHaveCount(0);
    expect(await page.getByLabel("Miesiąc").inputValue()).toBe(month);
    await expect(agent.getByText("8357,97 zł")).toBeVisible();
    await expect(page.getByTestId("sum-cost")).toContainText("8357,97 zł");
    await page.screenshot({ path: "test-results/alone-sums.png" });

    await field.fill("Zatwierdź wszystkie faktury");
    await field.press("Enter");
    await expect(agent.getByText(/^Tego nie robię/)).toBeVisible();
    await agent.getByRole("button", { name: "Zwiń" }).click();
    await expect(agent.getByText(/^Tego nie robię/)).toHaveCount(0);
  });

  test("on a phone the answer and the field fit on the screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/");
    await page.getByLabel("Pytanie").fill("Czego brakuje w Northdesk w zeszłym miesiącu?");
    await page.getByRole("button", { name: "Zapytaj" }).click();
    await expect(page.getByText("Do wyjaśnienia: 2.")).toBeVisible();
    await page.screenshot({ path: "test-results/alone-phone.png" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole("list", { name: "Faktury" })).toBeVisible();
  });
});

test.describe("the contents of the documents", () => {
  test.use({ storageState: SEARCHING });

  test("a question about the contents names the Invoice, which opens with the words of its document", async ({ page }) => {
    await page.goto("/");
    const agent = page.getByRole("region", { name: "Zapytaj agenta" });
    const field = agent.getByLabel("Pytanie");
    await field.fill("Co jest napisane o reklamacji pudełek?");
    await field.press("Enter");
    await expect(agent.getByText(/Reklamacje uszkodzonych pudełek przyjmujemy w ciągu 7 dni/)).toBeVisible();
    await page.screenshot({ path: "test-results/contents.png" });
    await agent.getByRole("button", { name: /^OZ\// }).click();
    const invoice = page.getByRole("region", { name: "Faktura", exact: true });
    await expect(invoice.getByRole("region", { name: "Treść dokumentu" })).toContainText("Reklamacje uszkodzonych pudełek");
    await invoice.getByRole("region", { name: "Treść dokumentu" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: "test-results/contents-invoice.png" });

    await field.fill("Na której fakturze był helikopter?");
    await field.press("Enter");
    await expect(agent.getByText(/Nie znalazłem tego w treści faktur/)).toBeVisible();
    await page.screenshot({ path: "test-results/contents-nothing.png" });
  });
});

test.describe("a guest", () => {
  test.use({ storageState: GUEST });

  test("has no field of its own in the hub's frame, because the chat is there", async ({ page, baseURL }) => {
    await page.goto(framing(`${baseURL}/?embed=1`));
    const screen = page.frameLocator("iframe");
    await expect(screen.getByRole("list", { name: "Faktury" })).toBeVisible();
    await expect(screen.getByRole("region", { name: "Zapytaj agenta" })).toHaveCount(0);
  });
});
