import { expect, type Page, test } from "@playwright/test";
import { designGarden } from "./garden";
import { framing, HOST, ownState } from "./setup";

const PLOT = "326201_1.2010.9/36";
type Hub = { heard: { type: string; variant?: number }[]; tell: (busy: boolean, version: string) => void };
const heard = (page: Page, type: string) => page.evaluate((type) => (window as unknown as Hub).heard.filter((one) => one.type === type), type);
const inHub = (page: Page, baseURL: string, more = "") => page.goto(HOST + framing(`${baseURL}/?embed=1&parcel=${encodeURIComponent(PLOT)}${more}`));
const variants = (page: Page) => page.frameLocator("iframe").getByRole("group", { name: "Wariant" }).getByRole("button");

async function garden(page: Page) {
  await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
  await page.getByRole("tab", { name: "Zamierzenie" }).click();
  await designGarden(page);
}

test.describe(() => {
  test.use({ storageState: ownState(31) });
  test("the hub's variant opens once, in the step with the design, and the next messages of the hub leave the person's choice", async ({ page, baseURL }) => {
    await garden(page);
    await inHub(page, baseURL!, "&variant=1");
    await expect(variants(page).nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(page.frameLocator("iframe").getByRole("tab", { name: "Projekt" })).toHaveAttribute("aria-selected", "true");
    await expect.poll(() => heard(page, "open")).not.toEqual([]);
    expect((await heard(page, "open")).every(({ variant }) => variant === 1)).toBe(true);

    await variants(page).first().click();
    const loaded = page.waitForResponse((r) => r.url().includes("/api/parcel?"));
    await page.evaluate(() => (window as unknown as Hub).tell(false, "2"));
    await loaded;
    await page.waitForTimeout(300);
    await expect(variants(page).first()).toHaveAttribute("aria-pressed", "true");
    expect((await heard(page, "open")).at(-1)!.variant).toBe(0);

    await inHub(page, baseURL!, "&variant=2");
    await expect(variants(page).first()).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe(() => {
  test.use({ storageState: ownState(32) });
  test("the hub hears of a change when the server has saved it, and not of a refused one", async ({ page, baseURL }) => {
    await garden(page);
    await inHub(page, baseURL!);
    const editor = page.frameLocator("iframe");
    await editor.getByRole("button", { name: "Elementy" }).click();
    await editor.locator(".parts button").first().click();
    expect(await heard(page, "changed")).toEqual([]);
    let status = 503;
    await page.route("**/api/project", (route) => (status ? route.fulfill({ status, json: { error: "Baza nie odpowiada." } }) : route.continue()));
    await editor.getByLabel("Położenie X").fill("3");
    await expect(editor.getByRole("alert").filter({ hasText: "nie są zapisane" })).toBeVisible();
    expect(await heard(page, "changed")).toEqual([]);
    status = 0;
    await editor.getByRole("button", { name: "Zapisz teraz" }).click();
    await expect.poll(() => heard(page, "changed")).toEqual([{ type: "changed" }]);

    status = 412;
    await editor.getByLabel("Położenie X").fill("4");
    await expect(editor.getByText("Baza nie odpowiada.")).toBeVisible();
    expect(await heard(page, "changed")).toHaveLength(1);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(33) });
  test("work of the agent that is saved is a change too", async ({ page, baseURL }) => {
    await inHub(page, baseURL!);
    const editor = page.frameLocator("iframe");
    await editor.getByRole("tab", { name: "Plan" }).click();
    await editor.getByRole("button", { name: /Odczytaj uchwałę|Odczytaj ponownie/ }).click();
    await expect.poll(() => heard(page, "changed")).toHaveLength(1);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(34) });
  test("without an answer of the hub nothing is said about changes", async ({ page, baseURL }) => {
    await page.addInitScript(() => { if (window.parent === window) Object.defineProperty(window, "tell", { value: () => {}, writable: false }); });
    await inHub(page, baseURL!);
    const editor = page.frameLocator("iframe");
    await expect.poll(() => heard(page, "ready")).toHaveLength(1);
    await editor.getByRole("tab", { name: "Zamierzenie" }).click();
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/project"));
    await editor.getByLabel("Wymagania własnymi słowami").fill("Spokojny ogród");
    expect((await saved).status()).toBe(200);
    await page.waitForTimeout(300);
    expect(await heard(page, "changed")).toEqual([]);
    expect(await heard(page, "open")).toEqual([]);
  });
});
