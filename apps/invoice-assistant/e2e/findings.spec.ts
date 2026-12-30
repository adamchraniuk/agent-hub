import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { chip, finding, history, more, overflows, rows, said, shoot, tab, viewOf, watch } from "./screen.ts";
import { DECIDING, DECIDING_GUEST, framing } from "./setup.ts";

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = watch(page); });
test.afterEach(() => expect(errors).toEqual([]));

test.describe(() => {
  test.use({ storageState: DECIDING });
  test("a person looks into each Finding, decides about the Invoices and takes the CSV", async ({ page }) => {
    await page.goto("/");
    const [view, open] = [viewOf(page), (left: number) => expect(chip(page, `Uwagi: ${left}`)).toBeVisible()];
    await open(5);
    await chip(page, "Uwagi: 5").click();
    await expect(rows(page)).toHaveCount(6);
    await shoot(page, "findings");

    await rows(page).filter({ hasText: "Kwoty się nie zgadzają" }).getByRole("button").click();
    const wrong = view.getByTestId("total").locator("mark");
    await expect(finding(view, "Kwoty się nie zgadzają")).toContainText("VAT na fakturze121,60 złVAT z pozycji211,60 zł");
    await finding(view, "Kwoty się nie zgadzają").getByRole("button", { name: "Pokaż miejsce" }).click();
    await expect(wrong).toContainText("121,60 zł");
    await expect(wrong).toBeFocused();
    await expect(wrong).toBeInViewport();
    await expect(view.getByRole("button", { name: "Zatwierdź" })).toBeDisabled();
    await shoot(page, "finding-sums");
    await view.getByRole("button", { name: "To jest w porządku…" }).click();
    await view.getByRole("button", { name: "Zamknij uwagę" }).click();
    await open(5);
    await view.getByLabel("Dlaczego to jest w porządku?").fill("Dostawca przyśle korektę");
    await shoot(page, "finding-closing");
    await view.getByRole("button", { name: "Zamknij uwagę" }).click();
    await open(4);
    await expect(view).toContainText("„Dostawca przyśle korektę”");
    await expect(said(page, "Uwaga jest zamknięta.")).toBeVisible();
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await open(5);
    await view.getByRole("button", { name: "To jest w porządku…" }).click();
    await view.getByLabel("Dlaczego to jest w porządku?").fill("Dostawca przyśle korektę");
    await view.getByRole("button", { name: "Zamknij uwagę" }).click();
    await open(4);
    await view.getByRole("button", { name: "Zatwierdź" }).click();
    await expect(said(page, "Zatwierdzone faktury: 1.")).toBeVisible();
    await expect(view.getByRole("button", { name: "Zatwierdź" })).toHaveCount(0);

    await rows(page).filter({ hasText: "Błędny NIP" }).getByRole("button").click();
    await expect(view.locator("mark")).toHaveText("NIP 0081452777");
    await shoot(page, "finding-tax-id");

    await rows(page).filter({ hasText: "Duplikat" }).first().getByRole("button").click();
    await finding(view, "Duplikat").getByRole("button", { name: /^Pokaż drugą/ }).click();
    if ((await view.getByTestId("source").textContent()) !== "Plik") await finding(view, "Duplikat").getByRole("button", { name: "Pokaż drugą: Plik" }).click();
    await expect(view.getByTestId("source").locator("mark")).toHaveText("Plik");
    await expect(view.getByTestId("source").locator("mark")).toBeFocused();
    await shoot(page, "finding-duplicate");
    await view.getByRole("button", { name: "Odrzuć" }).click();
    await open(3);
    await expect(rows(page).filter({ hasText: "Duplikat" })).toHaveCount(0);

    await rows(page).filter({ hasText: "Po terminie" }).getByRole("button").click();
    await finding(view, "Po terminie").getByRole("button", { name: "Jest zapłacona" }).click();
    await open(2);
    await expect(view.locator("mark")).toHaveCount(0);

    await rows(page).filter({ hasText: "Brak faktury" }).getByRole("button").click();
    const missing = finding(page, "Brak faktury");
    await missing.getByRole("button", { name: "To jest w porządku…" }).click();
    await missing.getByLabel("Dlaczego to jest w porządku?").fill("Umowa zakończona");
    await missing.getByRole("button", { name: "Zamknij uwagę" }).click();
    await open(1);
    await chip(page, "Wszystkie").click();
    await page.getByText("Uwagi zamknięte jako w porządku: 2").click();
    await page.getByRole("button", { name: /^Telekom Świerszcz.*nie ma faktury/ }).click();
    await missing.getByRole("button", { name: "Otwórz ponownie" }).click();
    await open(2);

    await more(page, /^Zaznacz do zatwierdzenia/);
    const many = Number(await page.getByTestId("marked").textContent());
    expect(many).toBeGreaterThan(5);
    await rows(page).getByRole("checkbox", { checked: true }).first().uncheck();
    await rows(page).filter({ hasText: "Błędny NIP" }).getByRole("checkbox").check();
    await shoot(page, "marked");
    await page.getByRole("group", { name: "Decyzje o fakturach" }).getByRole("button", { name: "Zatwierdź" }).click();
    await page.getByRole("dialog", { name: "Zatwierdzić faktury?" }).getByRole("button", { name: `Zatwierdź: ${many}` }).click();
    await expect(said(page, `Zatwierdzone faktury: ${many - 1}. Pominięte, bo mają otwarte uwagi: ZD/118/`)).toBeVisible();
    await shoot(page, "decided");

    const download = page.waitForEvent("download");
    await page.locator("summary").filter({ hasText: "Więcej" }).click();
    await page.getByRole("link", { name: "Pobierz CSV zatwierdzonych" }).click();
    const file = readFileSync((await (await download).path())!, "utf8");
    expect(file).toContain("Opakowania Szary Zając");
    expect(file).not.toContain("Drukarnia Zielony Dzięcioł");

    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await expect(said(page, `Cofnięte decyzje: ${many - 1}.`)).toBeVisible();
    await page.locator("summary").filter({ hasText: "Więcej" }).click();
    await expect(page.getByRole("button", { name: `Zaznacz do zatwierdzenia: ${many}` })).toBeVisible();
  });
});

test.describe(() => {
  test.use({ storageState: DECIDING_GUEST });
  test("in a narrow frame of the hub the Findings can be listed, and documents out of scope are marked", async ({ page, baseURL }) => {
    await page.goto(framing(`${baseURL}/?embed=1`, 380));
    const screen = page.frameLocator("iframe");
    await chip(screen, "Uwagi: 5").click();
    expect(await overflows(screen.locator("body"))).toBe(false);
    await shoot(page, "frame-380-findings");
    await rows(screen).filter({ hasText: "Duplikat" }).first().getByRole("button").click();
    await finding(viewOf(screen), "Duplikat").getByRole("button", { name: /^Pokaż drugą/ }).click();
    await expect(viewOf(screen).locator("mark")).toBeFocused();
    expect(await overflows(screen.locator("body"))).toBe(false);
    await shoot(page, "frame-380-duplicate");
    await viewOf(screen).getByRole("button", { name: "Wróć do listy" }).click();
    await chip(screen, "Wszystkie").click();

    await tab(screen, "Dodaj faktury").click();
    await screen.getByRole("button", { name: "Z symulacji KSeF" }).click();
    await expect(history(screen).getByText("Dodana", { exact: true })).toHaveCount(8);
    await tab(screen, "Miesiąc").click();
    const euro = rows(screen).filter({ hasText: "Fonty Kolibri" });
    await expect(euro).toContainText("Poza zakresem: inna waluta");
    await expect(euro).toContainText("221,40 €");
    await expect(rows(screen).filter({ hasText: "Kartony Stary Bóbr" })).toContainText("Poza zakresem: korekta");
    await euro.scrollIntoViewIfNeeded();
    await shoot(page, "frame-380-rows");
    await euro.getByRole("button").click();
    await expect(viewOf(screen)).toContainText("Asystent nie sprawdza takiej faktury i nie wlicza jej do sum.");
    await shoot(page, "frame-380-outside");
    expect(await overflows(screen.locator("body"))).toBe(false);
  });
});

test.describe("differences in one line", () => {
  test.use({ storageState: DECIDING_GUEST });
  test("the net amount and the VAT of a line are both shown and marked, also on a phone, without saying whose mistake it is", async ({ page, baseURL }) => {
    const parts = [
      { part: "net", stated: 92000, counted: 82000, line: { at: 1, name: "Pudełko na ciasto" } },
      { part: "vat", stated: 21160, counted: 18860, line: { at: 1, name: "Pudełko na ciasto" } },
      { part: "vat", stated: 12160, counted: 21160 },
    ];
    // Code does not find a difference in the net amount of a line yet.
    await page.route(/\/api\/(findings|invoices\/[\w-]{36})(\?|$)/, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      for (const one of body.findings ?? []) if (one.kind === "sums") one.parts = parts;
      await route.fulfill({ response, json: body });
    });
    for (const width of [1000, 380]) {
      await page.goto(framing(`${baseURL}/?embed=1&state=attention`, width));
      const screen = page.frameLocator("iframe");
      const view = viewOf(screen);
      await rows(screen).filter({ hasText: "Kwoty się nie zgadzają" }).getByRole("button").click();
      const card = finding(view, "Kwoty się nie zgadzają");
      await expect(card).toContainText("Netto w pozycji 1920,00 złZ jej ilości i ceny820,00 zł");
      await expect(card).toContainText("VAT w pozycji 1211,60 złZ jej kwoty netto i stawki188,60 zł");
      await expect(card).toContainText("VAT na fakturze121,60 złVAT z pozycji211,60 zł");
      await expect(card).not.toContainText(/błąd|pomył|dostawc/i);
      const marks = view.getByRole("table").locator("tbody mark");
      await expect(marks).toHaveText(["800 szt. × 1,15 zł", "920,00 złwychodzi 820,00 zł", "211,60 złwychodzi 188,60 zł"]);
      for (const mark of await marks.all()) await expect(mark).toBeVisible();
      await card.getByRole("button", { name: "Pokaż miejsce" }).click();
      await expect(marks.first()).toBeFocused();
      expect(await overflows(screen.locator("body"))).toBe(false);
      expect(await view.getByRole("table").evaluate((table) => { const wide = table.parentElement!; return table.scrollWidth <= wide.clientWidth; })).toBe(true);
      await view.getByRole("table").scrollIntoViewIfNeeded();
      await shoot(page, `line-differences-${width}`);
    }
  });
});
