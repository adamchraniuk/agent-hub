import { expect, type FrameLocator, type Page, test } from "@playwright/test";
import { framing, HOST, ownState } from "./setup";

const PLOT = "326201_1.2010.9/36";
type Element = Record<string, unknown> & { id: string; x: number; y: number };
type Saved = { variants: { layout: { elements: Element[] } }[]; version: string };
/** About a metre from the boundary at the back of the plot. */
const TOO_CLOSE = { x: 46.7, y: 51.3 };
/** The bed at the back is out of the way, so that only the distance is wrong. */
const fireAtTheBoundary = (elements: Element[]) => { Object.assign(elements.find((e) => e.id === "firepit")!, TOO_CLOSE); elements.splice(elements.findIndex((e) => e.id === "bed-southwest"), 1); };

async function garden(page: Page, change: (elements: Element[], variant: number) => void = fireAtTheBoundary) {
  await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
  await page.getByRole("tab", { name: "Zamierzenie" }).click();
  await page.getByRole("radio", { name: /Ogród/ }).check();
  const made = page.waitForResponse((r) => r.url().endsWith("/api/layouts"));
  await page.getByRole("button", { name: "Zaprojektuj dwa warianty ogrodu" }).click();
  const { variants, version } = await (await made).json() as Saved;
  await expect(page.getByTestId("compare")).toBeVisible();
  variants.forEach((v, i) => change(v.layout.elements, i));
  expect((await page.request.put("/api/project", { data: { id: PLOT, patch: { variants }, version } })).status()).toBe(200);
  await open(page);
}
async function open(page: Page) {
  await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
  await page.getByRole("tab", { name: "Projekt" }).click();
  await expect(heading(page)).toBeVisible();
}
const heading = (page: Page | FrameLocator) => page.getByTestId("headline").getByRole("heading");
const trial = (page: Page | FrameLocator) => page.getByTestId("trial");
const fire = (page: Page) => page.getByTestId("element-firepit");
const metres = async (page: Page) => Number((await trial(page).getByTestId("to-boundary").locator("dd").innerText()).replace(",", ".").replace(" m", ""));
const middle = async (page: Page) => { const b = (await fire(page).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
async function change(page: Page, edit: (elements: Element[]) => Element[]) {
  const { project } = await (await page.request.get(`/api/parcel?id=${encodeURIComponent(PLOT)}`)).json() as { project: Saved };
  const variants = project.variants.map((v) => ({ ...v, layout: { ...v.layout, elements: edit(v.layout.elements) } }));
  expect((await page.request.put("/api/project", { data: { id: PLOT, patch: { variants }, version: project.version } })).status()).toBe(200);
}
function saves(page: Page) {
  const sent: string[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/project") && r.method() === "PUT") sent.push(r.url()); });
  return sent;
}

test.describe(() => {
  test.use({ storageState: ownState(35) });
  test("a trial shows the rules while it moves and is gone after leaving; only the button saves it, and it can be taken back", async ({ page }) => {
    await garden(page);
    await expect(heading(page)).toHaveText("Palenisko stoi za blisko granicy");
    await expect(page.getByTestId("headline")).toContainText("zasada projektowa");
    await expect(page.getByTestId("strip")).toHaveClass(/near-boundary/);
    const sent = saves(page);

    await page.getByRole("button", { name: "Przesuń", exact: true }).click();
    await expect(trial(page).getByRole("status")).toHaveText("Palenisko stoi za blisko granicy");
    const before = await metres(page);
    expect(before).toBeLessThan(3);
    await page.screenshot({ path: "test-results/70-too-close.png" });
    const [x, y] = await middle(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 30, y + 90, { steps: 5 });
    await expect(page.getByTestId("was")).toBeVisible();
    await expect(trial(page).getByRole("status")).toHaveText("Tu się mieści");
    await page.mouse.up();
    expect(await metres(page)).toBeGreaterThan(3);
    await expect(page.getByTestId("strip")).not.toHaveClass(/near-boundary/);
    await expect(page.locator(".tools").getByRole("button", { name: "Cofnij" })).toBeDisabled();
    await page.screenshot({ path: "test-results/71-fits.png" });
    await page.waitForTimeout(800);
    expect(sent).toEqual([]);

    await open(page);
    await expect(heading(page)).toHaveText("Palenisko stoi za blisko granicy");
    await page.getByRole("button", { name: "Przesuń", exact: true }).click();
    expect(await metres(page)).toBe(before);
    await page.keyboard.press("Escape");
    await expect(trial(page)).toHaveCount(0);
    expect(sent).toEqual([]);

    await page.getByRole("button", { name: "Przesuń", exact: true }).click();
    await trial(page).getByRole("button", { name: "Ustaw w najbliższym miejscu" }).click();
    await expect.poll(() => metres(page)).toBe(3);
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/project") && r.ok());
    await trial(page).getByRole("button", { name: "Przesuń tutaj" }).click();
    await saved;
    await expect(heading(page)).not.toHaveText("Palenisko stoi za blisko granicy");
    await expect(trial(page).getByRole("status")).toHaveText("Przesunięte");
    await page.screenshot({ path: "test-results/72-moved.png" });
    const back = page.waitForResponse((r) => r.url().endsWith("/api/project") && r.ok());
    await trial(page).getByRole("button", { name: "Cofnij" }).click();
    await back;
    await expect(heading(page)).toHaveText("Palenisko stoi za blisko granicy");
    expect(await metres(page)).toBe(before);
    await open(page);
    await expect(heading(page)).toHaveText("Palenisko stoi za blisko granicy");
  });
});

test.describe(() => {
  test.use({ storageState: ownState(36), viewport: { width: 380, height: 760 } });
  test("the keyboard alone is enough on a narrow screen, and nothing scrolls sideways", async ({ page }) => {
    await garden(page);
    await page.getByRole("button", { name: "Przesuń", exact: true }).press("Enter");
    const slider = trial(page).getByRole("slider", { name: "A gdyby do granicy było" });
    await slider.focus();
    const before = await metres(page);
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
    expect(await metres(page)).toBeCloseTo(before + 0.5, 0);
    await expect(slider).toHaveAttribute("aria-valuetext", /m od granicy$/);
    await fire(page).focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Delete");
    await page.keyboard.press("r");
    await expect(fire(page)).toBeVisible();
    await page.screenshot({ path: "test-results/73-narrow.png" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(380);
    for (let i = 0; i < 12 && !(await trial(page).getByRole("button", { name: "Przesuń tutaj" }).isVisible()); i++) await page.keyboard.press("ArrowDown");
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/project") && r.ok());
    await trial(page).getByRole("button", { name: "Przesuń tutaj" }).press("Enter");
    await saved;
    const undo = trial(page).getByRole("button", { name: "Cofnij" });
    await expect(undo).toBeFocused();
    await expect(undo).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(trial(page).getByRole("status")).toHaveText("Palenisko stoi za blisko granicy");
    await page.keyboard.press("Escape");
    await expect(heading(page)).toHaveText("Palenisko stoi za blisko granicy");
  });
});

test.describe(() => {
  test.use({ storageState: ownState(37) });
  test("any other element can be tried, and the screen says when it fits nowhere", async ({ page }) => {
    await garden(page, (elements) => { elements.push({ id: "field", kind: "bed", label: "Warzywnik", x: 40, y: 30, width: 90, depth: 70, rotation: 0, plants: [{ name: "Tawuła", count: 4, spread: 1, height: 1 }] }); });
    await page.locator(".design-bar").getByRole("button", { name: "Elementy" }).click();
    await page.locator(".parts button", { hasText: "Trampolina" }).click();
    await page.getByRole("button", { name: "Przymierz inne miejsce" }).click();
    await expect(trial(page).getByRole("status")).toContainText("Trampolina");
    await expect(page.getByTestId("no-place")).toContainText("Nie ma wolnego miejsca", { timeout: 25_000 });
    await expect(trial(page).getByRole("button", { name: "Przesuń tutaj" })).toHaveCount(0);
    await trial(page).getByRole("button", { name: "Zostaw, jak było" }).click();
    await expect(trial(page)).toHaveCount(0);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(38) });
  test("the hub opens the variant with its broken rule in the heading, and hears of the move only after it is saved", async ({ page, baseURL }) => {
    await garden(page, (elements, variant) => { if (variant === 1) fireAtTheBoundary(elements); });
    await page.goto(HOST + framing(`${baseURL}/?embed=1&parcel=${encodeURIComponent(PLOT)}&variant=1`));
    const editor = page.frameLocator("iframe");
    const changed = () => page.evaluate(() => (window as unknown as { heard: { type: string }[] }).heard.filter((one) => one.type === "changed").length);
    await expect(heading(editor)).toHaveText("Palenisko stoi za blisko granicy");
    await editor.getByRole("button", { name: "Przesuń", exact: true }).click();
    await trial(editor).getByRole("button", { name: "Ustaw w najbliższym miejscu" }).click();
    await expect(trial(editor).getByRole("status")).toHaveText("Tu się mieści");
    await page.waitForTimeout(600);
    expect(await changed()).toBe(0);
    await trial(editor).getByRole("button", { name: "Przesuń tutaj" }).click();
    await expect.poll(changed).toBe(1);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(39) });
  test("a limit that only needs checking is not shown as broken, and the place under it can be saved", async ({ page }) => {
    await garden(page, (elements) => { fireAtTheBoundary(elements); elements.push({ id: "shed", kind: "shed", label: "Domek", x: 30, y: 30, width: 2, depth: 2, rotation: 26, height: 2.2 }); });
    await page.locator(".design-bar").getByRole("button", { name: "Elementy" }).click();
    await page.locator(".parts button", { hasText: "Domek" }).click();
    await page.getByRole("button", { name: "Przymierz inne miejsce" }).click();
    await trial(page).getByRole("slider").fill("1");
    await expect(trial(page).getByRole("status")).toHaveText("Mieści się, ale to trzeba sprawdzić");
    await expect(trial(page).getByTestId("to-check")).toContainText("Wiata, altana i domek min. 3 m od granicy (§ 11)");
    await expect(trial(page).locator(".bad")).toHaveCount(0);
    await expect(page.getByTestId("strip")).toHaveClass(/check-boundary/);
    await page.screenshot({ path: "test-results/74-to-check.png" });
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/project") && r.ok());
    await trial(page).getByRole("button", { name: "Przesuń tutaj" }).click();
    await saved;
  });
});

test.describe(() => {
  test.use({ storageState: ownState(40) });
  test("a trial ends when the plan changes or the agent starts to work, and the next one is counted for the new plan", async ({ page, baseURL }) => {
    await garden(page);
    await page.goto(HOST + framing(`${baseURL}/?embed=1&parcel=${encodeURIComponent(PLOT)}`));
    const editor = page.frameLocator("iframe");
    const tell = (busy: boolean, version: string) => page.evaluate(([busy, version]) => (window as unknown as { tell: (busy: boolean, version: string) => void }).tell(busy, version), [busy, version] as const);
    const begin = async () => {
      await editor.getByRole("button", { name: "Przesuń", exact: true }).click();
      await trial(editor).getByRole("slider").fill("5");
      await expect(trial(editor).getByRole("button", { name: "Przesuń tutaj" })).toBeVisible();
    };
    await begin();
    await change(page, (elements) => [...elements, { id: "new-bed", kind: "bed", label: "Warzywnik", x: 48.4, y: 47.7, width: 3, depth: 3, rotation: 0, plants: [{ name: "Tawuła", count: 4, spread: 1, height: 1 }] }]);
    const sent = saves(page);
    await tell(false, "2");
    await expect(trial(editor)).toHaveCount(0);
    await expect(editor.locator(".notice")).toContainText("próba się skończyła");
    await editor.getByRole("button", { name: "Przesuń", exact: true }).click();
    await trial(editor).getByRole("slider").fill("5");
    await expect(trial(editor).getByRole("status")).toContainText("nachodzą na siebie");
    await expect(trial(editor).getByRole("button", { name: "Przesuń tutaj" })).toHaveCount(0);
    await tell(true, "2");
    await expect(trial(editor)).toHaveCount(0);
    await tell(false, "2");

    await expect(editor.getByRole("button", { name: "Przesuń", exact: true })).toBeEnabled();
    await expect(trial(editor)).toHaveCount(0);
    expect(sent).toEqual([]);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(41) });
  test("the distance can be read: no sign, side length or edge of the drawing covers it, also in a corner and on a narrow screen", async ({ page }) => {
    await garden(page);
    for (const at of [TOO_CLOSE, { x: 56.3, y: 56.3 }, { x: 3.2, y: 30.9 }]) {
      await change(page, (elements) => elements.map((e) => (e.id === "firepit" ? { ...e, ...at } : e)));
      for (const [width, height] of [[1440, 900], [380, 800]] as const) {
        await page.setViewportSize({ width, height });
        await open(page);
        const readable = () => page.evaluate(() => {
          const box = (e: globalThis.Element) => e.getBoundingClientRect();
          const text = box(document.querySelector("[data-testid=measure] text")!);
          const around = box(document.querySelector("[data-testid=drawing]")!);
          const meet = (b: DOMRect) => b.left < text.right && b.right > text.left && b.top < text.bottom && b.bottom > text.top;
          return { free: !meet(box(document.querySelector("[data-testid=element-firepit] .ground")!)), inside: text.left >= around.left && text.right <= around.right && text.top >= around.top && text.bottom <= around.bottom, under: [...document.querySelectorAll(".marks .mark")].filter((e) => meet(box(e))).map((e) => e.getAttribute("aria-label")) };
        });
        await expect.poll(readable).toEqual({ free: true, inside: true, under: [] });
        await page.getByRole("button", { name: "Przesuń", exact: true }).click();
        await expect.poll(readable).toEqual({ free: true, inside: true, under: [] });
        await page.keyboard.press("Escape");
      }
    }
  });
});
