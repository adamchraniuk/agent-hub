import { expect, type FrameLocator, type Page } from "@playwright/test";

/** Tests that share a plot share its project, so an earlier one may have left variants there, which the app asks about. */
export async function designGarden(page: Page) {
  const ask = page.getByRole("dialog", { name: "Zastąpić obecne warianty?" });
  await page.addLocatorHandler(ask, () => ask.getByRole("button", { name: "Zastąp" }).click());
  const kind = page.getByRole("radio", { name: /Ogród/ });
  await kind.click();
  await expect(kind).toBeChecked();
  await page.getByRole("button", { name: "Zaprojektuj dwa warianty ogrodu" }).click();
  await workOn(page);
  await page.removeLocatorHandler(ask);
}

/** New variants are shown side by side. This goes on with one of them. */
export async function workOn(page: Page | FrameLocator, variant = 0) {
  await page.getByTestId("compare").getByRole("button", { name: /Pracuj na tym wariancie|Work on this variant/ }).nth(variant).click();
  await expect(page.getByTestId("compare")).toHaveCount(0);
}

type PanelName = "Reguły" | "Elementy" | "Zmiany" | "Rules" | "Elements" | "Changes";
/** Opens what is known about the design, unless it is open. */
export async function panel(page: Page | FrameLocator, name: PanelName) {
  const button = name === "Reguły" || name === "Rules" ? page.getByTestId("rules-state") : page.locator(".design-bar").getByRole("button", { name });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
}

export async function showAsPhoto(page: Page | FrameLocator, words: [string, string] = ["Więcej", "Pokaż jak na zdjęciu"]) {
  await page.locator(".design-bar summary", { hasText: words[0] }).click();
  await page.locator(".design-bar").getByRole("button", { name: words[1] }).click();
}

export async function download(page: Page, kind: "DXF" | "PDF", words: [string, string] = ["Więcej", "Pobierz"]) {
  await page.locator(".design-bar summary", { hasText: words[0] }).click();
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 30_000 }), page.getByRole("button", { name: `${words[1]} ${kind}` }).click()]);
  return file;
}
