import { expect, type Page, test } from "@playwright/test";
import { panel, workOn } from "./garden";
import { framing, HOST, ownState } from "./setup";

const NARROW = "326201_1.4119.16/9";
test.describe(() => {
  test.use({ storageState: ownState(26) });
  test("a neighbour joins the plot, a house stands on both, and taking the neighbour out keeps the house", async ({ page }) => {
    await page.goto(`/?parcel=${encodeURIComponent(NARROW)}`);
    await expect(page.getByTestId("area")).toHaveText("1039,0 m²");
    const site = page.getByTestId("site-plots");
    await site.getByText("Dodaj sąsiednią działkę").click();
    await expect(site).toContainText("15 droga");
    await site.getByRole("button", { name: "Dodaj 16/10" }).click();
    const first = page.getByRole("dialog", { name: "Połączyć działki w jeden teren?" });
    await expect(first).toContainText("Nie sprawdzam, czyje są");
    await first.getByRole("button", { name: "Połącz" }).click();

    await expect(page.getByTestId("area")).toHaveText("2077,0 m²");
    await expect(page.getByRole("heading", { name: "Teren: działki 16/9, 16/10" })).toBeVisible();
    await expect(page.getByTestId("inner-line")).toHaveCount(1);
    await page.screenshot({ path: "test-results/20-site.png" });

    await page.getByRole("tab", { name: "Plan" }).click();
    await page.getByRole("button", { name: /Odczytaj uchwałę/ }).click();
    await page.getByRole("button", { name: "Zatwierdź parametry" }).click();
    await page.getByRole("button", { name: "Ułóż dwa warianty" }).click();
    await workOn(page);
    await panel(page, "Reguły");
    await expect(page.getByRole("heading", { name: "Spełnia sprawdzone reguły" })).toBeVisible();
    await expect(page.getByText("Granica wewnątrz terenu").first()).toBeVisible();
    await page.screenshot({ path: "test-results/21-site-layout.png" });

    await page.getByRole("tab", { name: "Działka" }).click();
    await site.getByRole("button", { name: "Odłącz 16/10" }).click();
    const second = page.getByRole("dialog", { name: "Zmienić działki terenu?" });
    await expect(second).toContainText("Dom");
    await second.getByRole("button", { name: "Zmień" }).click();
    await expect(page.getByTestId("area")).toHaveText("1039,0 m²");
    await page.getByRole("tab", { name: "Projekt" }).click();
    await expect(page.getByTestId("element-house")).toBeVisible();
    await panel(page, "Reguły");
    await expect(page.getByRole("heading", { name: /Naruszone reguły: \d/ })).toBeVisible();
  });
});

const MAIN = { id: NARROW, where: "obręb Dąbie 119, Szczecin", label: "obręb Dąbie 119, Szczecin", outline: [[[14.55, 53.43], [14.551, 53.43], [14.551, 53.431], [14.55, 53.43]]] };
const BESIDE = { ...MAIN, id: "326201_1.4119.16/10", outline: [[[14.551, 53.43], [14.552, 53.43], [14.552, 53.431], [14.551, 53.43]]] };
/** The left half of the map is the main plot, the right half its neighbour. */
async function twoPlots(page: Page) {
  await page.route(/geoportal\.gov\.pl|gugik\.gov\.pl|openstreetmap\.org/, (route) => route.abort());
  await page.route("**/api/parcel-at**", (route) => route.fulfill({ json: Number(new URL(route.request().url()).searchParams.get("lng")) < 14.55 ? MAIN : BESIDE }));
}

test.describe(() => {
  test.use({ storageState: ownState(27) });
  test("several plots are marked on the map and open as one site, which the map then changes", async ({ page }) => {
    await twoPlots(page);
    await page.goto("/?at=14.55,53.43,17");
    const map = page.getByTestId("map");
    await expect(page.locator(".leaflet-control-zoom")).toBeVisible();
    const box = (await map.boundingBox())!;
    const [left, right] = [{ position: { x: box.width * 0.3, y: 200 } }, { position: { x: box.width * 0.7, y: 200 } }];
    await page.getByLabel("Kilka działek").check();
    await map.click(left);
    await expect(page.getByRole("button", { name: "Odznacz 16/9" })).toBeVisible();
    await map.click(right);
    await expect(page.locator(".leaflet-interactive")).toHaveCount(2);
    await map.click(right);
    await expect(page.getByRole("button", { name: "Odznacz 16/10" })).toHaveCount(0);
    await map.click(right);
    await expect(page.getByRole("status")).toContainText("Nie sprawdzam, czyje są");
    await page.screenshot({ path: "test-results/22-site-map.png" });
    await page.getByRole("button", { name: "Analizuj jako jeden teren (działki: 2)" }).click();
    await expect(page.getByTestId("area")).toHaveText("2077,0 m²");

    await page.getByRole("button", { name: "Dodaj z mapy" }).click();
    const dialog = page.getByRole("dialog", { name: "Działki terenu" });
    await expect(dialog.getByRole("button", { name: /Zapisz teren/ })).toBeDisabled();
    await dialog.getByRole("button", { name: "Odznacz 16/10" }).click();
    await page.screenshot({ path: "test-results/23-site-map-change.png" });
    await dialog.getByRole("button", { name: "Zapisz teren (działki: 1)" }).click();
    await expect(page.getByTestId("area")).toHaveText("1039,0 m²");
    await expect(dialog).toHaveCount(0);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(30) });
  test("the plot between two is offered, and a plot tells of the site that has it", async ({ page }) => {
    await page.goto(`/?parcel=${encodeURIComponent(NARROW)}`);
    let asked: string[] = [];
    await page.route("**/api/site", async (route) => {
      asked = route.request().postDataJSON().plots;
      if (asked.at(-1)!.endsWith("16/7")) return route.fulfill({ status: 409, json: { error: "Leży między nimi działka 16/10.", between: BESIDE.id } });
      return asked.length > 2 ? route.fulfill({ status: 409, json: { error: "Dość." } }) : route.continue();
    });
    await expect(page.getByTestId("area")).toHaveText("1039,0 m²");
    await page.getByText("Dodaj sąsiednią działkę").click();
    await page.getByRole("button", { name: "Dodaj 16/7" }).click();
    const offer = page.getByRole("dialog", { name: "Dodać też działkę 16/10?" });
    await offer.getByRole("button", { name: "Dodaj" }).click();
    await expect.poll(() => asked.map((id) => id.split(".").at(-1))).toEqual(["16/9", "16/7", "16/10"]);
    await expect(page.getByText("Dość.")).toBeVisible();

    await page.getByRole("button", { name: "Dodaj 16/10" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Połącz" }).click();
    await expect(page.getByTestId("area")).toHaveText("2077,0 m²");
    await page.goto(`/?parcel=${encodeURIComponent(BESIDE.id)}`);
    await expect(page.getByTestId("area")).toHaveText("1038,0 m²");
    await expect(page.getByTestId("site-plots")).toContainText("Ta działka jest też w Twoim terenie: 16/9, 16/10.");
    await page.screenshot({ path: "test-results/25-within.png" });
    await page.getByRole("button", { name: "Otwórz teren" }).click();
    await expect(page.getByTestId("area")).toHaveText("2077,0 m²");
  });
});

test.describe(() => {
  test.use({ storageState: ownState(28) });
  test("in a frame the site is saved first, and the host hears its main plot", async ({ page, baseURL }) => {
    await twoPlots(page);
    await page.goto(HOST + framing(`${baseURL}/?embed=1&at=14.55,53.43,17`));
    const editor = page.frameLocator("iframe");
    await editor.getByLabel("Kilka działek").check();
    const map = editor.getByTestId("map");
    await expect(editor.locator(".leaflet-control-zoom")).toBeVisible();
    await map.click({ position: { x: 300, y: 200 } });
    await expect(editor.getByRole("button", { name: "Odznacz 16/9" })).toBeVisible();
    await map.click({ position: { x: 700, y: 200 } });
    await editor.getByRole("button", { name: /Analizuj jako jeden teren/ }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { heard: unknown[] }).heard.at(-1))).toEqual({ type: "pick", parcel: NARROW });
    expect(await page.evaluate(() => (window as unknown as { heard: { type: string }[] }).heard.filter(({ type }) => type === "changed"))).toHaveLength(1);
    const { project } = await (await page.request.get(`${baseURL}/api/parcel?id=${encodeURIComponent(NARROW)}`)).json();
    expect(project.plots).toEqual([NARROW, BESIDE.id]);
  });
});

test.describe(() => {
  test.use({ storageState: ownState(29) });
  test("a plot in another zone gets its own limits", async ({ page }) => {
    await page.goto(`/?parcel=${encodeURIComponent(NARROW)}`);
    await expect(page.getByTestId("area")).toHaveText("1039,0 m²");
    await page.getByText("Dodaj sąsiednią działkę").click();
    await page.getByRole("button", { name: "Dodaj 16/10" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Połącz" }).click();
    await expect(page.getByTestId("area")).toHaveText("2077,0 m²");
    await page.getByRole("tab", { name: "Plan" }).click();
    await page.getByRole("button", { name: "Odczytaj uchwałę" }).click();
    await expect(page.getByLabel("Powierzchnia zabudowy, maks.")).toHaveValue("15");
    await expect(page.getByTestId("other-zone")).toHaveCount(0);
    await page.getByLabel("Symbol strefy działki 16/10 z rysunku planu").fill("5U");
    const other = page.getByTestId("other-zone");
    await expect(other).toContainText("Działka 16/10 (plan 0770, strefa 5U)");
    await expect(other).toContainText("jeszcze nie odczytano");
    await other.getByLabel("Powierzchnia zabudowy, maks.").fill("5");
    await page.screenshot({ path: "test-results/24-site-zones.png", fullPage: true });
    await page.getByRole("button", { name: "Zatwierdź parametry i dalej" }).click();
    await page.getByRole("tab", { name: "Plan" }).click();
    await expect(other.getByLabel("Powierzchnia zabudowy, maks.")).toHaveValue("5");
    await expect(page.getByText("Zatwierdzone.")).toBeVisible();
  });
});
