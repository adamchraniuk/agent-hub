import { expect, type Page, test } from "@playwright/test";
import { openDatabase } from "database";
import { ADMIN_STATES, DATABASE_URL, ownState } from "./setup";

const PLOT = "206101_1.0013.366/46";
test.use({ storageState: ADMIN_STATES[0] });

/** Tests of other files use the same list at the same time, so each test here has Species of its own and puts them back. */
async function putBack(id: string, latin?: string) {
  const db = openDatabase({ schema: "parcel", migrations: [], url: DATABASE_URL });
  await db.run("UPDATE species s SET name_pl = f.name_pl, name_en = f.name_en, spread = f.spread, look = f.look, leaf_colour = f.leaf_colour, hidden = false, changed_by = NULL, changed_at = NULL FROM species o, jsonb_populate_record(NULL::species, o.starter) f WHERE o.id = s.id AND s.id = $1", [id]);
  if (latin) await db.run("DELETE FROM species WHERE latin = $1", [latin]);
  await db.close();
}
const openSpecies = async (page: Page, name: string) => {
  await page.goto("/species");
  await page.getByRole("searchbox", { name: "Szukaj gatunku" }).fill(name);
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("heading", { name })).toBeFocused();
};
const preview = (page: Page) => page.getByRole("complementary", { name: "Podgląd 3D" });
async function garden(page: Page) {
  await page.goto(`/?parcel=${encodeURIComponent(PLOT)}`);
  await page.getByRole("tab", { name: "Zamierzenie" }).click();
  await page.getByRole("radio", { name: /Ogród/ }).check();
  await page.getByRole("button", { name: "Zaprojektuj dwa warianty ogrodu" }).click();
  await expect(page.getByTestId("garden-list")).toBeVisible();
}

test("a user who opens the screen of species is led to the plots", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: ownState(9) })).newPage();
  await page.goto("/species");
  await expect(page).toHaveURL("/");
});

test("an admin corrects a species with a preview before saving, and a user sees it in the palette", async ({ page, browser }) => {
  try {
    await openSpecies(page, "Hortensja ogrodowa");
    const plant = preview(page).getByRole("img");
    await expect(plant).toHaveAttribute("data-painted", "bloom 20");
    const seen = new Set<string>();
    for (const [name, state] of [["Liście", "leaves"], ["Kwitnienie", "bloom"], ["Jesień", "autumn"], ["Zima", "winter"]] as const) {
      await preview(page).getByRole("button", { name }).click();
      await expect(plant).toHaveAttribute("data-painted", `${state} 20`);
      seen.add((await plant.screenshot({ path: `test-results/30-preview-${state}.png` })).toString("base64"));
    }
    expect(seen.size).toBe(4);
    await preview(page).getByRole("button", { name: "Kwitnienie" }).click();
    await preview(page).getByRole("slider", { name: "Wiek" }).fill("0");
    await expect(plant).toHaveAttribute("data-painted", "bloom 0");
    await preview(page).getByRole("slider", { name: "Wiek" }).fill("20");
    await expect(plant).toHaveAttribute("data-painted", "bloom 20");
    const before = await plant.screenshot();
    await page.getByRole("textbox", { name: "Kolor kwiatów", exact: true }).fill("#cc2222");
    await expect.poll(async () => (await plant.screenshot()).equals(before)).toBe(false);

    await page.getByLabel("Nazwa łacińska").fill("");
    await page.getByLabel("Szerokość dorosłej (m)").fill("");
    await page.getByRole("button", { name: "Zapisz" }).click();
    await expect(page.getByLabel("Nazwa łacińska")).toBeFocused();
    await expect(page.getByLabel("Nazwa łacińska")).toHaveAccessibleDescription("Podaj nazwę łacińską.");
    await page.screenshot({ path: "test-results/31-missing.png" });
    await page.getByLabel("Nazwa łacińska").fill("Betula pendula");
    await page.getByLabel("Szerokość dorosłej (m)").fill("0.9");
    await page.getByRole("button", { name: "Zapisz" }).click();
    await expect(page.getByLabel("Nazwa łacińska")).toHaveAccessibleDescription(/Brzoza brodawkowata/);
    await page.getByLabel("Nazwa łacińska").fill("Hydrangea macrophylla");
    await page.getByRole("button", { name: "Zapisz" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Zapisano." })).toBeVisible();
    await expect(page.getByText(/Ostatnia zmiana: Ewa/)).toBeVisible();
    await page.screenshot({ path: "test-results/32-form.png", fullPage: true });

    const user = await (await browser.newContext({ storageState: ownState(9) })).newPage();
    await garden(user);
    await expect(user.getByTestId("palette").getByRole("button", { name: /Hortensja ogrodowa 0,9 × / })).toBeVisible();

    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Przywróć startowe" }).click();
    await expect(page.getByText("Przywrócono ustawienia startowe.")).toBeVisible();
    await expect(page.getByLabel("Szerokość dorosłej (m)")).not.toHaveValue("0.9");
  } finally { await putBack("hydrangea"); }
});

test("a new species comes to the palette, and hiding it takes it from the hand of somebody who was about to plant it", async ({ page, browser }) => {
  const latin = "Acer pseudoplatanus";
  try {
    await page.goto("/species");
    await page.getByRole("button", { name: "Dodaj gatunek" }).click();
    await expect(preview(page)).toContainText("Podgląd pojawi się");
    await page.getByLabel("Nazwa polska").fill("Klon jawor");
    await page.getByLabel("Nazwa angielska").fill("Sycamore");
    await page.getByLabel("Nazwa łacińska").fill(latin);
    await page.getByLabel("Rodzaj").selectOption("tree");
    await page.getByLabel("Szerokość dorosłej (m)").fill("5");
    await page.getByLabel("Wysokość dorosłej (m)").fill("9");
    await page.getByRole("checkbox", { name: "Słońce" }).check();
    await page.getByRole("textbox", { name: "Kolor liści", exact: true }).fill("#4f7f3f");
    await page.getByLabel("Kształt").selectOption({ index: 1 });
    await page.getByRole("button", { name: "Zapisz" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Zapisano." })).toBeVisible();

    const user = await (await browser.newContext({ storageState: ownState(10) })).newPage();
    await garden(user);
    const tile = user.getByTestId("palette").getByRole("button", { name: /Klon jawor/ });
    await tile.click();
    await expect(user.locator(".arming")).toContainText("Klon jawor");
    await page.getByRole("button", { name: "Ukryj", exact: true }).click();
    await expect(page.getByText(/Nikt go już nie wybierze/)).toBeVisible();
    await expect(user.locator(".notice")).toContainText("Administrator właśnie ukrył gatunek „Klon jawor”");
    await expect(user.locator(".arming")).toHaveCount(0);
    await expect(tile).toHaveCount(0);
  } finally { await putBack("", latin); }
});

test("an admin chooses the kind of leaves from a list, and the preview and the saved species follow", async ({ page }) => {
  try {
    await openSpecies(page, "Pięciornik krzewiasty");
    const plant = preview(page).getByRole("img");
    await expect(plant).toHaveAttribute("data-painted", "bloom 20");
    const before = await plant.screenshot();
    const leaves = page.getByLabel("Kształt liści");
    await expect(leaves).toHaveValue("fingers");
    await leaves.selectOption({ label: "Jak u róży" });
    await expect.poll(async () => (await plant.screenshot()).equals(before)).toBe(false);
    await page.getByRole("button", { name: "Zapisz" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Zapisano." })).toBeVisible();
    await openSpecies(page, "Pięciornik krzewiasty");
    await expect(leaves).toHaveValue("rose");
  } finally { await putBack("cinquefoil"); }
});

test("of two admins the second hears about the newer version and decides what to do with it", async ({ page, browser }) => {
  try {
    const other = await (await browser.newContext({ storageState: ADMIN_STATES[1] })).newPage();
    for (const p of [page, other]) await openSpecies(p, "Bukszpan wieczniezielony");
    const width = (p: Page) => p.getByLabel("Szerokość dorosłej (m)");
    for (const p of [page, other]) await p.getByLabel("Kształt").selectOption({ index: 2 });
    await width(page).fill("0.7");
    await page.getByRole("button", { name: "Zapisz" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Zapisano." })).toBeVisible();
    await width(other).fill("0.8");
    await other.getByRole("button", { name: "Zapisz" }).click();
    await expect(other.getByRole("alert").filter({ hasText: "nowszą zmianę" })).toContainText("Ewa");
    await expect(width(other)).toHaveValue("0.8");
    await other.screenshot({ path: "test-results/33-conflict.png" });
    await other.getByRole("button", { name: "Zapisz moją zamiast niej" }).click();
    await expect(other.getByRole("status").filter({ hasText: "Zapisano." })).toBeVisible();
    await width(page).fill("0.6");
    await page.getByRole("button", { name: "Zapisz" }).click();
    await page.getByRole("button", { name: "Wczytaj nowszą wersję" }).click();
    await expect(width(page)).toHaveValue("0.8");
  } finally { await putBack("boxwood"); }
});

test("the gallery draws every species with one WebGL context, and works by keyboard", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = { contexts: 0, broken: [] as string[] };
    Object.assign(window, { seen });
    document.addEventListener("securitypolicyviolation", (e) => seen.broken.push(e.violatedDirective));
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      if (/webgl/.test(kind)) seen.contexts++;
      return (real as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof real;
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/species?view=gallery");
  const cards = page.getByTestId("gallery").getByRole("listitem");
  const painted = (what: string) => page.getByTestId("gallery").locator(`canvas[data-painted="${what}"]`);
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThanOrEqual(45);
  const all = async (what: string) => expect.poll(async () => (await painted(what).count()) === (await cards.count())).toBe(true);
  await all("bloom 20");
  await page.screenshot({ path: "test-results/34-gallery-bloom.png", fullPage: true });
  const tools = page.getByRole("group", { name: "Pora roku i wiek" });
  for (const [name, state] of [["Liście", "leaves"], ["Jesień", "autumn"], ["Zima", "winter"]] as const) {
    await tools.getByRole("button", { name }).click();
    await all(`${state} 20`);
    await page.screenshot({ path: `test-results/34-gallery-${state}.png`, fullPage: true });
  }
  await tools.getByRole("button", { name: "Liście" }).click();
  await tools.getByRole("slider", { name: "Wiek" }).focus();
  await page.keyboard.press("Home");
  await all("leaves 0");
  await page.screenshot({ path: "test-results/35-gallery-young.png" });

  await page.keyboard.press("Tab");
  await expect(cards.first().getByRole("button")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("form")).toBeVisible();
  await expect(preview(page).getByRole("img")).toHaveAttribute("data-painted", "leaves 0");
  await page.getByRole("button", { name: /Wszystkie gatunki/ }).press("Enter");
  await expect(cards.first().getByRole("button")).toBeFocused();
  await all("leaves 0");
  await page.setViewportSize({ width: 390, height: 844 });
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await sideways()).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/38-phone-gallery.png" });
  await cards.first().getByRole("button").click();
  await expect(preview(page).getByRole("img")).toHaveAttribute("data-painted", "leaves 0");
  expect(await sideways()).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/39-phone-form.png" });
  expect(await page.evaluate(() => (window as unknown as { seen: object }).seen)).toEqual({ contexts: 1, broken: [] });
  expect(errors).toEqual([]);
});

test.describe(() => {
  test.use({ locale: "en-US" });
  test("the screen is in English, and a free photo is chosen with its author and licence", async ({ page }) => {
    const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    await page.route("https://upload.wikimedia.org/**", (r) => r.fulfill({ contentType: "image/png", body: pixel }));
    await page.route("**/api/species/photos?*", (r) => r.fulfill({ json: { photos: [1, 2].map((n) => ({ url: `https://upload.wikimedia.org/${n}.jpg`, author: `Ann ${n}`, license: "CC BY-SA 4.0", page: `https://commons.wikimedia.org/wiki/File:${n}.jpg`, ofVariety: true })) } }));
    const polish = async () => (await page.locator("body").evaluate((root) => {
      const out: string[] = [];
      const walk = (e: Element) => {
        if (e.matches("[lang=pl], script, style")) return;
        for (const name of ["aria-label", "placeholder", "title"]) out.push(e.getAttribute(name) ?? "");
        for (const n of e.childNodes) { if (n.nodeType === Node.TEXT_NODE) out.push(n.textContent!); if (n instanceof Element) walk(n); }
      };
      walk(root);
      return out;
    })).filter((t) => /[ąćęłńóśźż]|\b(?:nie|jest|oraz|brak|dla|gatunek|gatunki|zapisz)\b/i.test(t.replace("Język / Language", "")));
    await page.goto("/species");
    await expect(page.getByRole("heading", { name: "Plant species" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Silver birch", exact: true })).toBeVisible();
    expect(await polish()).toEqual([]);
    await page.screenshot({ path: "test-results/36-list-en.png" });
    await page.getByRole("button", { name: "Silver birch", exact: true }).click();
    await page.getByRole("button", { name: "Choose another photo" }).click();
    await page.getByRole("button", { name: /Photo 2, author: Ann 2/ }).click();
    await expect(page.locator(".species-photo")).toContainText("Ann 2, CC BY-SA 4.0");
    expect(await polish()).toEqual([]);
    await expect(preview(page).or(page.getByRole("complementary", { name: "3D preview" })).getByRole("img")).toHaveAttribute("data-painted", /./);
    await page.screenshot({ path: "test-results/37-form-en.png", fullPage: true });
    page.once("dialog", (d) => void d.dismiss());
    await page.getByRole("button", { name: /All species/ }).click();
    await expect(page.getByRole("form")).toBeVisible();
  });
});

test.describe(() => {
  test.use({ storageState: ownState(9) });
  test("photos of more than 50 species are asked for in parts that the server takes", async ({ page }) => {
    await page.route(/\/api\/(state|species)$/, async (route) => {
      const response = await route.fetch();
      const state = (await response.json()) as { species: { id: string; name: { pl: string; en: string } }[] };
      const more = Array.from({ length: 60 }, (_, i) => ({ ...state.species[0]!, id: `more-${i}`, name: { pl: `Roślina ${i}`, en: `Plant ${i}` } }));
      await route.fulfill({ response, json: { ...state, species: [...state.species, ...more] } });
    });
    const asked: { names: number; status: number }[] = [];
    page.on("response", (r) => { if (r.url().endsWith("/api/plant-pictures")) asked.push({ names: (r.request().postDataJSON() as { names: string[] }).names.length, status: r.status() }); });
    await garden(page);
    await expect.poll(() => asked.filter((a) => a.names >= 5).reduce((sum, a) => sum + a.names, 0)).toBeGreaterThanOrEqual(100);
    expect(asked.every((a) => a.names <= 50 && a.status === 200)).toBe(true);
  });
});
