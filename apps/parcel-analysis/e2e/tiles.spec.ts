import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { panel } from "./garden";
import { ownState } from "./setup";

/** No other test designs a garden here for this person. */
const PLOT = "206101_1.0002.506/19";
const PHOTO = { author: "Jan Testowy", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:X.jpg", ofVariety: true };

async function garden(page: Page, change: (elements: Record<string, unknown>[]) => void = () => {}) {
  await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
  await page.getByRole("tab", { name: "Zamierzenie" }).click();
  await page.getByRole("radio", { name: /Ogród/ }).check();
  const made = page.waitForResponse((r) => r.url().endsWith("/api/layouts"));
  await page.getByRole("button", { name: "Zaprojektuj dwa warianty ogrodu" }).click();
  const { variants, version } = await (await made).json() as { variants: { layout: { elements: Record<string, unknown>[] } }[]; version: string };
  await expect(page.getByTestId("compare")).toBeVisible();
  change(variants[0]!.layout.elements);
  expect((await page.request.put("/api/project", { data: { id: PLOT, patch: { variants }, version } })).status()).toBe(200);
  await page.reload();
  await page.getByRole("tab", { name: "Projekt" }).click();
}
const plants = (page: Page) => page.locator(".tools").getByRole("button", { name: "Rośliny" }).click();
const tile = (page: Page, name: RegExp) => page.getByTestId("palette").getByRole("button", { name });
/** How many different colours stand in the middle of the drawing: one for an empty or plain tile. */
const colours = (page: Page, name: RegExp) => tile(page, name).locator("canvas").evaluate((c) => {
  const { width, height } = c as HTMLCanvasElement;
  const { data } = (c as HTMLCanvasElement).getContext("2d")!.getImageData(width * 0.3, height * 0.3, width * 0.4, height * 0.4);
  const seen = new Set<number>();
  for (let i = 0; i < data.length; i += 4) seen.add((data[i]! >> 4) * 256 + (data[i + 1]! >> 4) * 16 + (data[i + 2]! >> 4));
  return seen.size;
});

test.describe(() => {
  test.use({ storageState: ownState(1) });
  test("a tile without a photo shows the drawn plant in bloom, and does not change to a photo found later", async ({ page }) => {
    let foundLater = false;
    let answersWithIt = 0;
    let answer = () => {};
    const held = new Promise<void>((go) => { answer = go; });
    await page.route("**/api/plant-pictures", async (route) => {
      const { names } = route.request().postDataJSON() as { names: string[] };
      const palette = names.length > 20;
      if (palette) await held;
      const found = Object.fromEntries(names.filter((n) => /Lawenda|Jeżówka/.test(n) || (/Funkia/.test(n) && foundLater)).map((n) => [n, PHOTO]));
      if (palette && foundLater) answersWithIt++;
      await route.fulfill({ json: { found, pending: names.filter((n) => /Funkia/.test(n) && !found[n]) } });
    });
    await page.route("**/api/plant-pictures?name=*", async (route) => (/Je%C5%BC%C3%B3wka/i.test(route.request().url()) ? route.fulfill({ status: 404 }) : route.fulfill({ contentType: "image/jpeg", body: await readFile("fixtures/parcels/206101_1.0002.506-19.jpg") })));
    await garden(page);
    await plants(page);
    await tile(page, /Funkia/).scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await expect(page.getByTestId("palette").locator("canvas")).toHaveCount(0);
    answer();

    for (const [name, state] of [[/Funkia/, "bloom 20"], [/Róża okrywowa/, "bloom 20"], [/Jeżówka/, "bloom 20"], [/Cis/, "leaves 20"]] as const) {
      await tile(page, name).first().scrollIntoViewIfNeeded();
      await expect(tile(page, name).first().locator("canvas")).toHaveAttribute("data-painted", state);
    }
    expect(await colours(page, /Róża okrywowa/)).toBeGreaterThan(20);
    await expect(tile(page, /Lawenda/).locator("img")).toHaveCount(1);
    await expect(tile(page, /Lawenda/).locator("canvas")).toHaveCount(0);

    foundLater = true;
    await expect.poll(() => answersWithIt, { timeout: 10_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(500);
    await expect(tile(page, /Funkia/).locator("canvas")).toHaveCount(1);
    await expect(tile(page, /Funkia/).locator("img")).toHaveCount(0);
    await page.getByRole("tab", { name: "Działka" }).click();
    await page.getByRole("tab", { name: "Projekt" }).click();
    await expect(tile(page, /Funkia/).locator("img")).toHaveCount(1);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(2) });
  test("plants with an approximate look are named in 3D and marked in the lists, also on a narrow screen", async ({ page }) => {
    await garden(page, (elements) => {
      elements.find((e) => e.kind === "bed" && e.plants)!.plants = [{ name: "Smokowiec olbrzymi", count: 1, spread: 0.6, height: 0.8 }, { name: "Lawenda wąskolistna", count: 1, spread: 0.4, height: 0.4 }];
      elements.push({ id: "old", kind: "tree", label: "Stare drzewo", existing: true, x: 5, y: 5, width: 3, depth: 3, rotation: 0, height: 4 });
    });
    await panel(page, "Elementy");
    const list = page.getByTestId("garden-list");
    await expect(list.getByRole("row", { name: /Smokowiec olbrzymi/ })).toContainText("wygląd przybliżony");
    await expect(list.getByRole("row", { name: /Lawenda wąskolistna/ })).not.toContainText("wygląd przybliżony");
    await expect(list.getByRole("button", { name: /Stare drzewo/ })).toContainText("wygląd przybliżony");
    await page.getByRole("button", { name: "Spacer 3D" }).click();
    const note = page.getByTestId("approximate");
    await expect(note).toContainText("Wygląd przybliżony");
    await note.getByText("Wygląd przybliżony").click();
    await expect(note).toContainText("Smokowiec olbrzymi");
    await expect(note).toContainText("Stare drzewo");
    await expect(note).not.toContainText("Lawenda");
    await page.setViewportSize({ width: 350, height: 720 });
    await expect(note).toBeInViewport();
  });
});
