import { expect, type Locator, type Page, test } from "@playwright/test";
import { designGarden, panel } from "./garden";
import { framing, HOST, ownState } from "./setup";

const PLOT = "326201_1.2010.9/36";
const menu = (page: Page) => page.getByTestId("plan-menu");
const element = (page: Page, name: string) => page.locator(".drawing .garden", { has: page.locator("title", { hasText: name }) });
const middle = async (what: Locator) => { const b = (await what.boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
/** A place on the drawing, in parts of its width and height. */
const place = async (page: Page, u: number, v: number) => { const b = (await page.getByTestId("drawing").boundingBox())!; return [b.x + b.width * u, b.y + b.height * v] as const; };
async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 6 });
  await page.mouse.up();
}
const saved = (page: Page) => page.waitForResponse((r) => r.url().endsWith("/api/project") && r.request().method() === "PUT" && r.ok());

async function emptyGarden(page: Page) {
  await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
  await page.getByRole("tab", { name: "Projekt" }).click();
  await page.getByRole("button", { name: "Ułóż ogród ręcznie" }).click();
  await expect(page.locator(".arming")).toContainText("Ogród jest pusty");
}

test.describe(() => {
  test.use({ storageState: ownState(23) });
  test("a person lays out a garden without the agent: draws, adds from the menu, copies, pulls a corner and takes it back", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await emptyGarden(page);

    await page.mouse.click(...await place(page, 0.42, 0.45), { button: "right" });
    await expect(menu(page).getByPlaceholder("Szukaj, np. ławka")).toBeFocused();
    await page.screenshot({ path: "test-results/60-menu.png" });
    await menu(page).getByRole("button", { name: /Taras/ }).click();
    await expect(page.locator(".arming")).toContainText("Przeciągnij od rogu do rogu: Taras");
    const [a, b] = [await place(page, 0.42, 0.42), await place(page, 0.52, 0.56)];
    await page.mouse.move(...a);
    await page.mouse.down();
    await page.mouse.move(...b, { steps: 5 });
    await expect(page.getByTestId("ghost")).toContainText(/\d,\d × \d+,\d m/);
    await page.screenshot({ path: "test-results/61-drawing.png" });
    await page.mouse.up();
    const terrace = page.getByTestId("element-terrace-1");
    await expect(terrace).toBeVisible();
    await expect(page.locator(".notice")).toContainText("Dodano: Taras");

    const width = page.getByTestId("inspector").getByLabel("Szerokość");
    const before = Number(await width.inputValue());
    const [x, y] = await middle(page.getByTestId("corner-1"));
    await drag(page, [x, y], [x + 40, y]);
    await expect.poll(async () => Number(await width.inputValue())).toBeGreaterThan(before);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => Number(await width.inputValue())).toBe(before);

    await page.mouse.click(...await middle(terrace), { button: "right" });
    await expect(menu(page)).toContainText("Powiel");
    await page.screenshot({ path: "test-results/62-element-menu.png" });
    await menu(page).getByRole("button", { name: "Dodaj w tym miejscu…" }).click();
    await menu(page).getByRole("button", { name: /^Ławki/ }).click();
    await expect(menu(page).locator("canvas[data-painted]").first()).toBeAttached();
    await page.screenshot({ path: "test-results/63-benches.png" });
    await menu(page).locator("[data-piece]").first().click();
    const bench = page.getByTestId("element-bench-1");
    await expect(bench).toBeVisible();

    await bench.focus();
    await page.keyboard.press("ControlOrMeta+d");
    const second = page.getByTestId("element-bench-2");
    await expect(second).toBeFocused();
    await page.keyboard.press("Delete");
    await expect(second).toHaveCount(0);
    await expect(bench).toBeVisible();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(second).toBeVisible();
    await bench.focus();
    await page.keyboard.press("Shift+F10");
    await menu(page).getByRole("button", { name: "Obróć o 90°" }).press("Enter");
    await expect(menu(page)).toHaveCount(0);
    await expect(bench).toBeFocused();
    await page.mouse.click(...await middle(bench), { button: "right" });
    await menu(page).locator("h3").click();
    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveCount(0);
    await page.mouse.click(...await middle(bench), { button: "right" });
    await menu(page).getByRole("button", { name: /^Kopiuj/ }).click();
    await page.mouse.click(...await place(page, 0.42, 0.7), { button: "right" });
    await menu(page).getByRole("button", { name: /^Wklej/ }).click();
    await expect(page.getByTestId("element-bench-3")).toBeVisible();
    await page.mouse.click(...await middle(page.getByTestId("element-bench-3")), { button: "right" });
    const kept = saved(page);
    await menu(page).getByRole("button", { name: /^Usuń/ }).click();
    await expect(page.getByTestId("element-bench-3")).toHaveCount(0);
    await kept;

    await page.reload();
    await page.getByRole("tab", { name: "Projekt" }).click();
    await expect(terrace).toBeVisible();
    await expect(page.getByTestId("element-bench-2")).toBeVisible();
    await panel(page, "Zmiany");
    await expect(page.locator(".details")).toContainText("Twoje zmiany: 3");
    expect(errors).toEqual([]);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(24) });
  test("the Add button and the keyboard are enough: search, a bed from corner to corner, plants in it", async ({ page }) => {
    await emptyGarden(page);
    const add = page.locator(".tools").getByRole("button", { name: "Dodaj" });
    await add.press("Enter");
    await page.keyboard.type("rabat");
    await expect(menu(page).locator(".choices button").first()).toContainText("Rabata");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("aim")).toBeVisible();
    await page.keyboard.press("Enter");
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowDown");
    await expect(page.getByTestId("ghost")).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("element-bed-1")).toBeVisible();
    const palette = page.getByTestId("palette");
    await palette.getByRole("button", { name: /Szałwia/ }).first().click();
    await palette.getByRole("button", { name: "Posadź w: Rabata" }).click();
    await expect(page.getByTestId("inspector").locator(".counts")).toContainText("Szałwia");

    await add.click();
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveCount(0);
    await expect(page.getByTestId("inspector")).toBeVisible();
    await add.click();
    await add.click();
    await expect(menu(page)).toHaveCount(0);

    await add.click();
    await menu(page).getByPlaceholder("Szukaj, np. ławka").fill("nie ma takiej rzeczy");
    await expect(menu(page).getByRole("status")).toHaveText("Nic nie pasuje. Wpisz inne słowo.");
    await menu(page).getByPlaceholder("Szukaj, np. ławka").fill("bocianie");
    await menu(page).locator("[data-piece=swing-nest]").click();
    await expect(page.locator(".arming")).toContainText("Wskaż miejsce");
    await page.mouse.click(...await place(page, 0.4, 0.4), { button: "right" });
    await expect(page.locator(".arming")).toHaveCount(0);
    await expect(menu(page)).toHaveCount(0);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(25), viewport: { width: 1040, height: 840 } });
  test("in the hub's frame the menu works on a design of the agent, and stays inside the frame", async ({ page, baseURL }) => {
    await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
    await page.getByRole("tab", { name: "Zamierzenie" }).click();
    await designGarden(page);
    await page.goto(HOST + framing(`${baseURL}/?embed=1&parcel=${encodeURIComponent(PLOT)}`));
    const frame = page.frameLocator("iframe");
    await frame.getByRole("tab", { name: "Projekt" }).click();
    const tree = frame.locator(".drawing .garden.tree").first();
    await tree.click({ button: "right" });
    const open = frame.getByTestId("plan-menu");
    await expect(open).toBeVisible();
    const [box, around] = [(await open.boundingBox())!, (await page.locator("iframe").boundingBox())!];
    expect(box.y + box.height).toBeLessThanOrEqual(around.y + around.height);
    expect(box.x + box.width).toBeLessThanOrEqual(around.x + around.width);
    await page.screenshot({ path: "test-results/64-frame.png" });
    const count = await frame.locator(".drawing .garden").count();
    await open.getByRole("button", { name: /^Powiel/ }).click();
    await expect(frame.locator(".drawing .garden")).toHaveCount(count + 1);
    await frame.locator(".drawing .garden.furniture").first().click({ button: "right", force: true });
    await open.getByRole("button", { name: "Zmień model…" }).click();
    await expect(frame.getByTestId("inspector").locator("[data-piece]").first()).toBeVisible();
  });
});
