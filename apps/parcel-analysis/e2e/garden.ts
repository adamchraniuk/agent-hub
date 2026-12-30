import { expect, type Page } from "@playwright/test";

/** Tests that share a plot share its project, so an earlier one may have left variants there, which the app asks about. */
export async function designGarden(page: Page) {
  const ask = page.getByRole("dialog", { name: "Zastąpić obecne warianty?" });
  await page.addLocatorHandler(ask, () => ask.getByRole("button", { name: "Zastąp" }).click());
  const kind = page.getByRole("radio", { name: /Ogród/ });
  await kind.click();
  await expect(kind).toBeChecked();
  await page.getByRole("button", { name: "Zaprojektuj dwa warianty ogrodu" }).click();
}
