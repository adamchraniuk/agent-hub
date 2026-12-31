import { expect, type Page, test } from "@playwright/test";
import { openDatabase } from "database";
import { designGarden, download, panel } from "./garden";
import { DATABASE_URL, framing, HOST, ownState } from "./setup";

const PLOT = "326201_1.2010.9/36";

async function garden(page: Page) {
  await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
  await page.getByRole("tab", { name: "Zamierzenie" }).click();
  await designGarden(page);
  await panel(page, "Elementy");
  await expect(page.getByTestId("garden-list")).toBeVisible();
}
const plants = (page: Page) => page.locator(".tools").getByRole("button", { name: "Rośliny" }).click();

test.describe(() => {
  test.use({ storageState: ownState(1) });
  test("plants come from the palette by dragging, by clicking and by the keyboard, and can be counted and undone", async ({ page }) => {
    await garden(page);
    const parts = page.getByTestId("garden-list").locator(".parts li");
    const count = await parts.count();
    await plants(page);
    const palette = page.getByTestId("palette");
    const bed = page.locator(".garden.bed").first();
    await palette.getByRole("button", { name: /Funkia/ }).dragTo(bed);
    const notice = page.locator(".notice");
    await expect(notice).toContainText(/Posadzono: Funkia|jest pełna/);

    await palette.getByLabel("Rodzaj").selectOption("tree");
    await expect(palette.getByRole("button", { name: /Funkia/ })).toHaveCount(0);
    await palette.getByRole("button", { name: /Klon palmowy/ }).click();
    await expect(page.locator(".arming")).toContainText("Klon palmowy");
    await page.keyboard.press("Escape");
    await expect(page.locator(".arming")).toHaveCount(0);
    await palette.getByRole("button", { name: /Klon palmowy/ }).click();
    const box = (await page.getByTestId("drawing").boundingBox())!;
    let planted = false;
    const added = page.getByTestId("inspector");
    for (const [u, v] of [[0.5, 0.5], [0.45, 0.6], [0.55, 0.4], [0.5, 0.7], [0.6, 0.6], [0.4, 0.4], [0.5, 0.3]] as const) {
      await page.mouse.click(box.x + box.width * u, box.y + box.height * v);
      if ((planted = (await notice.textContent({ timeout: 1000 }).catch(() => ""))!.includes("Posadzono: Klon"))) break;
    }
    expect(planted).toBe(true);
    await expect(added).toBeVisible();
    await panel(page, "Elementy");
    await expect(parts).toHaveCount(count + 1);
    await panel(page, "Zmiany");
    await expect(page.getByTestId("edits")).toContainText("Klon palmowy dodane");

    await panel(page, "Elementy");
    await parts.getByRole("button", { name: /Rabata/ }).first().click();
    const counts = page.locator(".counts li").first();
    const before = Number(await counts.locator("strong").textContent());
    await counts.getByRole("button", { name: /Mniej/ }).click();
    await expect(counts.locator("strong")).toHaveText(String(before - 1));
    await page.screenshot({ path: "test-results/11-palette.png" });
    await panel(page, "Zmiany");
    await page.getByRole("button", { name: "Cofnij: Klon palmowy" }).click();
    await panel(page, "Elementy");
    await expect(parts).toHaveCount(count);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(2) });
  test("the drawing shows seasons, age, shadows and hours of sun", async ({ page }) => {
    await garden(page);
    await page.getByRole("button", { name: "Słońce i pory roku" }).click();
    await expect(page.getByTestId("shadows")).toBeVisible();
    const crown = page.locator(".garden.tree .ground").first();
    const width = async () => (await crown.boundingBox())!.width;
    const time = page.getByRole("group", { name: "Czas w ogrodzie" });
    await time.getByLabel("Wiek ogrodu").fill("20");
    const grown = await width();
    await page.screenshot({ path: "test-results/12-shadows.png" });
    await time.getByLabel("Wiek ogrodu").fill("0");
    await expect.poll(width).toBeLessThan(grown * 0.6);
    const plant = page.locator(".plant").first();
    const summer = await plant.getAttribute("fill");
    await time.getByLabel("Miesiąc").fill("11");
    await expect(plant).not.toHaveAttribute("fill", summer!);
    await time.getByLabel("Miesiąc").fill("6");
    await page.getByLabel("Warstwa słońca").selectOption("hours");
    await expect(page.getByTestId("sun-map").locator("rect").first()).toBeAttached();
    await page.screenshot({ path: "test-results/13-sun.png" });
    await time.getByLabel("Godzina").fill("22");
    await expect(time).toContainText("noc");
  });
});

test.describe(() => {
  test.use({ storageState: ownState(3) });
  test("the 3D garden can be walked, and its view becomes a picture", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await garden(page);
    await page.getByRole("button", { name: "Spacer 3D" }).click();
    const canvas = page.getByTestId("walk");
    await expect(canvas).toHaveAttribute("data-ready", "true");
    await page.waitForTimeout(500);
    const first = await canvas.screenshot({ path: "test-results/14-walk.png" });
    const shape = () => canvas.evaluate((c) => { const { width, height } = c as HTMLCanvasElement; const box = c.getBoundingClientRect(); return { off: Math.abs(width / height - box.width / box.height), width: box.width }; });
    const wide = (await shape()).width;
    await page.setViewportSize({ width: 900, height: 700 });
    await expect.poll(async () => { const now = await shape(); return now.width < wide && now.off < 0.02; }).toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(async () => { const now = await shape(); return now.width === wide && now.off < 0.02; }).toBe(true);
    await page.keyboard.down("ArrowUp");
    await page.waitForTimeout(700);
    await page.keyboard.up("ArrowUp");
    expect((await canvas.screenshot({ path: "test-results/15-walk.png" })).equals(first)).toBe(false);
    await page.getByRole("button", { name: "Z góry" }).click();
    await page.waitForTimeout(300);
    await canvas.screenshot({ path: "test-results/16-above.png" });
    await page.getByRole("button", { name: "Pokaż jak na zdjęciu", expanded: false }).last().click();
    const panel = page.getByTestId("photo-panel");
    const [sent] = await Promise.all([page.waitForRequest("**/api/garden-picture"), panel.getByRole("button", { name: "Zrób obraz z tego widoku" }).click()]);
    expect(sent.postDataJSON()).toMatchObject({ view: expect.stringMatching(/^data:image\/jpeg/), board: { image: expect.stringMatching(/^data:image\/jpeg/), photos: [] } });
    await expect(panel.getByRole("img", { name: "Ogród jak na zdjęciu" })).toBeVisible();
    const [view] = await Promise.all([page.waitForEvent("download", { timeout: 30_000 }), panel.getByRole("button", { name: "Pobierz widok" }).click()]);
    expect(view.suggestedFilename()).toBe("widok-ogrodu.jpg");
    await page.screenshot({ path: "test-results/17-photo.png" });
    await page.keyboard.press("Escape");
    await expect(canvas).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(8) });
  test("the 3D garden shows the seasons of plants and gives back the memory of what it no longer shows", async ({ page }) => {
    await page.addInitScript(() => {
      const live = { buffers: 0, textures: 0, broken: [] as string[] };
      Object.assign(window, { live });
      document.addEventListener("securitypolicyviolation", (e) => live.broken.push(e.violatedDirective));
      const gl = WebGL2RenderingContext.prototype;
      const { createBuffer, deleteBuffer, createTexture, deleteTexture } = gl;
      gl.createBuffer = function () { live.buffers++; return createBuffer.call(this); };
      gl.deleteBuffer = function (b) { if (b) live.buffers--; deleteBuffer.call(this, b); };
      gl.createTexture = function () { live.textures++; return createTexture.call(this); };
      gl.deleteTexture = function (t) { if (t) live.textures--; deleteTexture.call(this, t); };
    });
    const live = () => page.evaluate(() => (window as unknown as { live: { buffers: number; textures: number; broken: string[] } }).live);
    await garden(page);
    await plants(page);
    // The palette draws its tiles with a context of its own, which stays.
    await expect(page.locator(".palette canvas[data-painted]").first()).toBeAttached();
    await page.waitForTimeout(1_000);
    const before = await live();
    await page.getByRole("button", { name: "Spacer 3D" }).click();
    const canvas = page.getByTestId("walk");
    await expect(canvas).toHaveAttribute("data-ready", "true");
    const month = page.locator("dialog").getByLabel("Miesiąc");
    const shown = async (m: number) => { await month.fill(String(m)); await page.waitForTimeout(400); return { picture: await canvas.screenshot({ path: `test-results/21-month-${m}.png` }), ...(await live()) }; };
    const june = await shown(6);
    expect((await shown(10)).picture.equals(june.picture)).toBe(false);
    await shown(1);
    for (const m of [4, 8, 6, 1]) await shown(m);
    const again = await shown(6);
    expect([again.buffers, again.textures]).toEqual([june.buffers, june.textures]);
    await page.keyboard.press("Escape");
    await expect(canvas).toHaveCount(0);
    const after = await live();
    expect(after.buffers - before.buffers).toBeLessThan(5);
    expect(after.textures).toBeLessThan(june.textures);
    expect(after.broken).toEqual([]);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(5) });
  test("a second window does not write over a change from the first one", async ({ page, context }) => {
    await garden(page);
    const other = await context.newPage();
    await other.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
    for (const [window, tidy] of [[page, true], [other, false]] as const) {
      await window.getByRole("tab", { name: "Projekt" }).click();
      await panel(window, "Elementy");
      await window.locator(".parts button").first().click();
      const saved = window.waitForResponse((r) => r.url().endsWith("/api/project"));
      await window.getByLabel("Położenie X").fill(tidy ? "3" : "4");
      expect((await saved).status()).toBe(tidy ? 200 : 412);
    }
    await expect(other.getByRole("alert").first()).toContainText("zmienił się w międzyczasie");
    await panel(other, "Elementy");
    await other.locator(".parts button").first().click();
    await expect(other.getByLabel("Położenie X")).toHaveValue("3");
    await page.getByLabel("Położenie X").fill("5");
    await page.waitForResponse((r) => r.url().endsWith("/api/project"));
    const answers: number[] = [];
    other.on("response", (r) => { if (r.url().endsWith("/api/project")) answers.push(r.status()); });
    await other.route("**/api/parcel?*", async (route) => { await new Promise((go) => setTimeout(go, 1_000)); await route.continue(); });
    const refused = other.waitForResponse((r) => r.url().endsWith("/api/project"));
    await other.getByLabel("Położenie X").fill("6");
    await refused;
    await expect(other.getByLabel("Położenie X")).toBeDisabled();
    await expect(other.getByLabel("Położenie X")).toHaveValue("5");
    await other.waitForTimeout(600);
    expect(answers).toEqual([412]);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(6) });
  test("every element has its sizes on the drawing, in the list and in the PDF", async ({ page }) => {
    await garden(page);
    const parts = page.getByTestId("garden-list").locator(".parts li");
    for (const text of await parts.locator("small").allTextContents()) expect(text).toMatch(/\d m/);
    await expect(page.locator(".side").first()).toBeVisible();
    await page.screenshot({ path: "test-results/18-sizes.png" });
    await parts.getByRole("button", { name: /Rabata/ }).first().click();
    await expect(page.locator(".side").first()).toBeVisible();
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Przybliż", exact: true }).click();
    await page.screenshot({ path: "test-results/19-sizes-near.png" });
    await (await download(page, "PDF")).saveAs("test-results/20-sizes.pdf");
    await page.locator(".tools summary").click();
    await page.getByLabel("Opisy i wymiary").uncheck();
    await expect(page.locator(".side")).toHaveCount(0);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(7) });
  test("a species changed or hidden in the database is so in the palette after a reload", async ({ page }) => {
    const db = openDatabase({ schema: "parcel", migrations: [], url: DATABASE_URL });
    try {
      await garden(page);
      const palette = page.getByTestId("palette");
      await plants(page);
      await expect(palette.getByRole("button", { name: /Bergenia/ })).toBeVisible();
      await db.run("UPDATE species SET name_pl = 'Barwinek zmieniony', spread = 0.7 WHERE id = 'periwinkle'");
      await db.run("UPDATE species SET hidden = true WHERE id = 'bergenia'");
      await page.reload();
      await page.getByRole("tab", { name: "Projekt" }).click();
      await plants(page);
      await expect(palette.getByRole("button", { name: /Barwinek zmieniony 0,7 × / })).toBeVisible();
      await expect(palette.getByRole("button", { name: /Bergenia/ })).toHaveCount(0);
    } finally {
      await db.run("UPDATE species SET name_pl = starter->>'name_pl', spread = (starter->>'spread')::float, hidden = false WHERE id IN ('periwinkle', 'bergenia')");
      await db.close();
    }
  });
});

test.describe(() => {
  test.use({ storageState: ownState(11) });
  test("a page left open during an update asks to be reloaded for the 3D garden", async ({ page }) => {
    await garden(page);
    await page.waitForLoadState("networkidle");
    await page.route("**/_next/static/chunks/**", (route) => route.fulfill({ status: 404, body: "" }));
    await page.getByRole("button", { name: "Spacer 3D" }).click();
    await expect(page.locator("dialog.walk")).toContainText("odśwież stronę");
  });
});

test.describe(() => {
  test.use({ storageState: ownState(12) });
  test("variants that exist are replaced only after a yes", async ({ page }) => {
    await garden(page);
    let designs = 0;
    page.on("request", (r) => { if (r.method() === "POST" && r.url().includes("/api/layouts")) designs++; });
    await page.getByRole("tab", { name: "Zamierzenie" }).click();
    const design = page.getByRole("button", { name: "Zaprojektuj dwa warianty ogrodu" });
    const ask = page.getByRole("dialog", { name: "Zastąpić obecne warianty?" });
    await design.click();
    await page.screenshot({ path: "test-results/replace.png" });
    await ask.getByRole("button", { name: "Zostaw obecne" }).click();
    await expect(ask).toHaveCount(0);

    const house = page.getByRole("radio", { name: /Dom wolnostojący/ });
    await house.click();
    await ask.getByRole("button", { name: "Zostaw obecne" }).click();
    await expect(page.getByRole("radio", { name: /Ogród/ })).toBeChecked();

    let suggestions = 0;
    page.on("request", (r) => { if (r.url().endsWith("/api/suggest")) suggestions++; });
    await page.getByRole("button", { name: "Zaproponuj na podstawie opisu" }).click();
    await expect(ask).toContainText("jeśli agent wybierze inny rodzaj projektu");
    await ask.getByRole("button", { name: "Zostaw obecne" }).click();
    expect([designs, suggestions]).toEqual([0, 0]);

    await design.click();
    await ask.getByRole("button", { name: "Zastąp" }).click();
    await expect(page.getByTestId("compare")).toBeVisible();
    expect(designs).toBe(1);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(19) });
  test("a change that could not be saved waits, blocks the agent and is sent again, and a size over the limit is not taken", async ({ page }) => {
    await garden(page);
    await page.locator(".parts button").first().click();
    let refuse = true;
    await page.route("**/api/project", (route) => (refuse ? route.fulfill({ status: 503, json: { error: "Baza nie odpowiada." } }) : route.continue()));
    await page.getByLabel("Położenie X").fill("3");
    const alert = page.getByRole("alert").filter({ hasText: "nie są zapisane" });
    await expect(alert).toContainText("Baza nie odpowiada.");
    let revisions = 0;
    page.on("request", (r) => { if (r.url().endsWith("/api/revise")) revisions++; });
    await panel(page, "Zmiany");
    await page.getByRole("button", { name: "Dopasuj projekt do moich zmian" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Najpierw muszą się zapisać" })).toBeVisible();
    expect(revisions).toBe(0);

    refuse = false;
    await alert.getByRole("button", { name: "Zapisz teraz" }).click();
    await expect(alert).toHaveCount(0);
    await page.reload();
    await page.getByRole("tab", { name: "Projekt" }).click();
    await panel(page, "Elementy");
    await page.locator(".parts button").first().click();
    await expect(page.getByLabel("Położenie X")).toHaveValue("3");

    const width = page.getByLabel("Szerokość");
    const before = Number(await width.inputValue());
    await width.fill("600");
    expect(Number(await width.inputValue())).toBe(before);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(20) });
  test("an answer in the chat that did not change the plot leaves the undo and the words of a decision", async ({ page, baseURL }) => {
    await garden(page);
    await page.goto(HOST + framing(`${baseURL}/?embed=1&parcel=${encodeURIComponent(PLOT)}`));
    const editor = page.frameLocator("iframe");
    await editor.getByRole("tab", { name: "Projekt" }).click();
    await panel(editor, "Elementy");
    await editor.locator(".parts button").first().click();
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/project"));
    await editor.getByLabel("Położenie X").fill("3");
    expect((await saved).status()).toBe(200);
    await editor.getByRole("tab", { name: "Decyzja" }).click();
    await editor.getByLabel("Powód").fill("Czekam na wycenę");
    const loaded = page.waitForResponse((r) => r.url().includes("/api/parcel?"));
    await page.evaluate(() => (window as unknown as { tell: (busy: boolean, version: string) => void }).tell(false, "2"));
    await loaded;
    await expect(editor.getByLabel("Powód")).toHaveValue("Czekam na wycenę");
    await editor.getByRole("tab", { name: "Projekt" }).click();
    await expect(editor.getByRole("button", { name: "Cofnij", exact: true })).toBeEnabled();
  });
});
