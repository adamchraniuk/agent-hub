import { readFileSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { framing, READING, READING_GUEST, UNDATED } from "./setup.ts";

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && !/Failed to load resource/.test(message.text()) && errors.push(message.text()));
});
test.afterEach(() => expect(errors).toEqual([]));

type Where = Pick<Page, "getByRole" | "getByTestId">;
const SAMPLES = ["cost-bakery.pdf", "cost-bakery.jpg"].map((name) => new URL(`../samples/${name}`, import.meta.url).pathname);
const viewOf = (where: Where) => where.getByRole("region", { name: "Faktura", exact: true });
const history = (where: Where) => where.getByRole("list", { name: "Historia importów" }).getByRole("listitem");
const formOf = (where: Where) => viewOf(where).getByRole("form", { name: "Poprawianie wartości" });
const shoot = (page: Page, name: string) => page.screenshot({ path: `test-results/${name}.png` });
const pageIsShown = (view: Locator) => expect.poll(() => view.getByRole("img", { name: "Strona 1" }).evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(1000);

test.describe(() => {
  test.use({ storageState: READING });
  test("a person adds a PDF and a picture, compares them with the original, corrects them and approves", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Importuj" }).click();
    await page.getByTestId("files").setInputFiles(SAMPLES);
    await expect(history(page).getByText("Dodana", { exact: true })).toHaveCount(2);
    await shoot(page, "import-pictures");

    await history(page).getByRole("button", { name: "SK/12/2026/7" }).click();
    const view = viewOf(page);
    await expect(view.getByText("Odczytał model", { exact: true })).toBeVisible();
    await expect(view.getByText("Kwoty się nie zgadzają")).toBeVisible();
    await expect(view.getByRole("button", { name: "Zatwierdź" })).toBeDisabled();
    await pageIsShown(view);
    await shoot(page, "model-read");
    const download = page.waitForEvent("download");
    await view.getByRole("link", { name: "cost-bakery.pdf" }).click();
    expect(readFileSync((await (await download).path())!).equals(readFileSync(SAMPLES[0]!))).toBe(true);

    await view.getByRole("button", { name: "Popraw wartości" }).click();
    const total = formOf(page).getByRole("group", { name: "Razem" });
    await expect(total.getByLabel("VAT")).toHaveValue("480,00");
    await total.getByLabel("VAT").fill("460 zł");
    await formOf(page).getByRole("button", { name: "Zapisz wartości" }).click();
    await expect(formOf(page)).toBeVisible();
    await total.getByLabel("VAT").fill("460");
    await shoot(page, "model-correct");
    await formOf(page).getByRole("button", { name: "Zapisz wartości" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Wartości zapisane" })).toBeVisible();
    await expect(view.getByText("Odczytał model, poprawił człowiek")).toBeVisible();
    await expect(view.getByTestId("total")).toHaveText("Razem2000,00 zł460,00 zł2460,00 zł");
    await expect(view.getByText("Kwoty się nie zgadzają")).toHaveCount(0);
    await view.getByRole("button", { name: "Zatwierdź" }).click();
    await expect(view.getByText("Zatwierdzona", { exact: true })).toBeVisible();
    await expect(view.getByRole("button", { name: "Popraw wartości" })).toHaveCount(0);
    await shoot(page, "model-approved");
  });
});

test.describe(() => {
  test.use({ storageState: READING_GUEST });
  test("in a narrow frame of the hub a guest fills in what the model did not read, and a file without a model waits", async ({ page, baseURL }) => {
    await page.goto(framing(`${baseURL}/?embed=1`, 380));
    const screen = page.frameLocator("iframe");
    await screen.getByRole("button", { name: "Importuj" }).click();
    const waiting = Buffer.from(readFileSync(new URL("limit.pdf", import.meta.url)));
    await screen.getByTestId("files").setInputFiles([{ name: "czeka.pdf", mimeType: "application/pdf", buffer: waiting }]);
    const held = history(screen).filter({ hasText: "czeka.pdf" });
    await expect(held).toContainText("Czeka na model");
    await expect(held).toContainText("Model teraz nie odpowiada");
    await held.getByRole("button", { name: "Spróbuj ponownie" }).click();
    await expect(held).toContainText("Czeka na model");
    await expect(held).toContainText("Model teraz nie odpowiada");
    await shoot(page, "frame-380-held");

    await screen.getByTestId("files").setInputFiles(SAMPLES[1]!);
    await history(screen).getByRole("button", { name: "bez numeru" }).click();
    const waits = "Czekają na uzupełnienie przez człowieka i nie ma ich w sumach: 1.";
    const view = viewOf(screen);
    await view.getByRole("button", { name: "Wróć do listy" }).click();
    await expect(screen.getByText(waits)).toBeVisible();
    await screen.getByText(waits).scrollIntoViewIfNeeded();
    await shoot(page, "frame-380-waiting");
    await screen.getByLabel("Firma").selectOption({ label: "Kwarcowa Piekarnia" });
    await screen.getByLabel("Miesiąc").selectOption({ index: 1 });
    await screen.getByRole("button", { name: "Raport miesiąca" }).click();
    await expect(screen.getByRole("region", { name: "Raport miesiąca" }).getByText(waits)).toBeVisible();
    await shoot(page, "frame-380-waiting-report");
    await screen.getByRole("button", { name: "bez numeru" }).click();
    await expect(view.getByText(/Do uzupełnienia lub sprawdzenia: .*numer.*termin płatności.*brutto/)).toBeVisible();
    await expect(view.getByTestId("due")).toHaveText("nie odczytano");
    await expect(view.getByTestId("sold")).toContainText("Daty sprzedaży nie podano, przyjęto datę wystawienia.");
    await view.getByTestId("due").scrollIntoViewIfNeeded();
    await shoot(page, "frame-380-dates");
    await expect(view.getByRole("button", { name: "Zatwierdź" })).toBeDisabled();
    await pageIsShown(view);
    await shoot(page, "frame-380-read");

    await view.getByRole("button", { name: "Popraw wartości" }).click();
    const form = formOf(screen);
    await expect(form.getByLabel("Numer nie odczytano")).toBeFocused();
    const [field, original] = await Promise.all([form.getByLabel("Numer nie odczytano").boundingBox(), view.getByRole("region", { name: "Oryginał" }).boundingBox()]);
    expect(field!.y).toBeGreaterThanOrEqual(original!.y + original!.height);
    await shoot(page, "frame-380-correct");
    await form.getByLabel("Numer nie odczytano").fill("SK/12/2026/8");
    await expect(form.getByLabel("Sprzedaż")).toHaveValue("");
    await form.getByLabel("Termin płatności nie odczytano").fill("2026-12-24");
    await form.getByRole("group", { name: "Razem" }).getByLabel("Brutto").fill("2 460,00");
    await form.getByRole("group", { name: "Pozycja 1" }).getByLabel("Ilość").fill("40");
    await shoot(page, "frame-380-lines");
    await form.getByRole("button", { name: "Zapisz wartości" }).click();
    await expect(view.getByRole("heading", { name: "SK/12/2026/8" })).toBeFocused();
    await expect(view.getByRole("button", { name: "Zatwierdź" })).toBeEnabled();
    expect(await screen.locator("body").evaluate((body) => body.ownerDocument.documentElement.scrollWidth > body.ownerDocument.documentElement.clientWidth)).toBe(false);
    await shoot(page, "frame-380-corrected");
  });
});

test.describe(() => {
  test.use({ storageState: UNDATED });
  test("an Invoice without a read date waits beside the sums of every month, and its row is only among all months", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Importuj" }).click();
    await page.getByTestId("files").setInputFiles([SAMPLES[1]!, new URL("undated.pdf", import.meta.url).pathname]);
    await expect(history(page).getByText("Dodana", { exact: true })).toHaveCount(2);
    await page.keyboard.press("Escape");
    const row = page.getByRole("list", { name: "Faktury", exact: true }).getByRole("listitem").filter({ hasText: "SK/12/2026/9" });
    await expect(row).toContainText("?");
    const late = page.getByRole("region", { name: "Do wyjaśnienia" }).getByRole("listitem", { name: "Po terminie" }).filter({ hasText: "SK/12/2026/9" });
    await expect(late).toContainText("Nie odczytano daty");
    await late.scrollIntoViewIfNeeded();
    await shoot(page, "finding-undated");
    await page.getByLabel("Firma").selectOption({ label: "Kwarcowa Piekarnia" });
    const note = page.getByText(/^Czekają na uzupełnienie/);
    const [month, all] = ["Mogą być z tego miesiąca albo z innego", "Zobaczysz je, gdy wybierzesz wszystkie miesiące."];
    for (const [index, waiting] of [[2, 1], [1, 2]] as const) {
      await page.getByLabel("Miesiąc").selectOption({ index });
      await expect(note).toContainText(`nie ma ich w sumach: ${waiting}. W tym bez odczytanej daty: 1. ${month}`);
      await expect(note).toContainText(all);
      await expect(row).toHaveCount(0);
      await expect(late).toHaveCount(0);
    }
    const look = async (name: string) => {
      for (const [suffix, width, height] of [["", 1440, 900], ["-phone", 390, 800]] as const) {
        await page.setViewportSize({ width, height });
        await note.scrollIntoViewIfNeeded();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await shoot(page, `${name}${suffix}`);
      }
    };
    await look("waiting-list");
    await page.getByRole("button", { name: "Raport miesiąca" }).click();
    const report = page.getByRole("region", { name: "Raport miesiąca" });
    await expect(report.getByRole("button", { name: "SK/12/2026/9" })).toBeVisible();
    await expect(note).toContainText(`${month}.`);
    await expect(note).not.toContainText(all);
    await look("waiting-report");
  });
});
