import { expect, test } from "@playwright/test";
import { ADMIN, AUTH, PASSWORD, USER } from "./login";

test.use({ storageState: { cookies: [], origins: [] } });

test("the log shows a sign-in and a failed one, and narrows to an event and a person", async ({ page, request }) => {
  await request.post(`${AUTH}/api/auth/sign-in/email`, { data: { email: USER, password: "zle haslo, zle" }, headers: { origin: AUTH } });
  await page.goto("/log");
  await page.getByLabel("E-mail").fill(ADMIN);
  await page.getByLabel("Hasło").fill(PASSWORD);
  await page.getByRole("button", { name: "Zaloguj" }).click();
  await expect(page.getByRole("heading", { name: "Dziennik" })).toBeVisible();
  const table = page.getByRole("table", { name: "Dziennik" });
  await expect(table.getByRole("row", { name: /Logowanie nieudane.*nieznana osoba/ }).first()).toBeVisible();
  await page.screenshot({ path: "test-results/log.png", fullPage: true });
  await page.getByLabel("Zdarzenie").selectOption({ label: "Logowanie" });
  await expect(page).toHaveURL(/event=signed-in/);
  await page.getByLabel("Osoba").selectOption({ label: "szef" });
  await expect(page).toHaveURL(/person=/);
  await expect(table.getByText("nieznana osoba")).toHaveCount(0);
  await page.getByLabel("Osoba").selectOption({ label: "Ola" });
  await expect(table.getByRole("row", { name: /nieudane.*nieznana osoba.*Ola/ }).first()).toBeVisible();
  await page.getByLabel("Dzień").fill("2020-01-01");
  await expect(page.getByText("Nie ma takich wpisów.")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/log");
  await expect(table).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/log-phone.png" });
});
