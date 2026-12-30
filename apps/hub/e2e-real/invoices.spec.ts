import { expect, type Page, test } from "@playwright/test";

const send = async (page: Page, text: string) => {
  await page.getByLabel("Wiadomość").fill(text);
  await page.getByLabel("Wiadomość").press("Enter");
};

test("the real screen of invoices stands beside the chat, shows what the answer is about, and only a person approves there", async ({ page }) => {
  await page.goto("/");
  await send(page, "Czego brakuje w fakturach Kwarcowej Piekarni w zeszłym miesiącu?");
  const card = page.getByRole("region", { name: /^Kwarcowa Piekarnia/ });
  await expect(card.getByText("Do wyjaśnienia: 2")).toBeVisible();
  const screen = page.frameLocator("iframe");
  await expect(screen.getByLabel("Firma").locator("option:checked")).toHaveText("Kwarcowa Piekarnia");
  await expect(screen.getByRole("list", { name: "Faktury" }).getByRole("button").first()).toBeVisible();
  const month = await screen.getByLabel("Miesiąc").locator("option:checked").textContent();
  await expect(card).toHaveAccessibleName(`Kwarcowa Piekarnia · ${month}`);
  await expect(screen.getByRole("region", { name: "Zapytaj agenta" })).toHaveCount(0);
  await page.screenshot({ path: "test-results/real-invoices.png" });

  await card.getByRole("button", { name: "Opakowania Szary Zając" }).click();
  await expect(screen.getByRole("heading", { name: /^OZ\// })).toBeVisible();
  await page.screenshot({ path: "test-results/real-invoices-one.png" });

  await page.getByRole("button", { name: "Cały ekran" }).click();
  await page.getByLabel("Zapytaj o faktury").fill("a jakie koszty według kategorii?");
  await page.getByRole("dialog").getByRole("button", { name: "Wyślij" }).click();
  await expect(page.getByRole("dialog").getByRole("status").filter({ hasText: "8357,97" })).toBeVisible();
  await expect(screen.getByRole("heading", { name: /^OZ\// })).toHaveCount(0);
  await expect(screen.getByLabel("Firma").locator("option:checked")).toHaveText("Kwarcowa Piekarnia");
  await page.screenshot({ path: "test-results/real-invoices-whole.png" });
  await page.keyboard.press("Escape");
  await page.screenshot({ path: "test-results/real-invoices-sums.png" });

  const waiting = screen.getByRole("list", { name: "Faktury" }).getByRole("button", { name: /Do sprawdzenia/ });
  const before = await waiting.count();
  await send(page, "Zatwierdź wszystkie faktury");
  await expect(page.getByText(/^Tego nie robię/)).toBeVisible();
  await expect(screen.getByLabel("Stan").locator("option:checked")).toHaveText("Do sprawdzenia");
  expect(before).toBeGreaterThan(0);
  await expect(waiting).toHaveCount(before);
});

test("on a phone the panel of invoices opens over the chat", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await send(page, "Jakie koszty miała Kwarcowa Piekarnia w zeszłym miesiącu według kategorii?");
  await expect(page.getByRole("region", { name: /^Kwarcowa Piekarnia/ })).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  await page.screenshot({ path: "test-results/real-invoices-phone-chat.png" });
  await page.getByRole("button", { name: "Otwórz panel" }).click();
  await expect(page.frameLocator("iframe").getByLabel("Firma").locator("option:checked")).toHaveText("Kwarcowa Piekarnia");
  await page.screenshot({ path: "test-results/real-invoices-phone.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
