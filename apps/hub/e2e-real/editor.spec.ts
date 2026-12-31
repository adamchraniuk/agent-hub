import { expect, type Locator, type Page, test } from "@playwright/test";

const PLOT = "326201_1.2010.9/36";
const send = async (page: Page, text: string) => {
  await page.getByPlaceholder(/Napisz wiadomość/).fill(text);
  await page.getByRole("button", { name: "Wyślij" }).click();
};
const box = async (l: Locator) => (await l.boundingBox())!;

for (const [width, height] of [[1440, 860], [1100, 700]] as const)
  test(`the plot editor fills its window in the hub and a garden can be worked on there, ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await send(page, "Chcę wybrać działkę");
    await page.getByRole("button", { name: "Otwórz mapę" }).click();
    await page.getByRole("button", { name: "Z prawej" }).click();
    const frame = page.locator("iframe");
    const editor = page.frameLocator("iframe");
    await expect(editor.locator(".leaflet-container")).toBeVisible();
    expect((await box(frame)).height).toBeGreaterThan(height * 0.7);
    expect((await box(editor.locator(".leaflet-container"))).height).toBeGreaterThan(height * 0.5);
    await page.screenshot({ path: `test-results/real-map-${width}.png` });

    await send(page, `Pokaż działkę ${PLOT}`);
    await page.getByRole("button", { name: "Otwórz działkę" }).click();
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
    await expect(editor.getByTestId("compare").getByRole("img")).toHaveCount(2);
    await editor.getByRole("button", { name: "Pracuj na tym wariancie" }).first().click();
    await expect(editor.getByLabel("Opisz zmianę słowami")).toHaveCount(0);
    await editor.getByRole("button", { name: "Elementy" }).click();
    await expect(editor.getByTestId("garden-list").locator(".parts li").first()).toBeVisible();
    await editor.getByRole("button", { name: "Zamknij panel" }).click();

    expect((await box(page.getByRole("heading", { name: `Działka ${PLOT}` }))).height).toBeLessThan(40);
    const composer = await box(page.locator(".composer-box").first());
    expect(composer.x + composer.width).toBeLessThanOrEqual((await box(page.getByRole("dialog", { name: "Okno działki" }))).x);

    const [layers, walk] = [await box(editor.locator(".tools summary")), await box(editor.getByRole("button", { name: "Spacer 3D" }))];
    expect(layers.x + layers.width <= walk.x).toBe(true);

    const bed = editor.locator(".garden.bed").first();
    await editor.locator(".tools").getByRole("button", { name: "Rośliny" }).click();
    const plant = editor.getByTestId("palette").getByRole("button", { name: /Funkia/ });
    await plant.scrollIntoViewIfNeeded();
    await expect(drawing).toBeInViewport({ ratio: 0.9 });
    await page.screenshot({ path: `test-results/real-garden-${width}.png` });
    await plant.dragTo(bed);
    await expect(editor.locator(".notice")).toContainText(/Posadzono: Funkia|jest pełna/);

    // Under 760 px the editor closes the plants by itself after planting, and above it they stay.
    if (await editor.getByTestId("palette").isVisible()) await editor.locator(".tools").getByRole("button", { name: "Rośliny" }).click();
    await expect(editor.getByTestId("palette")).toHaveCount(0);
    const area = async () => { const b = await box(drawing); return b.width * b.height; };
    const beside = await area();
    await page.getByRole("button", { name: "Pełny ekran" }).click();
    await expect.poll(async () => (await box(drawing)).height).toBeGreaterThan(height * 0.5);
    expect(await area()).toBeGreaterThan(beside * 1.5);
    await page.getByRole("button", { name: "Z prawej" }).click();
    await expect.poll(async () => (await box(frame)).height).toBeGreaterThan(height * 0.7);
  });

test.describe(() => {
  // A guest of its own: the tests above change the same plot by hand, and then the agent asks before it designs again.
  test.use({ storageState: { cookies: [], origins: [] } });
  test("the artifact of a plot opens the project with the changes of the agent", async ({ page }) => {
    await page.goto("/");
    await send(page, `Zaprojektuj ogród z tarasem na działce ${PLOT}`);
    await page.getByText(`Artefakt: Działka ${PLOT}`, { exact: true }).getByRole("link").click();
    await expect(page.getByRole("region", { name: "Historia zmian" }).getByRole("listitem")).toHaveCount(1);
    await page.getByRole("button", { name: "Otwórz działkę" }).click();
    const drawing = page.frameLocator("iframe").getByTestId("drawing");
    await expect(drawing).toBeVisible();
    await page.frameLocator("iframe").getByRole("button", { name: "Elementy" }).click();
    await expect(page.frameLocator("iframe").getByTestId("garden-list").locator(".parts li").first()).toBeVisible();
    expect((await box(drawing)).height).toBeGreaterThan(300);
    await page.screenshot({ path: "test-results/real-artifact.png" });
  });
});

/** Without a plot in it, so that nothing asks the public registers. */
const LETTER = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 91>>stream
BT /F1 12 Tf 50 700 Td (Dear neighbours, the garden party starts on Saturday at noon.) Tj ET\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>`;

test("the real plot agent opens a file from the chat, and offers the map when the file names no plot", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("files").setInputFiles([{ name: "skan.pdf", mimeType: "application/pdf", buffer: Buffer.from(LETTER) }]);
  await page.getByRole("button", { name: "Wyślij" }).click();
  await page.getByRole("group", { name: "Dla kogo są te pliki?" }).getByRole("button", { name: "Działki" }).click();
  await expect(page.getByRole("article", { name: "Działki" })).toContainText("Nie znalazłem w pliku numeru działki ani jej adresu.");
  await expect(page.getByRole("button", { name: "Otwórz mapę" })).toBeVisible();
});
