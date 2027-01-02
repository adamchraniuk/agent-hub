import { expect, type Locator, type Page, test } from "@playwright/test";
import { designGarden, panel } from "./garden";
import { framing, HOST, ownState } from "./setup";

const PLOT = "326201_1.2010.9/36";
const failed = (page: Page) => page.getByTestId("rules-state");
const field = (page: Page, name: string) => page.getByTestId("inspector").getByLabel(name);
const number = async (input: Locator) => Number(await input.inputValue());

async function garden(page: Page) {
  await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
  await page.getByRole("tab", { name: "Zamierzenie" }).click();
  await designGarden(page);
}
const element = (page: Page, name: string) => page.locator(".drawing .garden", { has: page.locator("title", { hasText: name }) });

test.describe(() => {
  test.use({ storageState: ownState(13) });
  test("an element is reached, moved, turned and removed with the keyboard, and each step goes back and forward", async ({ page }) => {
    await garden(page);
    const tree = element(page, "Świdośliwa");
    await page.locator(".drawing .garden").first().focus();
    for (let i = 0; i < 12 && !(await tree.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(tree).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("inspector")).toBeVisible();
    await expect(tree).toBeFocused();
    const [x, y, turned] = [await number(field(page, "Położenie X")), await number(field(page, "Położenie Y")), await number(field(page, "Obrót"))];
    const near = (name: string, value: number) => expect.poll(() => number(field(page, name))).toBeCloseTo(value, 1);

    await page.keyboard.press("ArrowRight");
    await near("Położenie X", x + 0.5);
    await page.keyboard.press("Shift+ArrowUp");
    await near("Położenie Y", y + 0.1);
    await page.keyboard.press("r");
    await near("Obrót", turned + 5);
    await page.keyboard.press("ControlOrMeta+z");
    await near("Obrót", turned);
    await page.keyboard.press("ControlOrMeta+z");
    await near("Położenie Y", y);
    await near("Położenie X", x + 0.5);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await near("Położenie Y", y + 0.1);
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await near("Położenie X", x);
    await expect(page.getByRole("button", { name: "Cofnij", exact: true })).toBeDisabled();

    await tree.focus();
    await page.keyboard.press("Delete");
    await expect(tree).toHaveCount(0);
    await expect(page.getByTestId("inspector")).toHaveCount(0);
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/project") && r.request().method() === "PUT");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(tree).toHaveCount(1);
    expect((await saved).status()).toBe(200);
    await page.reload();
    await page.getByRole("tab", { name: "Projekt" }).click();
    await expect(tree).toHaveCount(1);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(14) });
  test("a drag that breaks a rule is marked at its place, and one undo takes the whole drag back", async ({ page }) => {
    await garden(page);
    await expect(failed(page)).not.toHaveText(/Naruszone/);
    const tree = element(page, "Świdośliwa");
    const outline = await tree.locator(".ground").getAttribute("points");
    const from = (await tree.locator(".ground").boundingBox())!;
    const to = (await element(page, "Altana").locator(".ground").boundingBox())!;
    const [fx, fy, tx, ty] = [from.x + from.width * 0.75, from.y + from.height * 0.75, to.x + to.width / 2, to.y + to.height / 2];
    await page.mouse.move(fx, fy);
    await page.mouse.down();
    await page.mouse.move(tx, ty, { steps: 8 });
    await page.mouse.up();
    await expect(failed(page)).toHaveText("Naruszone: 1");
    const bubble = page.getByTestId("bubble");
    await expect(bubble).toContainText("Świdośliwa");
    const mark = (await page.locator(".mark.fail").boundingBox())!;
    expect(Math.hypot(mark.x + mark.width / 2 - tx, mark.y + mark.height / 2 - ty)).toBeLessThan(60);
    await page.screenshot({ path: "test-results/40-mark.png" });
    await bubble.getByRole("button", { name: "Cofnij ruch" }).click();
    await expect(failed(page)).not.toHaveText(/Naruszone/);
    await expect(page.locator(".mark.fail")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Cofnij", exact: true })).toBeDisabled();
    await expect(tree.locator(".ground")).toHaveAttribute("points", outline!);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(15) });
  test("variants stand side by side with their figures, and one of them is worked on", async ({ page }) => {
    await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
    await page.getByRole("tab", { name: "Zamierzenie" }).click();
    await page.getByRole("radio", { name: /Ogród/ }).click();
    await page.getByRole("button", { name: "Zaprojektuj dwa warianty ogrodu" }).click();
    const compare = page.getByTestId("compare");
    await expect(compare.getByRole("img", { name: /^Rzut: / })).toHaveCount(2);
    for (const name of ["Wypoczynek", "Naturalny ogród"]) {
      const variant = compare.getByRole("region", { name });
      await expect(variant.getByRole("definition").first()).toHaveText(/\d m²/);
      await expect(variant).toContainText("Naruszone reguły");
    }
    await expect(page.getByLabel("Opisz zmianę słowami")).toHaveCount(0);
    await compare.getByRole("region", { name: "Naturalny ogród" }).getByRole("button", { name: "Pracuj na tym wariancie" }).click();
    await expect(compare).toHaveCount(0);
    await expect(page.locator(".design-bar").getByRole("button", { name: "Naturalny ogród" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Porównaj" }).click();
    await expect(compare).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(compare).toHaveCount(0);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(16) });
  test("the look follows the system until somebody chooses it, and the choice stays", async ({ page }) => {
    const paper = () => page.locator(".workspace").evaluate((e) => getComputedStyle(e).backgroundColor);
    const luminance = async () => (await paper()).match(/[\d.]+/g)!.slice(0, 3).reduce((sum, v) => sum + Number(v), 0);
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
    await expect(page.getByTestId("area")).toBeVisible();
    const light = await luminance();
    await page.emulateMedia({ colorScheme: "dark" });
    expect(await luminance()).toBeLessThan(light);
    const dark = await luminance();
    await page.locator(".top summary").click();
    await page.getByRole("button", { name: "Jasny" }).click();
    await expect.poll(luminance).toBe(light);
    await page.reload();
    await expect(page.getByTestId("area")).toBeVisible();
    expect(await luminance()).toBe(light);
    await page.emulateMedia({ colorScheme: "light" });
    await page.locator(".top summary").click();
    await page.getByRole("button", { name: "Ciemny" }).click();
    await expect.poll(luminance).toBe(dark);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(17) });
  test("in the hub's frame the design has no second message field, and its layout follows the frame", async ({ page, baseURL }) => {
    await garden(page);
    await expect(page.getByLabel("Opisz zmianę słowami")).toBeVisible();
    await page.goto(HOST + framing(`${baseURL}/?embed=1&parcel=${encodeURIComponent(PLOT)}`));
    const editor = page.frameLocator("iframe");
    await expect(editor.getByRole("tab", { name: "Projekt" })).toHaveAttribute("aria-selected", "true");
    await expect(editor.getByLabel("Opisz zmianę słowami")).toHaveCount(0);
    await expect(editor.getByRole("button", { name: "Inna działka" })).toHaveCount(0);
    await expect(editor.locator(".top")).toHaveCount(0);
    await panel(editor, "Elementy");
    const details = editor.getByRole("complementary", { name: "Szczegóły" });
    const drawing = editor.getByTestId("drawing");
    const [d, p] = [(await drawing.boundingBox())!, (await details.boundingBox())!];
    expect(d.x + d.width).toBeLessThanOrEqual(p.x + 1);
    await page.locator("iframe").evaluate((f) => { f.style.width = "420px"; });
    await expect.poll(async () => { const [a, b] = [(await drawing.boundingBox())!, (await details.boundingBox())!]; return a.y + a.height <= b.y + 1 && b.width > 400; }).toBe(true);
    expect(await page.frames()[1]!.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.evaluate(() => (window as unknown as { tell: (busy: boolean, version: string) => void }).tell(true, "1"));
    await expect(editor.getByRole("status")).toHaveCount(1);
    await expect(editor.locator("#step")).toHaveAttribute("aria-busy", "true");
    await expect(editor.locator(".tools").getByRole("button", { name: "Dodaj", exact: true })).toBeDisabled();
  });
});
