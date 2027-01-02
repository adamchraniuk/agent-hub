import { expect, test } from "@playwright/test";
import { history, invoices, rows, shoot, tab, viewOf } from "./screen.ts";
import { DELETING } from "./setup.ts";

test.use({ storageState: DELETING });
test("a person deletes an uploaded Invoice with its file, after a warning, and a demo one has no such button", async ({ page }) => {
  await page.goto("/?tab=add");
  await page.getByTestId("files").setInputFiles("samples/cost-bakery.xml");
  await history(page).getByRole("button", { name: "OR/2026/12/308" }).click();
  const view = viewOf(page);
  const button = view.getByRole("button", { name: "Usuń fakturę i plik" });
  await button.click();
  const dialog = page.getByRole("dialog", { name: "Usunąć fakturę i plik?" });
  await expect(dialog).toContainText("Nie da się tego cofnąć.");
  await expect(dialog).toContainText("kopie zapasowe");
  await shoot(page, "delete-invoice");
  await dialog.getByRole("button", { name: "Anuluj" }).click();
  await expect(view.getByRole("heading", { level: 2 })).toBeVisible();
  await button.click();
  await dialog.getByRole("button", { name: "Usuń", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Faktura i plik są usunięte." })).toBeVisible();
  await expect(page).not.toHaveURL(/invoice=/);
  await expect(rows(page).filter({ hasText: "OR/2026/12/308" })).toHaveCount(0);
  await invoices(page).first().getByRole("button").click();
  await expect(view.getByRole("heading", { level: 2 })).toBeVisible();
  await expect(button).toHaveCount(0);
  await tab(page, "Dodaj faktury").click();
  await expect(page.getByText("OR/2026/12/308")).toHaveCount(0);
});
