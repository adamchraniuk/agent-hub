import { expect, type Page, test } from "@playwright/test";
import { chip, companyOf, finding, history, invoices, monthOf, rows, said, tab, viewOf } from "../../invoice-assistant/e2e/screen";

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
  await expect(companyOf(screen).locator("option:checked")).toHaveText("Kwarcowa Piekarnia");
  await expect(rows(screen).first()).toBeVisible();
  const month = await monthOf(screen).locator("option:checked").textContent();
  await expect(card).toHaveAccessibleName(`Kwarcowa Piekarnia · ${month}`);
  await expect(screen.getByRole("region", { name: "Zapytaj agenta" })).toHaveCount(0);
  await page.screenshot({ path: "test-results/real-invoices.png" });

  await card.getByRole("button", { name: "Opakowania Szary Zając" }).click();
  await expect(screen.getByRole("heading", { name: /OZ\// })).toBeVisible();
  await page.screenshot({ path: "test-results/real-invoices-one.png" });

  await page.getByRole("button", { name: "Pełny ekran" }).click();
  await page.getByLabel("Zapytaj o faktury").fill("a jakie koszty według kategorii?");
  await page.getByRole("dialog").getByRole("button", { name: "Wyślij" }).click();
  await expect(page.getByRole("dialog").getByRole("status").filter({ hasText: "8357,97" })).toBeVisible();
  await expect(screen.getByRole("heading", { name: /OZ\// })).toHaveCount(0);
  await expect(companyOf(screen).locator("option:checked")).toHaveText("Kwarcowa Piekarnia");
  await page.screenshot({ path: "test-results/real-invoices-whole.png" });
  await page.getByRole("button", { name: "Z prawej" }).click();
  await page.screenshot({ path: "test-results/real-invoices-sums.png" });

  const waiting = invoices(screen).filter({ hasText: "Do sprawdzenia" });
  await expect(waiting).not.toHaveCount(0);
  const before = await waiting.count();
  await send(page, "Zatwierdź wszystkie faktury");
  await expect(page.getByText(/^Tego nie robię/)).toBeVisible();
  await page.getByRole("button", { name: "Otwórz faktury" }).last().click();
  await expect(chip(screen, /^Do sprawdzenia/)).toHaveAttribute("aria-pressed", "true");
  await expect(waiting).toHaveCount(before);
});

const first = (page: Page) => page.getByRole("list", { name: "Co na Ciebie czeka" }).getByRole("listitem");
const waited = async (page: Page) => Number(/\d+/.exec((await page.getByRole("heading", { level: 1 }).textContent())!)?.[0]);
/** The desk shows one matter of the invoices. The ones before the wanted one are put off. */
async function putOffUntil(page: Page, wanted: RegExp) {
  const heading = first(page).getByRole("heading");
  for (let left = 40; left && !wanted.test((await heading.textContent())!); left--) {
    const before = await first(page).getAttribute("data-thing");
    await first(page).locator("summary", { hasText: "Odłóż" }).click();
    await first(page).getByRole("button", { name: "Do jutra" }).click();
    await expect(first(page)).not.toHaveAttribute("data-thing", before!);
  }
  await expect(heading).toHaveText(wanted);
}

test("the desk asks for no Office of a new guest, and later shows the first real matter, which is closed, put off or opened there, and then the next one", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Od czego zaczniemy?");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Od czego zaczniemy?");
  await send(page, "Czego brakuje w fakturach Kwarcowej Piekarni w zeszłym miesiącu?");
  await expect(page.getByRole("region", { name: /^Kwarcowa Piekarnia/ })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Czeka(ją)? na Ciebie \d+ rzeczy$/);
  await expect(first(page)).toHaveCount(1);
  await page.screenshot({ path: "test-results/real-desk.png", fullPage: true });
  const total = () => waited(page);
  await expect(first(page).getByRole("link", { name: `Przejdź do Faktur (${await total()})` })).toBeVisible();

  await putOffUntil(page, /^Brak faktury: /);
  const before = await total();
  const closed = await first(page).getAttribute("data-thing");
  await first(page).getByRole("button", { name: "W porządku…" }).click();
  await page.screenshot({ path: "test-results/real-desk-reasons.png" });
  await page.getByRole("button", { name: "W tym miesiącu nie było faktury" }).click();
  await expect.poll(total).toBe(before - 1);
  await expect(first(page)).not.toHaveAttribute("data-thing", closed!);
  await page.reload();
  await expect.poll(total).toBe(before - 1);

  await putOffUntil(page, /^Faktury do sprawdzenia: \d+$/);
  const count = async () => Number(/: (\d+)/.exec((await first(page).getByRole("heading").textContent())!)![1]);
  const many = await count();
  await first(page).getByRole("button", { name: /^Przejrzyj po kolei/ }).click();
  const screen = page.frameLocator("iframe");
  await expect(tab(screen, "Po kolei")).toHaveAttribute("aria-current", "page");
  await page.screenshot({ path: "test-results/real-desk-queue.png" });
  const matter = screen.getByRole("region", { name: "Po kolei", exact: true }).getByRole("heading", { level: 2 });
  await expect(matter).toBeVisible();
  // The matters with Findings come first, and they are not in the number of this row.
  for (let left = 30; left && !(await matter.textContent())!.startsWith("Zatwierdzić"); left--) await screen.getByRole("button", { name: "Zostaw na później" }).click();
  await screen.getByRole("button", { name: "Zatwierdź", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect.poll(count).toBe(many - 1);
  await page.context().close();
});

test("a Finding closed on the desk stands in the invoices with its reason, and can be opened again there", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await page.goto("/");
  await send(page, "Czego brakuje w fakturach Kwarcowej Piekarni w zeszłym miesiącu?");
  await expect(page.getByRole("region", { name: /^Kwarcowa Piekarnia/ })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Czeka(ją)? na Ciebie \d+ rzeczy$/);
  await putOffUntil(page, /^Brak faktury: /);
  const missing = await first(page).getAttribute("data-thing");
  await first(page).getByRole("button", { name: /^Sprawdź uwagę/ }).click();
  const own = new URL((await page.locator("iframe").getAttribute("src"))!);
  await page.keyboard.press("Escape");
  await first(page).getByRole("button", { name: "W porządku…" }).click();
  await page.getByRole("button", { name: "W tym miesiącu nie było faktury" }).click();
  await expect(page.getByText(/^Oznaczono jako w porządku: /)).toBeVisible();
  await page.goto(`/apps/invoices/list?${new URLSearchParams([...own.searchParams].filter(([name]) => ["company", "month", "finding"].includes(name)))}`);
  const screen = page.frameLocator("iframe");
  await expect(screen.getByText("W tym miesiącu nie było faktury").first()).toBeVisible();
  await screen.getByRole("button", { name: "Otwórz ponownie" }).first().click();
  await expect(screen.getByRole("button", { name: "To jest w porządku…" }).first()).toBeVisible();
  await page.goto("/");
  await expect(first(page)).toHaveAttribute("data-thing", missing!);
  await page.context().close();
});

test("a question about what stands in the documents is answered with the Invoice, which opens in the window", async ({ page }) => {
  await page.goto("/");
  await send(page, "Co jest napisane o reklamacji pudełek?");
  const card = page.getByRole("region", { name: "Wszystkie firmy" });
  await expect(page.getByText(/^W dokumencie jest: „Reklamacje uszkodzonych pudełek/)).toBeVisible();
  const screen = page.frameLocator("iframe");
  await card.getByRole("button", { name: /^OZ\// }).click();
  await expect(screen.getByRole("heading", { name: /OZ\// })).toBeVisible();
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
  await tab(screen, "Raport").click();
  await expect(report.getByText("Zapisany w Artefaktach, wersja 1. Dane się od tego czasu nie zmieniły.")).toBeVisible();
  await page.screenshot({ path: "test-results/real-report-same.png" });

  await report.getByRole("button", { name: /^RL-/ }).click();
  await screen.getByRole("button", { name: "Odrzuć", exact: true }).click();
  await screen.getByRole("button", { name: "Wróć do raportu" }).click();
  await expect(report).toContainText("7719,70");
  await expect(report.getByText("Dane są już inne niż w zapisanym raporcie (wersja 1).")).toBeVisible();
  await page.screenshot({ path: "test-results/real-report-changed.png" });
  await report.getByRole("button", { name: "Zapisz nową wersję" }).click();
  await expect(panel.getByText(/^Zapisane w Artefaktach/)).toContainText("v2");
  await expect(report.getByText("Zapisany w Artefaktach, wersja 2. Dane się od tego czasu nie zmieniły.")).toBeVisible();
  await page.screenshot({ path: "test-results/real-report-saved.png" });

  await panel.getByRole("link", { name: /raport za/ }).click();
  await expect(page.getByRole("region", { name: "Wersja 2" })).toContainText("7719,70");
  await page.screenshot({ path: "test-results/real-report-v2.png" });
  await page.getByRole("button", { name: "Pokaż v1" }).click();
  await expect(page.getByRole("region", { name: "Wersja 1" })).toContainText("8357,97");
  await page.screenshot({ path: "test-results/real-report-v1.png" });

  await page.getByRole("button", { name: "Kontynuuj od v1" }).click();
  await beside(page);
  await expect(companyOf(screen).locator("option:checked")).toHaveText("Kwarcowa Piekarnia");
  await expect(monthOf(screen).locator("option:checked")).not.toHaveText("Wszystkie");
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
  await page.getByRole("list", { name: "Lista artefaktów" }).getByRole("link", { name: /wiadomość/ }).click();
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

test("a person asks for a message in a matter, goes on, and opens the draft when it is ready", async ({ page }) => {
  await page.goto("/");
  await send(page, "Czego brakuje w fakturach Kwarcowej Piekarni w zeszłym miesiącu?");
  await expect(page.getByRole("region", { name: /^Kwarcowa Piekarnia/ }).getByText(/^Do wyjaśnienia: /)).toBeVisible();
  await beside(page);
  const screen = page.frameLocator("iframe");
  await tab(screen, "Po kolei").click();
  const matter = screen.getByRole("region", { name: "Po kolei", exact: true });
  const card = finding(matter, "Kwoty się nie zgadzają");
  await card.getByRole("button", { name: "Napisz do firmy" }).click();
  await expect(said(screen, /^Szkic wiadomości jest gotowy: Kwarcowa Piekarnia/)).toBeVisible();
  await expect(matter).toContainText("Sprawa 1 z");
  await page.screenshot({ path: "test-results/real-letter-ready.png" });
  await card.getByRole("button", { name: "Otwórz szkic" }).click();
  const message = screen.getByRole("region", { name: "Wiadomość do firmy" });
  await expect(message.getByLabel("Treść")).toHaveValue(/Biuro rachunkowe$/);
  await message.getByRole("button", { name: "Wróć do sprawy" }).click();
  await expect(matter).toContainText("Sprawa 1 z");
});

test("the report in the chat says how many Invoices wait for a person, also those without a read date", async ({ page }) => {
  await page.goto("/");
  await send(page, "Przygotuj raport Studia Trzmiel za zeszły miesiąc");
  const screen = page.frameLocator("iframe");
  await beside(page);
  await tab(screen, "Dodaj faktury").click();
  await screen.getByTestId("files").setInputFiles(["samples/cost-bakery.jpg", "e2e/undated.pdf"].map((name) => new URL(`../../invoice-assistant/${name}`, import.meta.url).pathname));
  await expect(history(screen).getByText("Dodana", { exact: true })).toHaveCount(2);
  await page.getByRole("link", { name: "Nowa rozmowa" }).click();
  await expect(page.getByRole("heading", { name: /^(Nic na Ciebie nie czeka|Czeka)/ })).toBeVisible();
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
  await page.getByRole("group", { name: "Dla kogo są te pliki?" }).getByRole("button", { name: "Faktury" }).click();
  await expect(page.getByRole("list", { name: "Wysłane pliki" }).getByRole("listitem")).toHaveText(["cost-bakery.pdf", "new-company.pdf"]);
  const card = page.getByRole("region", { name: /^Kwarcowa Piekarnia/ });
  await expect(card).toContainText("Wczytane pliki: 1 z 2");
  const answer = page.getByRole("article", { name: "Faktury" });
  await expect(answer).toContainText("new-company.pdf: faktura TD/2026/12/41 nie należy do żadnej firmy z Twojego biura. Sprzedawca: Tartak Stary Dąb, nabywca: Pracownia Cicha Sowa.");
  const screen = page.frameLocator("iframe");
  await beside(page);
  await expect(screen.getByRole("heading", { name: /SK\// })).toBeVisible();
  await expect(screen.getByRole("dialog")).toHaveCount(0);
  await page.screenshot({ path: "test-results/real-files.png" });

  await card.getByRole("button", { name: "new-company.pdf" }).click();
  const form = screen.getByRole("region", { name: "Wybór firmy" });
  await expect(form).toContainText("Tartak Stary Dąb");
  await page.screenshot({ path: "test-results/real-files-company.png" });
  await form.getByRole("radio", { name: /Pracownia Cicha Sowa/ }).check();
  await form.getByLabel("NIP", { exact: true }).fill("0051203316");
  await form.getByRole("button", { name: /^Dodaj firmę/ }).click();
  await expect(form).toHaveCount(0);
  await expect(screen.getByRole("heading", { name: /TD\/2026\/12\/41/ })).toBeVisible();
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
