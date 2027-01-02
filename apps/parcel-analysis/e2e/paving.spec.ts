import { expect, type FrameLocator, type Page, test } from "@playwright/test";
import { framing, HOST, ownState } from "./setup";

const PLOT = "326201_1.2010.9/36";
type Point = [number, number];
type Shape = Record<string, unknown> & { id: string; kind: string; label: string; x: number; y: number; width: number; depth: number; outline?: Point[]; line?: { points: Point[]; width: number; round?: boolean } };
type Saved = { variants: { layout: { elements: Shape[] } }[]; version: string };
const TREE: Shape = { id: "oak", kind: "tree", label: "Dąb", x: 20, y: 12, width: 4, depth: 4, rotation: 0, round: true, height: 6, plants: [{ name: "Dąb", count: 1, spread: 4, height: 6 }] };

const project = async (page: Page) => (await (await page.request.get(`/api/parcel?id=${encodeURIComponent(PLOT)}`)).json() as { project: Saved }).project;
async function put(page: Page, patch: object) {
  expect((await page.request.put("/api/project", { data: { id: PLOT, patch, version: (await project(page)).version } })).status()).toBe(200);
}
const elements = async (page: Page) => (await project(page)).variants[0]!.layout.elements;
const garden = (all: Shape[]) => ({ variants: [{ corrections: 0, edited: false, base: [], layout: { name: "Mój ogród", priority: "", rationale: "", elements: all } }] });

async function open(page: Page) {
  await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
  await page.getByRole("tab", { name: "Projekt" }).click();
  await expect(page.getByTestId("rules-state")).toBeVisible();
}
/** A garden with one tree, or with the given elements. */
async function start(page: Page, all: Shape[] = [TREE], patch: object = {}) {
  await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
  await expect(page.getByTestId("drawing")).toBeVisible();
  await put(page, { skillId: "garden", skillReason: "", ...garden(all), ...patch });
  await open(page);
}
type Where = Page | FrameLocator;
const heading = (page: Where) => page.getByTestId("headline").getByRole("heading");
const mode = (page: Where, name: string) => page.getByTestId("paving-bar").getByRole("button", { name, exact: true });
const draft = (page: Where) => page.locator(".paving-draft .point");
const corner = (page: Where, n: number) => page.getByTestId(`paving-corner-${n}`);
const button = (page: Where, name: string) => page.locator(".tools").getByRole("button", { name, exact: true });
/** Places of the plot, in metres, on the screen. */
const onScreen = (page: Page, points: Point[]) => page.getByTestId("drawing").evaluate((svg, points) => {
  const matrix = (svg as unknown as SVGSVGElement).getScreenCTM()!;
  return points.map(([x, y]) => { const p = new DOMPoint(x, -y).matrixTransform(matrix); return [p.x, p.y] as [number, number]; });
}, points);
async function click(page: Page, points: Point[]) {
  for (const point of points) { const [[x, y]] = await onScreen(page, [point]) as [Point]; await page.mouse.move(x, y); await page.mouse.click(x, y); }
}
async function drag(page: Page, from: Point, to: Point) {
  const [a, b] = await onScreen(page, [from, to]) as [Point, Point];
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move(...b, { steps: 6 });
  await page.mouse.up();
}
const saving = (page: Page) => page.waitForResponse((r) => r.url().endsWith("/api/project") && r.request().method() === "PUT" && r.ok());
const number = async (page: Page, id: string) => Number((await page.getByTestId(id).locator("dd").innerText()).replace(/[^\d,]/g, "").replace(",", "."));
const snapping = (page: Page) => page.getByRole("checkbox", { name: "Przyciąganie" });

test.describe(() => {
  test.use({ storageState: ownState(42) });
  test("a surface point by point: closed on the first corner, corrected by its corners, and every step can be taken back", async ({ page }) => {
    await start(page);
    await button(page, "Kostka").click();
    await snapping(page).uncheck();
    await expect(heading(page)).toHaveText("Zmieści się jeszcze 716,9 m² kostki");
    await expect(page.getByTestId("green-limit")).toContainText("70%, plan ogólny");
    await click(page, [[30, 20], [40, 20], [40, 28]]);
    await expect(draft(page)).toHaveCount(3);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(draft(page)).toHaveCount(2);
    await click(page, [[40, 28], [30, 28]]);
    expect(await number(page, "paved")).toBeCloseTo(80, 0);
    await page.screenshot({ path: "test-results/80-draft.png" });
    const saved = saving(page);
    await click(page, [[30, 20]]);
    await saved;
    await expect(mode(page, "Poprawianie")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("paving")).toContainText("Taras");
    await expect(page.locator(".paving-grips .grip")).toHaveCount(4);
    expect(await number(page, "green-left")).toBeCloseTo(2389.8 - 80, 0);

    await drag(page, [40, 28], [44, 30]);
    await expect.poll(async () => (await elements(page)).find((e) => e.id === "terrace-1")!.width).toBeCloseTo(14, 0);
    await page.getByTestId("side-add-0").click();
    await expect(page.locator(".paving-grips .grip")).toHaveCount(5);
    await page.getByRole("button", { name: "Usuń narożnik 2" }).click();
    await expect(page.locator(".paving-grips .grip")).toHaveCount(4);
    for (const _ of [1, 2, 3]) await button(page, "Cofnij").click();
    await expect.poll(async () => (await elements(page)).find((e) => e.id === "terrace-1")!.width).toBeCloseTo(10, 0);
    await button(page, "Cofnij").click();
    await expect.poll(async () => (await elements(page)).map((e) => e.id)).toEqual(["oak"]);
    await button(page, "Ponów").click();
    await expect(page.getByTestId("element-terrace-1")).toBeVisible();

    await page.getByRole("button", { name: "Gotowe" }).click();
    await expect(page.getByTestId("paving-bar")).toHaveCount(0);
    await expect(page.getByTestId("rules-state")).toBeVisible();
  });
});

test.describe(() => {
  test.use({ storageState: ownState(43) });
  test("a path as a line: made wider after the project is opened again, and its bends change", async ({ page }) => {
    await start(page);
    await button(page, "Dodaj").click();
    await page.getByTestId("plan-menu").getByRole("button", { name: /Ścieżka z zakrętami/ }).click();
    await snapping(page).uncheck();
    await click(page, [[30, 20], [44, 20], [44, 32]]);
    await page.screenshot({ path: "test-results/81-path.png" });
    const saved = saving(page);
    await page.getByRole("button", { name: "Zakończ ścieżkę" }).click();
    await saved;
    const path = async () => (await elements(page)).find((e) => e.kind === "path")!;
    expect((await path()).line).toMatchObject({ width: 1.2, round: true });
    expect((await path()).line!.points).toHaveLength(3);
    const before = (await path()).outline!.length;

    await open(page);
    await click(page, [[35, 20]]);
    await expect(page.getByTestId("inspector").getByLabel("Głębokość")).toHaveCount(0);
    await page.getByRole("button", { name: "Popraw kształt" }).click();
    await expect(page.getByTestId("paving-size")).toContainText("szerokość 1,20 m");
    const size = await number(page, "paved");
    await page.getByTestId("paving").getByRole("slider").fill("2.4");
    await expect.poll(async () => (await path()).line!.width).toBe(2.4);
    expect(await number(page, "paved")).toBeGreaterThan(size * 1.9);
    await page.getByRole("button", { name: "Proste zakręty" }).click();
    await expect.poll(async () => (await path()).outline!.length).toBeLessThan(before);
    await page.getByTestId("paving").getByRole("button", { name: "Podjazd" }).click();
    await expect.poll(async () => (await elements(page)).at(-1)!.kind).toBe("drive");
    await page.screenshot({ path: "test-results/82-wider.png" });
  });
});

test.describe(() => {
  test.use({ storageState: ownState(44) });
  test("sides may not cross, corners stop at the boundary, and paving over the limit is marked and still saved", async ({ page }) => {
    await start(page);
    await button(page, "Kostka").click();
    await snapping(page).uncheck();
    await click(page, [[25, 20], [40, 30], [40, 20], [25, 30]]);
    await expect(page.locator(".notice")).toContainText("Boki nie mogą się przecinać");
    await expect(draft(page)).toHaveCount(3);
    await page.keyboard.press("Escape");
    await expect(draft(page)).toHaveCount(0);

    await click(page, [[16, 4], [60, 12], [90, 36], [50, 50]]);
    await expect(heading(page)).toContainText("Za dużo kostki o");
    await expect(page.getByTestId("green-left")).toHaveClass("bad");
    const saved = saving(page);
    await page.getByRole("button", { name: "Zamknij kształt" }).click();
    await saved;
    await expect(heading(page)).toContainText("Za dużo kostki o");
    await page.screenshot({ path: "test-results/83-over.png" });
    const [, drawn] = await elements(page);
    expect(Math.max(...drawn!.outline!.map(([u]) => drawn!.x + u * drawn!.width))).toBeLessThan(79.9);
    await open(page);
    await expect(page.getByTestId("element-terrace-1")).toBeVisible();
    await expect(page.getByTestId("rules-state")).toContainText("Naruszone");
  });
});

test.describe(() => {
  test.use({ storageState: ownState(45) });
  test("the keyboard is enough: a path, its corner moved, one added and removed, and the way out", async ({ page }) => {
    await start(page);
    await button(page, "Kostka").focus();
    await page.keyboard.press("Enter");
    await mode(page, "Ścieżka").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("drawing")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("paving-aim")).toBeVisible();
    await page.keyboard.press("Enter");
    for (let i = 0; i < 14; i++) await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await expect(draft(page)).toHaveCount(3);
    await page.keyboard.press("k");
    await expect(page.getByTestId("element-path-1")).toBeFocused();
    await corner(page, 0).focus();
    const at = async () => { const e = (await elements(page)).at(-1)!; return e.x + e.line!.points[0]![0] * e.width; };
    await expect.poll(async () => (await elements(page)).length).toBe(2);
    const before = await at();
    await page.keyboard.press("Shift+ArrowLeft");
    await expect.poll(at).toBeCloseTo(before - 1, 2);
    await expect(corner(page, 0)).toBeFocused();
    await page.getByTestId("side-add-0").focus();
    await page.keyboard.press("Enter");
    await expect(corner(page, 3)).toBeVisible();
    await expect(corner(page, 1)).toBeFocused();
    await page.keyboard.press("Delete");
    await expect(corner(page, 3)).toHaveCount(0);
    await expect(page.getByTestId("element-path-1")).toBeFocused();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("paving-bar")).toHaveCount(0);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(46), hasTouch: true, viewport: { width: 380, height: 800 } });
  test("on a phone a finger draws and corrects, with a magnifier over it, and two fingers only zoom", async ({ page }) => {
    await start(page);
    await button(page, "Dodaj").click();
    await page.getByTestId("plan-menu").getByRole("button", { name: /Dowolna powierzchnia/ }).click();
    const client = await page.context().newCDPSession(page);
    const touch = (type: string, points: Point[]) => client.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const tap = async (at: Point) => { const [p] = await onScreen(page, [at]) as [Point]; await touch("touchStart", [[p[0] + 12, p[1]]]); await touch("touchMove", [p]); await touch("touchEnd", []); };
    await snapping(page).uncheck();
    const [held] = await onScreen(page, [[30, 20]]) as [Point];
    await touch("touchStart", [held]);
    await expect(page.getByTestId("lens")).toBeVisible();
    await page.screenshot({ path: "test-results/84-lens.png" });
    await touch("touchEnd", []);
    await expect(page.getByTestId("lens")).toHaveCount(0);
    await expect(draft(page)).toHaveCount(1);

    await touch("touchStart", [[150, 300]]);
    await touch("touchStart", [[150, 300], [210, 300]]);
    await touch("touchMove", [[140, 300], [220, 300]]);
    await touch("touchEnd", []);
    await expect(draft(page)).toHaveCount(1);
    await button(page, "Cała działka").click();

    await tap([45, 20]);
    await tap([45, 32]);
    await expect(draft(page)).toHaveCount(3);
    const saved = saving(page);
    await page.getByRole("button", { name: "Zamknij kształt" }).click();
    await saved;
    const [from, to] = await onScreen(page, [[45, 32], [38, 36]]) as [Point, Point];
    await touch("touchStart", [from]);
    await touch("touchMove", [[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]]);
    await touch("touchMove", [to]);
    await expect(page.getByTestId("lens")).toBeVisible();
    await touch("touchEnd", []);
    await expect.poll(async () => (await elements(page)).at(-1)!.depth).toBeCloseTo(16, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(380);
    for (const name of ["Gotowe", "Poprawianie"]) await expect(page.getByTestId("paving-bar").getByRole("button", { name })).toBeInViewport();
  });
});

test.describe(() => {
  test.use({ storageState: ownState(47) });
  test("a reload by the hub keeps the points being drawn, and drops a corner that is held for an older plan", async ({ page, baseURL }) => {
    await start(page);
    await page.goto(HOST + framing(`${baseURL}/?embed=1&parcel=${encodeURIComponent(PLOT)}`));
    const editor = page.frameLocator("iframe");
    const tell = (busy: boolean, version: string) => page.evaluate(([busy, version]) => (window as unknown as { tell: (busy: boolean, version: string) => void }).tell(busy, version), [busy, version] as const);
    const points = (all: Point[]) => editor.getByTestId("drawing").evaluate((svg, all) => { const m = (svg as unknown as SVGSVGElement).getScreenCTM()!; return all.map(([x, y]) => { const p = new DOMPoint(x, -y).matrixTransform(m); return [p.x, p.y] as [number, number]; }); }, all);
    const frame = async () => (await page.locator("iframe").boundingBox())!;
    const press = async (all: Point[]) => { const box = await frame(); for (const point of all) { const [[x, y]] = await points([point]) as [Point]; await page.mouse.move(box.x + x, box.y + y); await page.mouse.down(); await page.mouse.up(); } };
    await editor.locator(".tools").getByRole("button", { name: "Kostka" }).click();
    await editor.getByRole("checkbox", { name: "Przyciąganie" }).uncheck();
    await press([[30, 20], [40, 20], [40, 28]]);
    await expect(draft(editor)).toHaveCount(3);
    await put(page, garden([TREE, { id: "shed", kind: "shed", label: "Domek", x: 50, y: 30, width: 2, depth: 2, rotation: 0, height: 2.2 }]));
    await tell(false, "2");
    await expect(editor.getByTestId("element-shed")).toBeVisible();
    await expect(draft(editor)).toHaveCount(3);
    const saved = saving(page);
    await editor.getByRole("button", { name: "Zamknij kształt" }).click();
    await saved;
    expect((await elements(page)).map((e) => e.id)).toEqual(["oak", "shed", "terrace-1"]);

    const box = await frame();
    const [from, to] = await points([[40, 28], [44, 32]]) as [Point, Point];
    await page.mouse.move(box.x + from[0], box.y + from[1]);
    await page.mouse.down();
    await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 4 });
    const moved = (await elements(page)).map((e) => (e.id === "terrace-1" ? { ...e, x: e.x - 3 } : e));
    await put(page, garden(moved));
    await tell(false, "3");
    await expect(editor.locator("#step")).not.toHaveAttribute("aria-busy", "true");
    await page.waitForTimeout(400);
    await page.mouse.up();
    await page.waitForTimeout(600);
    expect((await elements(page)).at(-1)).toEqual(moved.at(-1)!);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(48) });
  test("without a known limit the area is shown and the limit is called unknown; an old project opens and its rectangle can be corrected", async ({ page }) => {
    const none = { maxCoverage: null, maxFloorAreaRatio: null, minGreen: null, maxHeight: null, parkingPerDwelling: null, parkingPer1000: null };
    const terrace = { id: "old", kind: "terrace", label: "Stary taras", x: 40, y: 25, width: 8, depth: 5, rotation: 0 };
    await start(page, [TREE, terrace], { zoning: { origin: "manual", quotes: [], conditions: [], allowedBuildings: [], values: none, confirmed: true } });
    await page.getByTestId("element-old").click();
    await page.getByRole("button", { name: "Popraw kształt" }).click();
    await expect(heading(page)).toHaveText("Kostka zajmuje 40,0 m²");
    await expect(page.getByTestId("green-limit")).toContainText("limit nie jest znany");
    expect((await elements(page)).at(-1)).toEqual(terrace);
    await snapping(page).uncheck();
    await drag(page, [44, 27.5], [46, 29.5]);
    await expect.poll(async () => (await elements(page)).at(-1)!.outline?.length).toBe(4);
    await expect(heading(page)).not.toHaveText("Kostka zajmuje 40,0 m²");
  });
});

test.describe(() => {
  test.use({ storageState: ownState(49) });
  test("a path that the agent draws again loses its width and bends: the app says so, and one undo brings the whole path back", async ({ page }) => {
    const ring: Point[] = [[30, 20], [44, 20], [44, 21.2], [30, 21.2]];
    const road: Shape = { id: "path", kind: "path", label: "Alejka", x: 37, y: 20.6, width: 14, depth: 1.2, rotation: 0, outline: ring.map(([x, y]) => [(x - 37) / 14, (y - 20.6) / 1.2]), line: { points: [[-0.5, 0], [0.5, 0]], width: 1.2, round: true } };
    await start(page, [TREE, road]);
    await put(page, { variants: [{ ...garden([TREE, road]).variants[0], base: [TREE, road] }] });
    await open(page);
    const words = page.getByLabel("Opisz zmianę słowami");
    await words.fill("Poszerz alejkę");
    await words.press("Enter");
    const told = page.getByRole("alert").filter({ hasText: "bez szerokości i zakrętów" });
    await expect(told).toContainText("Alejka", { timeout: 30_000 });
    await expect(told).toContainText("„Cofnij” przywraca wszystko sprzed tej poprawki.");
    expect((await elements(page)).find((e) => e.id === "path")!.line).toBeUndefined();
    await page.screenshot({ path: "test-results/85-flattened.png" });
    const saved = saving(page);
    await button(page, "Cofnij").click();
    await saved;
    await expect(told).toHaveCount(0);
    expect(await elements(page)).toEqual([TREE, road]);
    await page.getByTestId("element-path").click();
    await page.getByRole("button", { name: "Popraw kształt" }).click();
    await expect(page.getByTestId("paving-size")).toContainText("szerokość 1,20 m");
  });
});

for (const [touch, n] of [[false, 50], [true, 51]] as const) test.describe(() => {
  test.use({ storageState: ownState(n), hasTouch: touch, isMobile: touch });
  test(`the toolbar stays in one row, and every button has its name${touch ? ", with a finger too" : ""}`, async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 700 });
    await start(page);
    for (const language of ["pl", "en"]) {
      await context.addCookies([{ name: "agent-hub.language", value: language, domain: "127.0.0.1", path: "/" }]);
      await page.reload();
      await page.getByRole("tab", { name: language === "pl" ? "Projekt" : "Design" }).click();
      for (const width of [981, 1000, 1060, 1061, 1100, 1240, 1241, 1280]) {
        await page.setViewportSize({ width, height: 700 });
        const all = await page.locator(".tools").locator("button, summary").evaluateAll((list) => list.filter((e) => e.checkVisibility()).map((e) => {
          const { y, width, height, right } = e.getBoundingClientRect();
          return { name: e.getAttribute("aria-label") ?? e.textContent, titled: e.hasAttribute("title") || e.hasAttribute("aria-label"), y: Math.round(y), width, height, right };
        }));
        expect(all.length).toBeGreaterThan(10);
        expect([language, width, new Set(all.map((b) => b.y)).size]).toEqual([language, width, 1]);
        expect(all.filter((b) => !b.name || !b.titled || b.right > width || (touch && Math.min(b.width, b.height) < 44))).toEqual([]);
      }
    }
  });
});
