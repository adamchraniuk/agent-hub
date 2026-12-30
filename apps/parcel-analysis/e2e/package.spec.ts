import { mkdir, readFile, writeFile } from "node:fs/promises";
import { expect, type FrameLocator, type Page, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { framing, GUEST_STATE, HOST, ownState } from "./setup";

const PLOT = "326201_1.2010.9/36";
const OUT = "test-results/package";

/** Every second plant has a photo, and the first of them shows another variety. */
async function photos(page: Page) {
  const image = await readFile("fixtures/parcels/326201_1.4119.16-9.jpg");
  await page.route("**/api/plant-pictures", (route) => {
    const { names } = route.request().postDataJSON() as { names: string[] };
    const found = Object.fromEntries(names.filter((_, i) => i % 2 === 0).map((name, i) => [name, { author: `Jan Testowy ${i + 1}`, license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:X.jpg", ofVariety: i > 0 }]));
    return route.fulfill({ json: { found, pending: [] } });
  });
  await page.route("**/api/plant-pictures?name=*", (route) => route.fulfill({ contentType: "image/jpeg", body: image }));
}
const countContexts = (page: Page) => page.addInitScript(() => {
  const seen = new Set<HTMLCanvasElement>();
  Object.assign(window, { drawing: seen });
  const { getContext } = HTMLCanvasElement.prototype;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
    if (kind.startsWith("webgl")) seen.add(this);
    return (getContext as (...a: unknown[]) => unknown).call(this, kind, ...rest);
  } as typeof getContext;
});

async function take(page: Page, where: Page | FrameLocator, button: string) {
  const [download] = await Promise.all([page.waitForEvent("download"), where.getByRole("button", { name: button }).click()]);
  return { name: download.suggestedFilename(), files: unzipSync(new Uint8Array(await readFile(await download.path()))) };
}
const isJpeg = (file: Uint8Array | undefined) => file?.[0] === 0xff && file[1] === 0xd8;

test.describe("a guest in the frame of the hub, in English", () => {
  test.use({ locale: "en-US", storageState: GUEST_STATE });
  test("downloads one file with the view, the board and the text, and it does not say whose garden it is", async ({ page, baseURL }) => {
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(e.message));
    page.on("console", (m) => /Content Security|sandbox/i.test(m.text()) && problems.push(m.text()));
    await photos(page);
    await countContexts(page);
    await page.setViewportSize({ width: 1100, height: 850 });
    await page.goto(HOST + framing(`${baseURL}/?embed=1&parcel=${encodeURIComponent(PLOT)}`));
    const editor = page.frameLocator("iframe");
    await editor.getByRole("tab", { name: "Brief" }).click();
    await editor.getByRole("radio", { name: /Garden/ }).check();
    await editor.getByRole("button", { name: "Design two garden variants" }).click();
    await editor.getByRole("button", { name: "Show as a photo" }).first().click();
    await expect(editor.getByTestId("walk")).toHaveAttribute("data-ready", "true");
    const panel = editor.getByTestId("photo-panel");
    await expect(panel).not.toContainText("Make a picture of this view");
    const { name, files } = await take(page, editor, "Download the package for ChatGPT");
    expect(name).toBe("garden-for-chatgpt.zip");
    expect(Object.keys(files).toSorted()).toEqual(["garden-view.jpg", "plant-board.jpg", "prompt.txt"]);
    expect([isJpeg(files["garden-view.jpg"]), isJpeg(files["plant-board.jpg"])]).toEqual([true, true]);
    const text = strFromU8(files["prompt.txt"]!);
    expect(text).toContain("Tile 1: photo by Jan Testowy 1, CC BY-SA 4.0, https://commons.wikimedia.org/wiki/File:X.jpg, shows the species and not the variety");
    expect(text).toContain("Tile 2: drawing");
    for (const secret of [PLOT, "9/36", "Szczecin", "Pogodno", "Guest"]) expect(text).not.toContain(secret);
    await mkdir(OUT, { recursive: true });
    for (const [file, bytes] of Object.entries(files)) await writeFile(`${OUT}/en-${file}`, bytes);
    await page.screenshot({ path: "test-results/package-en-frame.png" });
    const frame = page.frames().find((f) => f.url().startsWith(baseURL!))!;
    expect(await frame.evaluate(() => (window as unknown as { drawing: Set<unknown> }).drawing.size)).toBe(2);
    expect(problems).toEqual([]);
  });
});

test.describe("a person in Polish", () => {
  test.use({ storageState: ownState(10) });
  test("gets a board of drawings when there are no photos, and the text stays English", async ({ page }) => {
    await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
    await page.getByRole("tab", { name: "Zamierzenie" }).click();
    await page.getByRole("radio", { name: /Ogród/ }).check();
    await page.getByRole("button", { name: "Zaprojektuj dwa warianty ogrodu" }).click();
    await page.getByRole("button", { name: "Pokaż jak na zdjęciu" }).first().click();
    await expect(page.getByTestId("walk")).toHaveAttribute("data-ready", "true");
    const { name, files } = await take(page, page, "Pobierz paczkę do ChatGPT");
    expect(name).toBe("ogrod-do-chatgpt.zip");
    const text = strFromU8(files["prompt.txt"]!);
    expect(text).toContain("THE PLANT BOARD");
    expect(text).not.toContain("photo by");
    expect(text).not.toMatch(/[ąćęłńóśźż]/i);
    await mkdir(OUT, { recursive: true });
    for (const [file, bytes] of Object.entries(files)) await writeFile(`${OUT}/pl-${file}`, bytes);
    await page.screenshot({ path: "test-results/package-pl.png" });
  });
});
