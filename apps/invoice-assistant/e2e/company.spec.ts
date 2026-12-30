import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { framing, JOINING, JOINING_GUEST } from "./setup.ts";

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && !/Failed to load resource/.test(message.text()) && errors.push(message.text()));
});
test.afterEach(() => expect(errors).toEqual([]));

type Where = Pick<Page, "getByRole" | "getByTestId">;
const PDF = "samples/new-company.pdf";
const history = (where: Where) => where.getByRole("list", { name: /Historia importów|History of imports/ }).getByRole("listitem");
const shoot = (page: Page, name: string) => page.screenshot({ path: `test-results/${name}.png` });
const xml = readFileSync("samples/cost-bakery.xml", "utf8").replace("Kwarcowa Piekarnia", "Pracownia Cicha Sowa").replace("0048757499", "0051203316");

test.describe(() => {
  test.use({ storageState: JOINING });
  test("a person adds the buyer of an Invoice as a Company, corrects its tax number, and restoring removes it", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Importuj" }).click();
    await page.getByTestId("files").setInputFiles(PDF);
    await page.getByTestId("files").setInputFiles({ name: "druga.xml", mimeType: "text/xml", buffer: Buffer.from(xml) });
    await expect(history(page).getByText("Czeka na firmę", { exact: true })).toHaveCount(2);
    await expect(page.locator("header").getByText("Importuj (do decyzji: 2)")).toBeVisible();
    await history(page).getByRole("button", { name: "Wybierz firmę: new-company.pdf" }).click();

    const form = page.getByRole("form", { name: "Nowa firma z faktury" });
    await expect(form.getByLabel("Nazwa firmy")).toHaveCount(0);
    await form.getByRole("radio", { name: /Nabywca Pracownia Cicha Sowa/ }).check();
    await expect(form.getByRole("status")).toHaveText("Cyfra kontrolna się nie zgadza. Sprawdź NIP na dokumencie i popraw.");
    await expect(form.getByRole("button", { name: "Dodaj firmę i fakturę" })).toBeDisabled();
    await shoot(page, "company-wrong");
    await form.getByLabel("NIP", { exact: true }).fill("0048757499");
    await expect(form.getByRole("status")).toContainText("Ta firma jest już w biurze, więc faktura trafi do niej: Kwarcowa Piekarnia.");
    await form.getByLabel("NIP", { exact: true }).fill("005-120-33-16");
    await shoot(page, "company");
    await form.getByRole("button", { name: "Dodaj firmę i fakturę" }).click();

    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "Dodano firmę: Pracownia Cicha Sowa. Faktury, które weszły: 2." })).toBeVisible();
    const view = page.getByRole("region", { name: "Faktura", exact: true });
    await expect(view.getByRole("heading", { name: "TD/2026/12/41" })).toBeVisible();
    await expect(view.getByTestId("total")).toContainText("2460,00 zł");
    await shoot(page, "company-added");
    await view.getByRole("button", { name: "Wróć do listy" }).click();
    await page.getByLabel("Firma").selectOption("Pracownia Cicha Sowa");
    await expect(page.getByTestId("count")).toHaveText("2");
    await page.getByRole("button", { name: "Zaznacz do zatwierdzenia: 1" }).click();
    await expect(page.getByRole("checkbox", { name: /TD\/2026\/12\/41/ })).not.toBeChecked();
    await page.getByRole("button", { name: "Odznacz" }).click();

    await page.getByRole("button", { name: "Przywróć dane" }).click();
    const question = page.getByRole("dialog", { name: "Przywrócić dane przykładowe?" });
    await expect(question).toContainText("także dodane firmy z ich fakturami");
    await shoot(page, "company-restore");
    await question.getByRole("button", { name: "Przywróć", exact: true }).click();
    await expect(page.getByLabel("Firma").getByRole("option")).toHaveText(["Wszystkie", "Northdesk", "Kwarcowa Piekarnia", "Studio Trzmiel"]);
  });
});

test.describe(() => {
  test.use({ storageState: JOINING_GUEST });
  test("the address opens the choice at one import, also in a narrow frame, on a phone and in English", async ({ page, context, baseURL }) => {
    const added = await context.request.post(`${baseURL}/api/imports/file?name=new-company.pdf`, { data: readFileSync(PDF), headers: { "content-type": "application/octet-stream" } });
    const { id } = ((await added.json()) as { imports: { id: string }[] }).imports[0]!;
    await page.goto(framing(`${baseURL}/?embed=1&import=${id}`, 380));
    const screen = page.frameLocator("iframe");
    const dialog = screen.getByRole("dialog", { name: "Import faktur" });
    const form = dialog.getByRole("form", { name: "Nowa firma z faktury" });
    await form.getByRole("radio", { name: /Sprzedawca Tartak Stary Dąb/ }).check();
    await form.getByRole("button", { name: "Dodaj firmę i fakturę" }).scrollIntoViewIfNeeded();
    expect(await dialog.evaluate((one) => one.scrollWidth > one.clientWidth)).toBe(false);
    await shoot(page, "frame-380-company");

    await context.addCookies([{ name: "agent-hub.language", value: "en", url: baseURL! }]);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(framing(`${baseURL}/?embed=1&import=${id}`, 370));
    const english = screen.getByRole("form", { name: "A new company from the invoice" });
    await english.getByRole("radio", { name: /Buyer Pracownia Cicha Sowa/ }).check();
    await expect(english.getByRole("status")).toContainText("The check digit is wrong.");
    await shoot(page, "phone-company-english");
    await english.getByRole("radio", { name: /Seller/ }).check();
    await english.getByRole("button", { name: "Add the company and the invoice" }).click();
    await expect(screen.getByRole("region", { name: "Invoice", exact: true }).getByRole("heading", { name: "TD/2026/12/41" })).toBeVisible();

    await page.goto(framing(`${baseURL}/?embed=1&import=00000000-0000-4000-8000-000000000000`, 370));
    await expect(screen.getByRole("dialog").getByRole("alert")).toContainText("This import is no longer there");
  });
});
