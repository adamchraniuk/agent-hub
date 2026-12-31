import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { designGarden, download, panel } from "./garden";
import { ownState } from "./setup";

const PLOT = "326201_1.2010.9/36";

async function garden(page: Page) {
  await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
  await page.getByRole("tab", { name: "Zamierzenie" }).click();
  await designGarden(page);
}
/** Clicks on the drawing until the thing in hand stands there. */
async function putDown(page: Page, name: string) {
  const box = (await page.getByTestId("drawing").boundingBox())!;
  for (const [u, v] of [[0.5, 0.5], [0.45, 0.6], [0.55, 0.4], [0.5, 0.7], [0.4, 0.4]] as const) {
    await page.mouse.click(box.x + box.width * u, box.y + box.height * v);
    if ((await page.locator(".notice").textContent({ timeout: 1000 }).catch(() => ""))!.includes(name)) return;
  }
  throw new Error(`${name} could not be put down`);
}

test.describe(() => {
  test.use({ storageState: ownState(21) });
  test("a person finds a piece in the gallery, puts it on the plan, sees it in 3D and changes it for another", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await garden(page);
    await page.locator(".tools").getByRole("button", { name: "Wyposażenie" }).click();
    const palette = page.getByTestId("piece-palette");
    await palette.getByLabel("Rodzaj").selectOption({ label: "Huśtawki" });
    await expect(palette.locator("canvas[data-painted]").first()).toBeAttached();
    await page.screenshot({ path: "test-results/30-gallery.png" });
    await palette.getByLabel("Szukaj po nazwie").fill("bocianie");
    await expect(palette.locator("[data-piece]")).toHaveCount(1);
    await palette.locator("[data-piece=swing-nest]").click();
    await expect(page.locator(".arming")).toContainText("bocianie gniazdo");
    await putDown(page, "Dodano: Huśtawka bocianie gniazdo");

    const inspector = page.getByTestId("inspector");
    await expect(inspector.getByLabel("Szerokość")).toHaveValue("2.6");
    await expect(inspector.getByLabel("Wysokość")).toHaveValue("2.1");
    await expect(page.getByTestId("element-swing-1")).toBeVisible();

    await page.getByRole("button", { name: "Spacer 3D" }).click();
    const walk = page.getByTestId("walk");
    await expect(walk).toHaveAttribute("data-pieces", /swing-nest/);
    await page.getByRole("button", { name: "Z góry" }).click();
    await page.waitForTimeout(400);
    await walk.screenshot({ path: "test-results/31-pieces-above.png" });
    await page.keyboard.press("Escape");
    await expect(walk).toHaveCount(0);

    await inspector.getByRole("button", { name: "Zmień model" }).click();
    await inspector.getByLabel("Materiał").selectOption({ label: "Drewno" });
    await inspector.locator("[data-piece=swing-log-two-seats]").click();
    await expect(inspector.getByLabel("Szerokość")).toHaveValue("3.2");
    await page.screenshot({ path: "test-results/32-change-model.png" });
    await panel(page, "Elementy");
    await expect(page.getByTestId("garden-list")).toContainText("Huśtawka z bali na dwa siedziska");
    await page.locator(".tools").getByRole("button", { name: "Cofnij" }).click();
    await expect(page.getByTestId("garden-list")).toContainText("Huśtawka bocianie gniazdo");
    expect(errors).toEqual([]);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(22) });
  test("a piece can be placed with the keyboard, stays after a reload, and its name is in the files", async ({ page }) => {
    await garden(page);
    await page.locator(".tools").getByRole("button", { name: "Wyposażenie" }).click();
    await page.getByTestId("piece-palette").locator("[data-piece=compost-tumbler]").press("Enter");
    await expect(page.locator(".arming")).toBeVisible();
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/project") && r.request().method() === "PUT" && r.ok());
    await expect(async () => {
      for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await expect(page.locator(".notice")).toContainText("Dodano: ", { timeout: 300 });
    }).toPass();
    await saved;
    await page.reload();
    await page.getByRole("tab", { name: "Projekt" }).click();
    await panel(page, "Elementy");
    await expect(page.getByTestId("garden-list")).toContainText("Kompostownik obrotowy");
    const file = await download(page, "DXF");
    expect(readFileSync(await file.path(), "utf8")).toContain("Kompostownik obrotowy");
  });
});
