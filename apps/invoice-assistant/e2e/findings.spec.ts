import { readFileSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { COMPARING, DECIDING, DECIDING_GUEST, framing } from "./setup.ts";

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && !/Failed to load resource/.test(message.text()) && errors.push(message.text()));
});
test.afterEach(() => expect(errors).toEqual([]));

type Where = Pick<Page, "getByRole">;
const attention = (where: Where) => where.getByRole("region", { name: "Do wyjaśnienia" });
const card = (where: Where, name: string) => attention(where).getByRole("listitem", { name });
const view = (where: Where) => where.getByRole("region", { name: "Faktura", exact: true });
const rows = (where: Where) => where.getByRole("list", { name: "Faktury", exact: true }).getByRole("listitem");
const shoot = (page: Page, name: string) => page.screenshot({ path: `test-results/${name}.png` });
const overflows = (where: Locator) => where.evaluate((root) => root.ownerDocument.documentElement.scrollWidth > root.ownerDocument.documentElement.clientWidth);

test.describe(() => {
  test.use({ storageState: DECIDING });
  test("a person looks into each Finding, decides about the Invoices and takes the CSV", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("open-findings")).toHaveText("5");
    await expect(card(page, "Kwoty się nie zgadzają")).toContainText("VAT na fakturze121,60 złVAT z pozycji211,60 zł");
    await shoot(page, "findings");

    await card(page, "Kwoty się nie zgadzają").getByRole("button", { name: "Pokaż na fakturze" }).click();
    const wrong = view(page).getByTestId("total").locator("mark");
    await expect(wrong).toContainText("121,60 zł");
    await expect(wrong).toBeFocused();
    await expect(wrong).toBeInViewport();
    await expect(view(page).getByRole("button", { name: "Zatwierdź" })).toBeDisabled();
    await shoot(page, "finding-sums");
    await view(page).getByRole("button", { name: "To jest w porządku…" }).click();
    await view(page).getByRole("button", { name: "Zamknij uwagę" }).click();
    await expect(page.getByTestId("open-findings")).toHaveText("5");
    await view(page).getByLabel("Dlaczego to jest w porządku?").fill("Dostawca przyśle korektę");
    await shoot(page, "finding-closing");
    await view(page).getByRole("button", { name: "Zamknij uwagę" }).click();
    await expect(page.getByTestId("open-findings")).toHaveText("4");
    await expect(view(page)).toContainText("„Dostawca przyśle korektę”");
    await view(page).getByRole("button", { name: "Zatwierdź" }).click();
    await expect(page.getByText("Zatwierdzone faktury: 1.")).toBeVisible();
    await expect(view(page).getByRole("button", { name: "Zatwierdź" })).toHaveCount(0);

    await card(page, "Błędny NIP").getByRole("button", { name: "Pokaż na fakturze" }).click();
    await expect(view(page).locator("mark")).toHaveText("NIP 0081452777");
    await shoot(page, "finding-tax-id");

    await card(page, "Duplikat").getByRole("button", { name: "Pokaż: Plik" }).click();
    await expect(view(page).getByTestId("source").locator("mark")).toHaveText("Plik");
    await shoot(page, "finding-duplicate");
    await view(page).getByRole("button", { name: "Odrzuć" }).click();
    await page.getByRole("dialog", { name: "Odrzucić faktury?" }).getByRole("button", { name: "Odrzuć: 1" }).click();
    await expect(page.getByTestId("open-findings")).toHaveText("3");
    await expect(card(page, "Duplikat")).toHaveCount(0);

    await card(page, "Po terminie").getByRole("button", { name: "Pokaż na fakturze" }).click();
    await expect(view(page).locator("mark")).toBeFocused();
    await view(page).getByRole("button", { name: "Oznacz jako zapłaconą" }).click();
    await expect(page.getByTestId("open-findings")).toHaveText("2");
    await expect(view(page).locator("mark")).toHaveCount(0);

    await card(page, "Brak faktury").getByRole("button", { name: "To jest w porządku…" }).click();
    await card(page, "Brak faktury").getByLabel("Dlaczego to jest w porządku?").fill("Umowa zakończona");
    await card(page, "Brak faktury").getByRole("button", { name: "Zamknij uwagę" }).click();
    await expect(page.getByTestId("open-findings")).toHaveText("1");
    await attention(page).getByText("Zamknięte jako w porządku: 2").click();
    await card(page, "Brak faktury").getByRole("button", { name: "Otwórz ponownie" }).click();
    await expect(page.getByTestId("open-findings")).toHaveText("2");

    await view(page).getByRole("button", { name: "Wróć do listy" }).click();
    await page.getByRole("button", { name: /Zaznacz do zatwierdzenia/ }).click();
    const many = Number(await page.getByTestId("marked").textContent());
    expect(many).toBeGreaterThan(5);
    await rows(page).getByRole("checkbox", { checked: true }).first().uncheck();
    await rows(page).filter({ hasText: "Błędny NIP" }).getByRole("checkbox").check();
    await page.getByTestId("marked").scrollIntoViewIfNeeded();
    await shoot(page, "marked");
    await page.getByRole("group", { name: "Decyzje o fakturach" }).getByRole("button", { name: "Zatwierdź" }).click();
    await page.getByRole("dialog", { name: "Zatwierdzić faktury?" }).getByRole("button", { name: `Zatwierdź: ${many}` }).click();
    await expect(page.getByText(`Zatwierdzone faktury: ${many - 1}. Pominięte, bo mają otwarte uwagi: ZD/118/`)).toBeVisible();
    await shoot(page, "decided");

    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "CSV zatwierdzonych" }).click();
    const file = readFileSync((await (await download).path())!, "utf8");
    expect(file).toContain("Opakowania Szary Zając");
    expect(file).not.toContain("Drukarnia Zielony Dzięcioł");
  });
});

test.describe(() => {
  test.use({ storageState: DECIDING_GUEST });
  test("in a narrow frame of the hub the Findings stand first, and documents out of scope are marked", async ({ page, baseURL }) => {
    await page.goto(framing(`${baseURL}/?embed=1`, 380));
    const screen = page.frameLocator("iframe");
    await expect(screen.getByTestId("open-findings")).toHaveText("5");
    expect(await overflows(screen.locator("body"))).toBe(false);
    await shoot(page, "frame-380-findings");
    await card(screen, "Duplikat").getByRole("button", { name: "Pokaż: Plik" }).click();
    await expect(view(screen).locator("mark")).toBeFocused();
    expect(await overflows(screen.locator("body"))).toBe(false);
    await shoot(page, "frame-380-duplicate");
    await view(screen).getByRole("button", { name: "Wróć do listy" }).click();

    await screen.getByRole("button", { name: "Importuj" }).click();
    await screen.getByRole("button", { name: "Pobierz z symulacji KSeF" }).click();
    const euro = rows(screen).filter({ hasText: "Fonty Kolibri" });
    await expect(euro).toContainText("Poza zakresem: inna waluta");
    await expect(euro).toContainText("221,40 €");
    await expect(rows(screen).filter({ hasText: "Kartony Stary Bóbr" })).toContainText("Poza zakresem: korekta");
    await screen.getByRole("dialog", { name: "Import faktur" }).getByRole("button", { name: "Zamknij" }).click();
    await euro.scrollIntoViewIfNeeded();
    await shoot(page, "frame-380-rows");
    await euro.getByRole("button").click();
    await expect(view(screen)).toContainText("Asystent nie sprawdza takiej faktury i nie wlicza jej do sum.");
    await shoot(page, "frame-380-outside");
    expect(await overflows(screen.locator("body"))).toBe(false);
  });
});

test.describe(() => {
  test.use({ storageState: COMPARING });
  test("a difference in the net amount and one in the VAT of a line stand each in its own cell, and say what they come from", async ({ page }) => {
    const xml = [
      ["<P_8B>1500</P_8B>", "<P_8B>1000</P_8B>"],
      ["<P_11>182.55</P_11>", "<P_11>182.55</P_11><P_11Vat>14.99</P_11Vat>"],
      ["<P_9A>2.50</P_9A>", "<P_9A>2.50</P_9A><P_10>1.00</P_10>"],
    ].reduce((text, [from, to]) => {
      expect(text).toContain(from!);
      return text.replace(from!, to!);
    }, readFileSync("samples/cost-bakery.xml", "utf8"));
    await page.goto("/");
    await page.getByRole("button", { name: "Importuj" }).click();
    const dialog = page.getByRole("dialog", { name: "Import faktur" });
    await dialog.getByTestId("files").setInputFiles({ name: "pozycje.xml", mimeType: "text/xml", buffer: Buffer.from(xml) });
    await dialog.getByRole("button", { name: "OR/2026/12/308" }).click();

    const row = (name: RegExp) => view(page).getByRole("row", { name });
    const [bags, tape] = [row(/Torba papierowa/).getByRole("cell"), row(/Taśma papierowa/).getByRole("cell")];
    await expect(bags.nth(1)).toHaveText("182,55 złwychodzi 121,70 zł");
    await expect(bags.nth(2)).toHaveText("14,99 złwychodzi 41,99 zł23%");
    await expect(tape.nth(1)).toHaveText("5,00 złwychodzi 4,00 zł");
    await expect(tape.nth(2)).toHaveText("1,15 zł23%");

    const finding = view(page).getByRole("listitem", { name: "Kwoty się nie zgadzają" });
    await expect(finding).toContainText("Netto w pozycji 1182,55 złZ jej ilości i ceny121,70 zł");
    await expect(finding).toContainText("VAT w pozycji 114,99 złZ jej kwoty netto i stawki41,99 zł");
    await expect(finding).toContainText("Netto w pozycji 25,00 złZ jej ilości, ceny i rabatu4,00 zł");
    await shoot(page, "finding-lines");
    await page.getByRole("button", { name: "English" }).click();
    const same = page.getByRole("region", { name: "Invoice", exact: true });
    await expect(same).toContainText("From its quantity and price");
    await expect(same).toContainText("From its quantity, price and discount");
  });
});
