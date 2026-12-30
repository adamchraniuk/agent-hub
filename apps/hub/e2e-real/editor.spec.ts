import { expect, type Locator, type Page, test } from "@playwright/test";

const PLOT = "206101_1.0013.366/46";
const send = async (page: Page, text: string) => {
  await page.getByPlaceholder(/Napisz wiadomość/).fill(text);
  await page.getByRole("button", { name: "Wyślij" }).click();
};
const box = async (l: Locator) => (await l.boundingBox())!;

for (const [width, height] of [[1440, 860], [1100, 700]] as const)
  test(`the plot editor fills its panel in the hub and a garden can be worked on there, ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await send(page, "Chcę wybrać działkę");
    const frame = page.locator("iframe");
    const editor = page.frameLocator("iframe");
    await expect(editor.locator(".leaflet-container")).toBeVisible();
    expect((await box(frame)).height).toBeGreaterThan(height * 0.7);
    expect((await box(editor.locator(".leaflet-container"))).height).toBeGreaterThan(height * 0.5);
    await page.screenshot({ path: `test-results/real-map-${width}.png` });

    await send(page, `Pokaż działkę ${PLOT}`);
    const drawing = editor.getByTestId("drawing");
    await expect(drawing).toBeVisible();
    await editor.getByRole("tab", { name: "Zamierzenie" }).click();
    // Both sizes use one plot, so the second finds the garden of the first and is asked about it.
    const ask = editor.getByRole("dialog", { name: "Zastąpić obecne warianty?" });
    await page.addLocatorHandler(ask, () => ask.getByRole("button", { name: "Zastąp" }).click());
    await editor.getByRole("radio", { name: /Ogród/ }).click();
    await expect(editor.getByRole("radio", { name: /Ogród/ })).toBeChecked();
    const designed = page.waitForResponse((r) => r.url().includes("/api/layouts") && r.request().method() === "POST");
    await editor.getByRole("button", { name: "Zaprojektuj dwa warianty ogrodu" }).click();
    await expect(ask).toHaveCount(0);
    expect((await designed).ok()).toBe(true);
    const parts = editor.getByTestId("garden-list").locator(".parts li");
    await expect(parts.first()).toBeVisible();

    expect((await box(page.locator(".side-panel .heading"))).height).toBeLessThan(40);
    const composer = await box(page.locator(".composer-box").first());
    expect(composer.x + composer.width).toBeLessThanOrEqual((await box(page.getByRole("complementary", { name: "Panel działki" }))).x);

    const [layers, walk] = [await box(editor.locator(".layers")), await box(editor.locator(".open-3d"))];
    expect(layers.x + layers.width <= walk.x || layers.y >= walk.y + walk.height).toBe(true);

    const bed = editor.locator(".garden.bed").first();
    const plant = editor.getByTestId("palette").getByRole("button", { name: /Funkia/ });
    await plant.scrollIntoViewIfNeeded();
    await expect(drawing).toBeInViewport({ ratio: 0.9 });
    await page.screenshot({ path: `test-results/real-garden-${width}.png` });
    await plant.dragTo(bed);
    await expect(editor.locator(".notice")).toContainText(/Posadzono: Funkia|jest pełna/);

    await page.getByRole("button", { name: "Cały ekran" }).click();
    await expect.poll(async () => (await box(drawing)).height).toBeGreaterThan(height * 0.6);
    await page.getByRole("button", { name: "Zmniejsz" }).click();
    await expect.poll(async () => (await box(frame)).height).toBeGreaterThan(height * 0.7);
  });

test.describe(() => {
  // A guest of its own: the tests above change the same plot by hand, and then the agent asks before it designs again.
  test.use({ storageState: { cookies: [], origins: [] } });
  test("the artifact of a plot opens the project with the changes of the agent", async ({ page }) => {
    await page.goto("/");
    await send(page, `Zaprojektuj ogród z tarasem na działce ${PLOT}`);
    await page.getByText(`Artefakt: Działka ${PLOT}`, { exact: true }).getByRole("link").click();
    const drawing = page.frameLocator("iframe").getByTestId("drawing");
    await expect(drawing).toBeVisible();
    await expect(page.frameLocator("iframe").getByTestId("garden-list").locator(".parts li").first()).toBeVisible();
    expect((await box(drawing)).height).toBeGreaterThan(300);
    await expect(page.getByRole("region", { name: "Historia zmian" }).getByRole("listitem")).toHaveCount(1);
    await page.screenshot({ path: "test-results/real-artifact.png" });
  });
});
