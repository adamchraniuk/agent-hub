import { expect, test } from "@playwright/test";
import { panel, workOn } from "./garden";
import { ownState } from "./setup";

const NARROW = "326201_1.4119.16/9";
test.use({ storageState: ownState(26) });

test("a neighbour joins the plot, a house stands on both, and taking the neighbour out keeps the house", async ({ page }) => {
  await page.goto(`/?parcel=${encodeURIComponent(NARROW)}`);
  await expect(page.getByTestId("area")).toHaveText("1039,0 m²");
  const site = page.getByTestId("site-plots");
  await site.getByText("Dodaj sąsiednią działkę").click();
  await expect(site).toContainText("15 droga");
  await site.getByRole("button", { name: "Dodaj 16/10" }).click();
  const first = page.getByRole("dialog", { name: "Połączyć działki w jeden teren?" });
  await expect(first).toContainText("Nie sprawdzam, czyje są");
  await first.getByRole("button", { name: "Połącz" }).click();

  await expect(page.getByTestId("area")).toHaveText("2077,0 m²");
  await expect(page.getByRole("heading", { name: "Teren: działki 16/9, 16/10" })).toBeVisible();
  await expect(page.getByTestId("inner-line")).toHaveCount(1);
  await page.screenshot({ path: "test-results/20-site.png" });

  await page.getByRole("tab", { name: "Plan" }).click();
  await page.getByRole("button", { name: /Odczytaj uchwałę/ }).click();
  await page.getByRole("button", { name: "Zatwierdź parametry" }).click();
  await page.getByRole("button", { name: "Ułóż dwa warianty" }).click();
  await workOn(page);
  await panel(page, "Reguły");
  await expect(page.getByRole("heading", { name: "Spełnia sprawdzone reguły" })).toBeVisible();
  await expect(page.getByText("Granica wewnątrz terenu").first()).toBeVisible();
  await page.screenshot({ path: "test-results/21-site-layout.png" });

  await page.getByRole("tab", { name: "Działka" }).click();
  await site.getByRole("button", { name: "Odłącz 16/10" }).click();
  const second = page.getByRole("dialog", { name: "Zmienić działki terenu?" });
  await expect(second).toContainText("Dom");
  await second.getByRole("button", { name: "Zmień" }).click();
  await expect(page.getByTestId("area")).toHaveText("1039,0 m²");
  await page.getByRole("tab", { name: "Projekt" }).click();
  await expect(page.getByTestId("element-house")).toBeVisible();
  await panel(page, "Reguły");
  await expect(page.getByRole("heading", { name: /Naruszone reguły: \d/ })).toBeVisible();
});
