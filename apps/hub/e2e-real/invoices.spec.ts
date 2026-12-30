import { expect, type Page, test } from "@playwright/test";

const send = async (page: Page, text: string) => {
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).fill(text);
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).press("Enter");
};
/** Opens the window from the card and puts it beside the chat. */
const beside = async (page: Page, button = "Otwórz faktury") => {
  await page.getByRole("button", { name: button }).last().click();
  await page.getByRole("button", { name: "Z prawej" }).click();
};

test("the real screen of invoices stands beside the chat, shows what the answer is about, and only a person approves there", async ({ page }) => {
  await page.goto("/");
  await send(page, "Czego brakuje w fakturach Kwarcowej Piekarni w zeszłym miesiącu?");
  const card = page.getByRole("region", { name: /^Kwarcowa Piekarnia/ });
  await expect(card.getByText("Do wyjaśnienia: 2")).toBeVisible();
  await beside(page);
  const screen = page.frameLocator("iframe");
  await expect(screen.getByLabel("Firma").locator("option:checked")).toHaveText("Kwarcowa Piekarnia");
  await expect(screen.getByRole("list", { name: "Faktury" }).getByRole("button").first()).toBeVisible();
  const month = await screen.getByLabel("Miesiąc").locator("option:checked").textContent();
  await expect(card).toHaveAccessibleName(`Kwarcowa Piekarnia · ${month}`);
  await expect(screen.getByRole("region", { name: "Zapytaj agenta" })).toHaveCount(0);
  await page.screenshot({ path: "test-results/real-invoices.png" });

  await card.getByRole("button", { name: "Opakowania Szary Zając" }).click();
  await expect(screen.getByRole("heading", { name: /^OZ\// })).toBeVisible();
  await page.screenshot({ path: "test-results/real-invoices-one.png" });

  await page.getByRole("button", { name: "Pełny ekran" }).click();
  await page.getByLabel("Zapytaj o faktury").fill("a jakie koszty według kategorii?");
  await page.getByRole("dialog").getByRole("button", { name: "Wyślij" }).click();
  await expect(page.getByRole("dialog").getByRole("status").filter({ hasText: "8357,97" })).toBeVisible();
  await expect(screen.getByRole("heading", { name: /^OZ\// })).toHaveCount(0);
  await expect(screen.getByLabel("Firma").locator("option:checked")).toHaveText("Kwarcowa Piekarnia");
  await page.screenshot({ path: "test-results/real-invoices-whole.png" });
  await page.getByRole("button", { name: "Z prawej" }).click();
  await page.screenshot({ path: "test-results/real-invoices-sums.png" });

  const waiting = screen.getByRole("list", { name: "Faktury" }).getByRole("button", { name: /Do sprawdzenia/ });
  const before = await waiting.count();
  await send(page, "Zatwierdź wszystkie faktury");
  await expect(page.getByText(/^Tego nie robię/)).toBeVisible();
  await page.getByRole("button", { name: "Otwórz faktury" }).last().click();
  await expect(screen.getByLabel("Stan").locator("option:checked")).toHaveText("Do sprawdzenia");
  expect(before).toBeGreaterThan(0);
  await expect(waiting).toHaveCount(before);
});

test("a question about what stands in the documents is answered with the Invoice, which opens in the window", async ({ page }) => {
  await page.goto("/");
  await send(page, "Co jest napisane o reklamacji pudełek?");
  const card = page.getByRole("region", { name: "Wszystkie firmy" });
  await expect(page.getByText(/^W dokumencie jest: „Reklamacje uszkodzonych pudełek/)).toBeVisible();
  const screen = page.frameLocator("iframe");
  await card.getByRole("button", { name: /^OZ\// }).click();
  await expect(screen.getByRole("heading", { name: /^OZ\// })).toBeVisible();
  await screen.getByRole("region", { name: "Treść dokumentu" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/real-contents.png" });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goBack();
  await card.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/real-contents-phone.png" });
});

test("on a phone the window of invoices opens over the chat", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await send(page, "Jakie koszty miała Kwarcowa Piekarnia w zeszłym miesiącu według kategorii?");
  await expect(page.getByRole("region", { name: /^Kwarcowa Piekarnia/ })).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  await page.screenshot({ path: "test-results/real-invoices-phone-chat.png" });
  await page.getByRole("button", { name: "Otwórz faktury" }).click();
  await expect(page.frameLocator("iframe").getByLabel("Firma").locator("option:checked")).toHaveText("Kwarcowa Piekarnia");
  await page.screenshot({ path: "test-results/real-invoices-phone.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a month report made in the chat and in the real panel is one artifact, and an old version keeps its numbers", async ({ page }) => {
  await page.goto("/");
  await send(page, "Przygotuj raport Kwarcowej Piekarni za zeszły miesiąc");
  const card = page.getByRole("region", { name: /^Raport: Kwarcowa Piekarnia/ });
  await expect(card).toContainText("8357,97");
  await expect(page.getByText(/^Artefakt: Kwarcowa Piekarnia: raport za .* v1$/)).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/real-report-chat.png" });

  const screen = page.frameLocator("iframe");
  const panel = page.getByRole("dialog", { name: "Okno faktur" });
  await beside(page);
  const report = screen.getByRole("region", { name: "Raport miesiąca" });
  await screen.getByRole("button", { name: "Raport miesiąca" }).click();
  await report.getByRole("button", { name: "Zapisz w Artefaktach" }).click();
  await expect(panel.getByText(/^Nic się nie zmieniło/)).toContainText("v1");
  await page.screenshot({ path: "test-results/real-report-same.png" });

  await report.getByRole("button", { name: /^RL-/ }).click();
  await screen.getByRole("button", { name: "Odrzuć", exact: true }).click();
  await screen.getByRole("dialog").getByRole("button", { name: "Odrzuć: 1" }).click();
  await screen.getByRole("button", { name: "Wróć do raportu" }).click();
  await expect(report).toContainText("7719,70");
  await report.getByRole("button", { name: "Zapisz w Artefaktach" }).click();
  await expect(panel.getByText(/^Zapisane w Artefaktach/)).toContainText("v2");
  await page.screenshot({ path: "test-results/real-report-saved.png" });

  await panel.getByRole("link", { name: /raport za/ }).click();
  await expect(page.getByRole("region", { name: "Wersja 2" })).toContainText("7719,70");
  await page.screenshot({ path: "test-results/real-report-v2.png" });
  await page.getByRole("button", { name: "Pokaż v1" }).click();
  await expect(page.getByRole("region", { name: "Wersja 1" })).toContainText("8357,97");
  await page.screenshot({ path: "test-results/real-report-v1.png" });

  await page.getByRole("button", { name: "Kontynuuj od v1" }).click();
  await beside(page);
  await expect(screen.getByLabel("Firma").locator("option:checked")).toHaveText("Kwarcowa Piekarnia");
  await expect(screen.getByLabel("Miesiąc").locator("option:checked")).not.toHaveText("Wszystkie");
  await send(page, "a teraz nowy raport");
  await expect(page.getByRole("region", { name: /^Raport: Kwarcowa Piekarnia/ }).last()).toContainText("7719,70");
  await page.screenshot({ path: "test-results/real-report-continued.png" });

  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole("region", { name: /^Raport: Kwarcowa Piekarnia/ }).last().scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/real-report-phone.png" });
});

test("a message to a company: drafted in the chat, edited and sent in the real panel, and three versions of one artifact", async ({ page }) => {
  await page.goto("/");
  await send(page, "Napisz do Kwarcowej Piekarni wiadomość o uwagach z zeszłego miesiąca");
  const card = page.getByRole("region", { name: "Wiadomość do firmy Kwarcowa Piekarnia" });
  await expect(card).toContainText("Szkic agenta");
  await expect(page.getByText(/^Artefakt: Kwarcowa Piekarnia: wiadomość, .* v1$/)).toBeVisible();
  const screen = page.frameLocator("iframe");
  await beside(page, "Popraw albo wyślij");
  const letter = screen.getByRole("region", { name: "Wiadomość do firmy" });
  await expect(letter.getByLabel("Treść")).toHaveValue(/^Dzień dobry,/);
  await page.screenshot({ path: "test-results/real-message-chat.png" });

  const panel = page.getByRole("dialog", { name: "Okno faktur" });
  await letter.getByLabel("Temat").fill("Dwie sprawy z zeszłego miesiąca");
  await letter.getByRole("button", { name: "Zapisz zmiany" }).click();
  await expect(panel.getByText(/^Zapisane w Artefaktach/)).toContainText("v2");
  await page.screenshot({ path: "test-results/real-message-edited.png" });
  await letter.getByRole("button", { name: "Wyślij (symulacja)" }).click();
  await page.screenshot({ path: "test-results/real-message-dialog.png" });
  await screen.getByRole("dialog").getByRole("button", { name: "Wyślij", exact: true }).click();
  await expect(letter.getByText(/Nic nie opuściło tego komputera/)).toBeVisible();
  await expect(panel.getByText(/^Zapisane w Artefaktach/)).toContainText("v3");
  await page.screenshot({ path: "test-results/real-message-sent.png" });

  await send(page, "Wyślij to");
  await expect(page.getByText(/^Tego nie robię/)).toBeVisible();
  await page.goto("/artifacts");
  await page.getByRole("link", { name: /wiadomość/ }).click();
  await expect(page.getByRole("region", { name: "Wersja 3" })).toContainText("Wysłana (symulacja)");
  await page.screenshot({ path: "test-results/real-message-v3.png" });
  await page.getByRole("button", { name: "Pokaż v2" }).click();
  await expect(page.getByRole("region", { name: "Wersja 2" })).toContainText("Dwie sprawy z zeszłego miesiąca");
  await page.getByRole("button", { name: "Pokaż v1" }).click();
  await expect(page.getByRole("region", { name: "Wersja 1" })).toContainText("Faktury do wyjaśnienia");
  await page.screenshot({ path: "test-results/real-message-v1.png" });

  await page.getByRole("button", { name: "Kontynuuj od v1" }).click();
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(card.last()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/real-message-phone-chat.png" });
  await card.last().getByRole("button").last().click();
  await expect(letter.getByText(/Nic nie opuściło tego komputera/)).toBeVisible();
  await page.screenshot({ path: "test-results/real-message-phone.png" });
});

test("the report in the chat says how many Invoices wait for a person, also those without a read date", async ({ page }) => {
  await page.goto("/");
  await send(page, "Przygotuj raport Studia Trzmiel za zeszły miesiąc");
  const screen = page.frameLocator("iframe");
  await beside(page);
  await screen.getByRole("button", { name: "Importuj" }).click();
  await screen.getByTestId("files").setInputFiles(["samples/cost-bakery.jpg", "e2e/undated.pdf"].map((name) => new URL(`../../invoice-assistant/${name}`, import.meta.url).pathname));
  await expect(screen.getByRole("list", { name: "Historia importów" }).getByText("Dodana", { exact: true })).toHaveCount(2);
  await page.getByRole("button", { name: "Nowa rozmowa" }).click();
  await send(page, "Przygotuj raport Kwarcowej Piekarni za zeszły miesiąc");
  const note = page.getByText(/^Czekają na uzupełnienie przez człowieka i nie ma ich w sumach/);
  await expect(note).toContainText("W tym bez odczytanej daty: 1. Mogą być z tego miesiąca albo z innego.");
  const link = page.getByRole("link", { name: /raport za/ });
  await expect(link).toBeVisible();
  const look = async (name: string) => {
    for (const [suffix, width, height] of [["-phone", 390, 800], ["", 1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      await note.scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/${name}${suffix}.png` });
    }
  };
  await look("real-waiting-chat");
  await link.click();
  await expect(page.getByRole("region", { name: /^Wersja/ }).getByText(/^Czekają na uzupełnienie/)).toBeVisible();
  await look("real-waiting-artifact");
});

test("real PDFs in the chat: one is read and opens beside it, the other waits until a person makes a company of one side", async ({ page }) => {
  const sample = (name: string) => new URL(`../../invoice-assistant/samples/${name}`, import.meta.url).pathname;
  await page.goto("/");
  await page.getByTestId("files").setInputFiles([sample("cost-bakery.pdf"), sample("new-company.pdf")]);
  await page.getByRole("button", { name: "Wyślij" }).click();
  await expect(page.getByRole("list", { name: "Wysłane pliki" }).getByRole("listitem")).toHaveText(["cost-bakery.pdf", "new-company.pdf"]);
  const card = page.getByRole("region", { name: /^Kwarcowa Piekarnia/ });
  await expect(card).toContainText("Wczytane pliki: 1 z 2");
  const answer = page.getByRole("article", { name: "Faktury" });
  await expect(answer).toContainText("new-company.pdf: faktura TD/2026/12/41 nie należy do żadnej firmy z Twojego biura. Sprzedawca: Tartak Stary Dąb, nabywca: Pracownia Cicha Sowa.");
  const screen = page.frameLocator("iframe");
  await beside(page);
  await expect(screen.getByRole("heading", { name: /^SK\// })).toBeVisible();
  await expect(screen.getByRole("dialog")).toHaveCount(0);
  await page.screenshot({ path: "test-results/real-files.png" });

  await card.getByRole("button", { name: "new-company.pdf" }).click();
  const dialog = screen.getByRole("dialog");
  await expect(dialog).toContainText("Tartak Stary Dąb");
  await page.screenshot({ path: "test-results/real-files-company.png" });
  await dialog.getByRole("radio", { name: /Pracownia Cicha Sowa/ }).check();
  await dialog.getByLabel("NIP", { exact: true }).fill("0051203316");
  await dialog.getByRole("button", { name: /^Dodaj firmę/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(screen.getByRole("heading", { name: "TD/2026/12/41" })).toBeVisible();
  await page.screenshot({ path: "test-results/real-files-added.png" });
  await page.reload();
  await expect(card).toContainText("Wczytane pliki: 1 z 2");

  await page.getByTestId("files").setInputFiles([sample("cost-bakery.pdf"), sample("new-company.pdf")]);
  await send(page, "Ile to razem?");
  const again = page.getByRole("article", { name: "Faktury" }).last();
  await expect(again).toContainText("cost-bakery.pdf: ta faktura już jest w biurze, nic nie dodałem.");
  await expect(again).toContainText("Tylko faktury z wysłanych plików");
  await expect(again).toContainText("4920,00 zł brutto");
  await expect(again.getByRole("region", { name: "Faktury z wysłanych plików" })).toBeVisible();
  await page.screenshot({ path: "test-results/real-files-question.png" });
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/real-files-phone.png" });
  await page.goto("/graphs?agent=invoices");
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByText("/api/agent/files")).toBeVisible();
  await page.screenshot({ path: "test-results/real-files-graph.png", fullPage: true });
});
