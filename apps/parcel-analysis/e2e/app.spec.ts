import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { designGarden, download, panel, workOn } from "./garden";
import { framing, HOST, host, ownState } from "./setup";

const RECT = "206101_1.0013.366/46";
const NARROW = "206101_1.0002.506/19";
const SERVICE = "206101_1.0018.71/6";
const NO_PLAN = "206101_1.0014.1670/15";

const noTiles = (page: Page) => page.route(/geoportal\.gov\.pl|gugik\.gov\.pl|openstreetmap\.org/, (route) => route.abort());
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
});
test.afterEach(() => expect(errors).toEqual([]));

const tab = (page: Page, name: string) => page.getByRole("tab", { name }).click();
async function open(page: Page, id: string, area: string) {
  await page.goto(`/?parcel=${encodeURIComponent(id)}`);
  await expect(page.getByTestId("area")).toHaveText(area);
}
async function generate(page: Page) {
  await tab(page, "Plan");
  await page.getByRole("button", { name: /Odczytaj uchwałę|Odczytaj ponownie/ }).click();
  await page.getByRole("button", { name: "Zatwierdź parametry" }).click();
  await expect(page.getByRole("tab", { name: "Zamierzenie" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Ułóż dwa warianty" }).click();
  await workOn(page);
  await panel(page, "Reguły");
  await expect(page.getByRole("heading", { name: "Spełnia sprawdzone reguły" })).toBeVisible();
}

// Both change the same demo parcel in one database.
test.describe.serial("on the first demo parcel", () => {
  test("from the parcel to a checked layout, an edit, a decision and exports", async ({ page }) => {
    await open(page, RECT, "1911,8 m²");
    await expect(page.getByText("Powierzchnia ewidencyjna")).toBeVisible();
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType("resource").some((r) => r.name.includes("/api/orthophoto") && (r as PerformanceResourceTiming).responseEnd > 0))).toBe(true);
    await page.screenshot({ path: "test-results/1-card.png" });

    await tab(page, "Zamierzenie");
    await expect(page.getByRole("button", { name: "Ułóż dwa warianty" })).toBeDisabled();
    await tab(page, "Plan");
    await page.getByRole("button", { name: "Odczytaj uchwałę" }).click();
    await expect(page.getByTestId("discrepancy").first()).toContainText("plan ogólny 40");
    await expect(page.getByLabel("Powierzchnia zabudowy, maks.")).toHaveValue("30");
    await page.screenshot({ path: "test-results/2-plan.png" });
    await page.getByRole("button", { name: "Zatwierdź parametry" }).click();

    await tab(page, "Zamierzenie");
    await page.getByLabel("Typ zabudowy").fill("bliźniak");
    await page.getByRole("button", { name: "Zaproponuj na podstawie opisu" }).click();
    await expect(page.getByRole("radio", { name: /Zabudowa bliźniacza/ })).toBeChecked();
    await page.screenshot({ path: "test-results/3-intent.png" });
    await page.getByRole("button", { name: "Ułóż dwa warianty" }).click();
    await workOn(page);
    await panel(page, "Reguły");
    await expect(page.getByRole("heading", { name: "Spełnia sprawdzone reguły" })).toBeVisible();
    await page.screenshot({ path: "test-results/4-layout.png" });
    await page.getByRole("button", { name: "Więcej zieleni" }).click();
    await panel(page, "Elementy");
    await expect(page.getByText("Poprawki agenta: 1.")).toBeVisible();
    await page.getByRole("button", { name: "Zamknij panel" }).click();

    const house = page.getByTestId("element-house");
    const box = (await house.boundingBox())!;
    const grab = { x: box.x + box.width / 2, y: box.y + box.height * 0.75 };
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x + 60, grab.y, { steps: 6 });
    await page.mouse.up();
    await panel(page, "Reguły");
    await expect(page.getByTestId("failed").getByTestId("rule-boundary-wall")).toBeVisible();
    await expect(house).toHaveClass(/fail/);
    await page.screenshot({ path: "test-results/5-broken.png" });

    await page.waitForTimeout(400);
    await page.reload();
    await tab(page, "Projekt");
    await page.getByRole("button", { name: "Więcej zieleni" }).click();
    await panel(page, "Elementy");
    await expect(page.getByText("Zmieniony ręcznie.")).toBeVisible();
    await panel(page, "Reguły");
    await expect(page.getByTestId("failed").getByTestId("rule-boundary-wall")).toBeVisible();

    await page.getByLabel("Opisz zmianę słowami").fill("mniejszy taras");
    await page.getByRole("button", { name: "Zmień projekt" }).click();
    await expect(page.getByRole("heading", { name: "Spełnia sprawdzone reguły" })).toBeVisible();

    for (const kind of ["DXF", "PDF"] as const) {
      const file = await download(page, kind);
      const path = `test-results/export.${kind.toLowerCase()}`;
      await file.saveAs(path);
      expect((await readFile(path)).length).toBeGreaterThan(5000);
    }

    await page.getByTestId("rule-waste-missing").getByRole("button", { name: "Dodaj zadanie" }).click();
    const task = page.getByTestId("task");
    await expect(task.getByRole("button", { name: "Zamknij z wynikiem" })).toBeDisabled();
    await task.getByLabel("Wynik").fill("Altana przy podjeździe");
    await task.getByRole("button", { name: "Zamknij z wynikiem" }).click();
    await expect(task).toContainText("Wynik: Altana przy podjeździe");
    await page.getByLabel("Powód").fill("Bliźniak się mieści.");
    await page.getByRole("button", { name: "Zapisz decyzję" }).click();
    await expect(page.getByText("Zapisano: Analizujemy dalej")).toBeVisible();
    await page.screenshot({ path: "test-results/6-decision.png" });
    await tab(page, "Działka");
    await expect(page.getByTestId("findings")).toContainText("Altana przy podjeździe");
  });

  test("plants to buy have pictures, which say whose they are and when they show another variety", async ({ page }) => {
    const photo = { author: "Jan Testowy", license: "CC BY-SA 4.0", page: "https://commons.wikimedia.org/wiki/File:X.jpg" };
    let asked = 0;
    await page.route("**/api/plant-pictures", (route) => {
      const { names } = route.request().postDataJSON() as { names: string[] };
      const [first, second, third] = names as [string, string, string];
      return route.fulfill({ json: asked++ ? { found: { [first]: { ...photo, ofVariety: true }, [second]: { ...photo, ofVariety: false } }, pending: [] } : { found: { [first]: { ...photo, ofVariety: true } }, pending: [second, third] } });
    });
    await page.route("**/api/plant-pictures?name=*", async (route) => route.fulfill({ contentType: "image/jpeg", body: await readFile("fixtures/parcels/206101_1.0002.506-19.jpg") }));
    await open(page, SERVICE, "3574,5 m²");
    await tab(page, "Zamierzenie");
    await designGarden(page);
    await panel(page, "Elementy");
    const rows = page.locator(".plants tbody tr");
    await expect(rows.nth(1).getByRole("button")).toBeVisible({ timeout: 15_000 });
    await expect(rows.nth(2).getByRole("img", { name: "Brak zdjęcia" })).toBeVisible();
    await rows.nth(0).getByRole("button").click();
    await expect(page.getByRole("dialog")).toContainText("Fot. Jan Testowy, CC BY-SA 4.0");
    await expect(page.getByRole("dialog")).not.toContainText("nie tej odmiany");
    await page.getByRole("button", { name: "Zamknij", exact: true }).click();
    await rows.nth(1).getByRole("button").click();
    await expect(page.getByRole("dialog")).toContainText("nie tej odmiany");
  });

  test("a garden is designed without the plan, shows sizes and plants, and the drawing zooms and moves", async ({ page }) => {
    await open(page, RECT, "1911,8 m²");
    await tab(page, "Zamierzenie");
    await designGarden(page);
    await panel(page, "Elementy");
    const list = page.getByTestId("garden-list");
    await expect(list).toContainText("Rośliny do kupienia");
    await expect(list.locator("tbody tr").first()).toContainText("m");
    await expect(page.locator(".plant").first()).toBeVisible();

    const drawing = page.getByTestId("drawing");
    const width = async () => Number((await drawing.getAttribute("viewBox"))!.split(" ")[2]);
    const whole = await width();
    const box = (await drawing.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -300);
    await expect.poll(width).toBeLessThan(whole);
    const zoomed = await width();
    await page.getByRole("button", { name: "Przybliż", exact: true }).click();
    await expect.poll(width).toBeLessThan(zoomed);
    await page.getByRole("button", { name: "Cała działka" }).click();
    await expect.poll(width).toBe(whole);

    const start = await drawing.getAttribute("viewBox");
    await page.mouse.move(box.x + 40, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 160, box.y + box.height / 2 - 60, { steps: 5 });
    await page.mouse.up();
    expect(await drawing.getAttribute("viewBox")).not.toBe(start);
    await page.getByRole("button", { name: "Cała działka" }).click();
    await expect.poll(() => drawing.getAttribute("viewBox")).toBe(start);
    await page.screenshot({ path: "test-results/9-garden.png" });

    const parts = list.locator(".parts li");
    const count = await parts.count();
    await page.getByRole("button", { name: "Zamknij panel" }).click();
    const trampoline = page.locator(".garden", { has: page.locator("title", { hasText: "Trampolina" }) });
    const spot = (await trampoline.boundingBox())!;
    await page.mouse.move(spot.x + spot.width / 2, spot.y + spot.height / 2);
    await page.mouse.down();
    await page.mouse.move(spot.x + spot.width / 2 + 60, spot.y + spot.height / 2 + 30, { steps: 5 });
    await page.mouse.up();
    const edits = page.getByTestId("edits");
    await panel(page, "Zmiany");
    await expect(edits).toContainText(/Trampolina przesunięcie o/);

    await panel(page, "Elementy");
    await page.getByLabel("Opisz zmianę słowami").fill("abc");
    await page.keyboard.press("Backspace");
    await expect(parts).toHaveCount(count);
    await page.getByLabel("Opisz zmianę słowami").fill("");
    await parts.getByRole("button", { name: /Palenisko/ }).click();
    await page.keyboard.press("Backspace");
    await expect(parts).toHaveCount(count - 1);
    await panel(page, "Zmiany");
    await page.getByRole("button", { name: "Cofnij: Palenisko" }).click();
    await panel(page, "Elementy");
    await expect(parts).toHaveCount(count);
    await parts.getByRole("button", { name: /Palenisko/ }).click();
    await page.keyboard.press("Delete");
    await panel(page, "Zmiany");
    await page.screenshot({ path: "test-results/10-edits.png" });
    await page.getByRole("button", { name: "Dopasuj projekt do moich zmian" }).click();
    await expect(edits).toHaveCount(0);
    await panel(page, "Elementy");
    await expect(parts).toHaveCount(count - 1);
    await expect(page.getByText("Ogród dopasowany do zmian z rysunku.")).toBeVisible();

    for (const kind of ["DXF", "PDF"] as const) {
      const file = await download(page, kind);
      const path = `test-results/garden.${kind.toLowerCase()}`;
      await file.saveAs(path);
      expect((await readFile(path)).length).toBeGreaterThan(5000);
    }
  });
});

test("narrow parcel: precise inputs, rotation handle and keyboard-friendly inspector", async ({ page }) => {
  await open(page, NARROW, "1225,6 m²");
  await generate(page);
  await panel(page, "Elementy");
  await page.locator(".parts").getByRole("button", { name: "Dom" }).click();
  const x = page.getByTestId("inspector").getByLabel("Położenie X");
  const placed = await x.inputValue();
  const turned = await page.getByTestId("inspector").getByLabel("Obrót").inputValue();
  await x.fill(String(Number(placed) - 4));
  await expect(page.getByTestId("rules-state")).toHaveText(/Naruszone: \d/);
  await expect(page.getByTestId("mark-house")).toHaveAccessibleName(/^Naruszona reguła: .*Ściana min\. 3 m od granicy/);
  await x.fill(placed);
  await expect(page.getByTestId("rules-state")).not.toHaveText(/Naruszone/);
  const handle = (await page.getByTestId("turn-handle").boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + 160, handle.y + 60, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId("inspector").getByLabel("Obrót")).not.toHaveValue(turned);
  await panel(page, "Reguły");
  await expect(page.getByRole("heading", { name: /Naruszone reguły/ })).toBeVisible();
  await page.screenshot({ path: "test-results/7-narrow.png" });
});

test("service parcel: skills that the zone excludes are off, and the access point is an assumption", async ({ page }) => {
  // The resolution of this plot gives no parking rate, so the reading gets one here.
  await page.route("**/api/zoning", async (route) => {
    const project = await (await route.fetch()).json();
    const rate = { key: "parkingPer1000", value: 25, quote: "handel - 25 miejsc na 1000 m2", page: 1, verified: true };
    project.zoning.quotes = project.zoning.quotes.map((q: { key: string }) => (q.key === rate.key ? rate : q));
    project.zoning.values.parkingPer1000 = rate.value;
    await route.fulfill({ json: project });
  });
  await open(page, SERVICE, "3574,5 m²");
  await tab(page, "Zamierzenie");
  await expect(page.getByRole("radio", { name: /Dom wolnostojący/ })).toBeDisabled();
  await page.getByRole("button", { name: "Wskaż na rysunku" }).click();
  await page.getByTestId("drawing").click({ position: { x: 480, y: 200 } });
  await expect(page.getByText("Miejsce zjazdu to Twoje założenie.")).toBeVisible();
  await page.getByRole("button", { name: "Usuń" }).click();
  await generate(page);
  await page.screenshot({ path: "test-results/8-service.png" });
  await tab(page, "Zamierzenie");
  await page.getByLabel("Typ zabudowy").fill("biuro");
  await tab(page, "Plan");
  await expect(page.getByTestId("rate-review")).toContainText("biuro");
  await page.getByRole("button", { name: "Zatwierdź parametry" }).click();
  await tab(page, "Plan");
  await expect(page.getByRole("button", { name: "Dalej: zamierzenie" })).toBeVisible();
  await expect(page.getByTestId("rate-review")).toBeHidden();
});

test("no local plan: general plan values are assumptions, a missing one stays visible", async ({ page }) => {
  await open(page, NO_PLAN, "1529,3 m²");
  await tab(page, "Plan");
  await page.getByRole("button", { name: "Wczytaj wartości z planu ogólnego" }).click();
  await expect(page.getByLabel("Powierzchnia zabudowy, maks.")).toHaveValue("40");
  await expect(page.getByLabel("Miejsca postojowe na lokal")).toHaveValue("");
  await page.getByLabel("Miejsca postojowe na lokal").fill("1");
  await page.getByRole("button", { name: "Zatwierdź parametry" }).click();
  await tab(page, "Zamierzenie");
  await page.getByRole("button", { name: "Ułóż dwa warianty" }).click();
  await workOn(page);
  await panel(page, "Reguły");
  await expect(page.getByRole("heading", { name: "Spełnia sprawdzone reguły" })).toBeVisible();
  await page.screenshot({ path: "test-results/9-no-plan.png" });
});

test("a place that is not found is explained and the open parcel stays", async ({ page }) => {
  await noTiles(page);
  await page.route("**/api/find**", (route) => route.fulfill({ json: { places: [], area: null, problem: "Rejestr nie ma działki 146501_1.0001.1." } }));
  await open(page, NARROW, "1225,6 m²");
  await page.getByRole("button", { name: "Inna działka" }).click();
  await page.getByLabel("Adres, współrzędne albo numer działki").fill("146501_1.0001.1");
  await page.getByRole("button", { name: "Znajdź" }).click();
  await expect(page.getByText("Rejestr nie ma działki")).toBeVisible();
  await page.getByRole("button", { name: "Zamknij", exact: true }).click();
  await expect(page.getByTestId("area")).toHaveText("1225,6 m²");
  await tab(page, "Zamierzenie");
  const saved = page.waitForRequest((r) => r.method() === "PUT");
  await page.getByLabel("Wymagania własnymi słowami").fill("ogród od południa");
  expect((await saved).postDataJSON().id).toBe(NARROW);
});

const FOUND = { id: NARROW, where: "obręb Wysoki Stoczek, Białystok", label: "Białystok, Lipowa 5", outline: [[[23.2, 53.1], [23.201, 53.1], [23.201, 53.101], [23.2, 53.1]]] };

test("the app starts with a map: an address marks the plot, and a click marks another one", async ({ page }) => {
  await noTiles(page);
  await page.route("**/api/find**", (route) => route.fulfill({ json: /Lipowa%205/.test(route.request().url()) ? { places: [FOUND], area: null, problem: "" } : { places: [], area: { label: "Białystok, Lipowa", at: [23.15, 53.13], zoom: 17 }, problem: "Rejestr adresów nie ma tego numeru." } }));
  await page.route("**/api/parcel-at**", (route) => route.fulfill({ json: { ...FOUND, id: RECT, label: FOUND.where } }));
  await page.goto("/");
  await expect(page.locator(".leaflet-control-zoom")).toBeVisible();
  const box = page.getByLabel("Adres, współrzędne albo numer działki");
  await box.fill("Białystok, Lipowa 999");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("Kliknij swoją działkę");
  await page.screenshot({ path: "test-results/0-map.png" });
  await page.getByTestId("map").click({ position: { x: 300, y: 200 } });
  await expect(page.getByRole("status")).toContainText(RECT);
  await box.fill("Białystok, Lipowa 5");
  await page.getByRole("button", { name: "Znajdź" }).click();
  await expect(page.getByRole("status")).toContainText(NARROW);
  await expect(page.locator(".leaflet-interactive")).toBeVisible();
  await page.getByRole("button", { name: "Analizuj tę działkę" }).click();
  await expect(page.getByTestId("area")).toHaveText("1225,6 m²");
  await page.reload();
  await expect(page.getByTestId("area")).toHaveText("1225,6 m²");
});

test("a street found before the map has loaded is shown when it loads", async ({ page }) => {
  await noTiles(page);
  let started = false;
  let loadMap = () => {};
  const held = new Promise<void>((done) => { loadMap = done; });
  await page.route("**/_next/static/**", async (route) => { if (started) await held; await route.continue(); });
  await page.route("**/api/state", (route) => { started = true; return route.continue(); });
  await page.route("**/api/find**", (route) => route.fulfill({ json: { places: [], area: { label: "Białystok, Lipowa", at: [23.15, 53.13], zoom: 17 }, problem: "Rejestr adresów nie ma tego numeru." } }));
  await page.route("**/api/parcel-at**", (route) => route.fulfill({ json: FOUND }));
  await page.goto("/", { waitUntil: "commit" });
  await page.getByLabel("Adres, współrzędne albo numer działki").fill("Białystok, Lipowa 999");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("Kliknij swoją działkę");
  loadMap();
  await expect(page.locator(".leaflet-control-zoom")).toBeVisible();
  await page.getByTestId("map").click({ position: { x: 300, y: 200 } });
  await expect(page.getByRole("status")).toContainText(NARROW);
});

test("another plot is chosen in the same map", async ({ page }) => {
  await noTiles(page);
  await page.route("**/api/parcel-at**", (route) => route.fulfill({ json: FOUND }));
  await open(page, RECT, "1911,8 m²");
  await page.getByRole("button", { name: "Inna działka" }).click();
  await expect(page.locator(".leaflet-interactive")).toBeVisible();
  await page.getByTestId("map").click({ position: { x: 300, y: 200 } });
  await page.getByRole("button", { name: "Analizuj tę działkę" }).click();
  await expect(page.getByTestId("area")).toHaveText("1225,6 m²");
  await expect(page.getByTestId("map")).toBeHidden();
});

test("in a frame the chosen plot goes to the host, which opens it", async ({ page, baseURL }) => {
  await noTiles(page);
  await page.route("**/api/parcel-at**", (route) => route.fulfill({ json: FOUND }));
  await page.goto(HOST + framing(`${baseURL}/?embed=1&at=23.2,53.1,17`));
  const editor = page.frameLocator("iframe");
  await expect(async () => {
    await editor.getByTestId("map").click({ position: { x: 300, y: 200 } });
    await editor.getByRole("button", { name: "Analizuj tę działkę" }).click({ timeout: 1000 });
  }).toPass();
  await expect.poll(() => page.evaluate(() => (window as unknown as { heard: unknown[] }).heard.at(-1))).toEqual({ type: "pick", parcel: NARROW });
});

test.describe(() => {
  test.use({ storageState: ownState(18) });
  test("a phone screen has no sideways scroll, on a new plot and on one with a decision", async ({ page }) => {
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, RECT, "1911,8 m²");
    expect(await sideways()).toBeLessThanOrEqual(0);
    await generate(page);
    expect(await sideways()).toBeLessThanOrEqual(0);
    await tab(page, "Decyzja");
    await page.getByLabel("Powód").fill("Pasuje do działki.");
    await page.getByRole("button", { name: "Zapisz decyzję" }).click();
    await tab(page, "Działka");
    await expect(page.getByTestId("area")).toBeVisible();
    await expect(page.getByRole("tab", { name: "Gotowe: Decyzja" })).toBeAttached();
    expect(await sideways()).toBeLessThanOrEqual(0);
  });
});

test("in the hub's frame the editor tells which layout is open and waits while the agent works", async ({ page, baseURL }) => {
  await page.goto(HOST + framing(`${baseURL}/?embed=1&parcel=${encodeURIComponent(NARROW)}`));
  const editor = page.frameLocator("iframe");
  await expect(editor.getByRole("tab", { name: "Działka" })).toBeVisible();
  await expect(editor.getByRole("heading", { name: /^Działka 2/ })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as unknown as { heard: unknown[] }).heard.at(-1))).toEqual({ type: "open", parcel: NARROW, variant: 0 });
  await page.evaluate(() => (window as unknown as { tell: (busy: boolean, version: string) => void }).tell(true, "1"));
  await expect(editor.getByRole("status")).toContainText("Agent pracuje");
  await page.evaluate(() => (window as unknown as { tell: (busy: boolean, version: string) => void }).tell(false, "2"));
  await expect(editor.getByRole("status")).toHaveCount(0);
  await expect(editor.getByRole("tab", { name: "Działka" })).toBeVisible();
});

test("a page at another local address cannot show the editor", async ({ page, baseURL }) => {
  const other = host();
  await new Promise<void>((done) => other.listen(3023, "127.0.0.1", done));
  try {
    const refused = page.waitForEvent("console", (m) => /frame-ancestors/.test(m.text()));
    await page.goto(`http://127.0.0.1:3023${framing(`${baseURL}/?embed=1&parcel=${encodeURIComponent(NARROW)}`)}`);
    await refused;
    await expect(page.frameLocator("iframe").getByRole("tab")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { heard: unknown[] }).heard)).toEqual([]);
    errors.length = 0;
  } finally {
    other.close();
    other.closeAllConnections();
  }
});

test("somebody without a session is sent to the login, and the API says why it refuses", async ({ playwright, baseURL }) => {
  const visitor = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const page = await visitor.get("/", { maxRedirects: 0 });
  expect([page.status(), page.headers().location]).toEqual([307, expect.stringContaining("/login?to=")]);
  const state = await visitor.get("/api/state");
  expect([state.status(), await state.json()]).toEqual([401, { error: "Zaloguj się albo odśwież stronę." }]);
  await visitor.dispose();
});
