import { expect, type Page, test } from "@playwright/test";
import { history, more, rows, tab, viewOf } from "../../invoice-assistant/e2e/screen";
import { INVOICES_SCREEN, NORTHDESK_PANEL } from "./addresses";

const PHOTO = new URL("../../invoice-assistant/samples/cost-bakery.jpg", import.meta.url).pathname;
const shoot = (page: Page, name: string) => page.screenshot({ path: `test-results/story-${name}.png` });
const send = async (page: Page, text: string) => {
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).fill(text);
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).press("Enter");
};

test("the whole story: an order, its Invoice, Findings, a question, a Month Report, a Company Message and their Artifacts", async ({ page, context }) => {
  test.setTimeout(120_000);
  const office = await context.newPage();
  await office.goto(INVOICES_SCREEN);
  await more(office, "Przywróć dane przykładowe…");
  await office.getByRole("dialog").getByRole("button", { name: "Przywróć", exact: true }).click();
  await expect(office.getByRole("status").filter({ hasText: "Dane przykładowe są znowu takie jak na początku." })).toBeVisible();

  await page.goto("/");
  await send(page, "Zamawiam 20 ryz papieru z recyklingu A4 80 g, dostawa na adres firmy. Wilk Consulting, marek.wilk@wilk-consulting.example.com");
  await expect(page.getByRole("region", { name: "Czy wysłać to zamówienie?" })).toContainText("Wilk Consulting, Warszawa");
  await expect(page.getByRole("region", { name: "Czy wysłać to zamówienie?" })).toContainText("501,84");
  await shoot(page, "1-order");
  await page.getByRole("button", { name: "Potwierdzam" }).click();
  const request = page.getByRole("region", { name: /Prośba o zamówienie OR-/ });
  await expect(request).toBeVisible();
  const order = /OR-(\w+)/.exec((await request.getAttribute("aria-label"))!)![1]!;

  const desk = await context.newPage();
  await desk.goto(NORTHDESK_PANEL);
  await desk.getByRole("button", { name: /^Zaplecze/ }).click();
  await desk.getByRole("button", { name: `OR-${order}` }).click();
  const waiting = desk.getByRole("article").filter({ hasText: `OR-${order}` });
  await expect(waiting).toContainText("Wilk Consulting");
  await shoot(desk, "2-back-office");
  await waiting.getByRole("button", { name: "Przyjmij" }).click();
  await expect(waiting.getByRole("status")).toContainText("przyjęta");

  await office.bringToFront();
  await tab(office, "Dodaj faktury").click();
  await office.getByRole("button", { name: "Z Northdesk" }).click();
  const arrived = history(office).getByRole("button", { name: new RegExp(`^ND/.*/${order}$`) });
  await expect(arrived).toBeVisible();
  await shoot(office, "3-import");
  await arrived.click();
  const invoice = viewOf(office);
  await expect(invoice.getByRole("row", { name: /Papier ksero z recyklingu A4 80 g/ })).toContainText("20 ryza (500 ark.) × 20,40 zł");
  await expect(invoice.getByTestId("total")).toHaveText("Razem408,00 zł93,84 zł501,84 zł");
  await shoot(office, "4-invoice");

  await tab(office, "Dodaj faktury").click();
  await office.getByTestId("files").setInputFiles(PHOTO);
  const photo = history(office).filter({ hasText: "cost-bakery.jpg" });
  await expect(photo.getByText("Dodana", { exact: true })).toBeVisible();
  await photo.getByRole("button").first().click();
  await expect(invoice.getByText("Wartości odczytał model.")).toBeVisible();
  await expect.poll(() => invoice.getByRole("img", { name: "Strona 1" }).evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await shoot(office, "5-photo");

  await page.bringToFront();
  await request.getByRole("link", { name: "Pokaż nić" }).click();
  const papers = page.getByRole("region", { name: "Dokumenty nici" });
  const paper = (name: RegExp) => papers.getByRole("region", { name });
  await expect(paper(/^Twoja prośba/)).toContainText("Zamawiam 20 ryz papieru z recyklingu");
  await expect(paper(/^Zamówienie/)).toContainText("501,84");
  await expect(paper(/^Przyjęcie w Northdesk/)).toContainText("Przyjęte");
  await expect(paper(/^Faktura sprzedaży/)).toContainText(`/${order}`);
  await expect(page.getByText(/^Wszędzie to samo: Zamówienie, Faktura sprzedaży/)).toBeVisible();
  await papers.evaluate((stage) => Promise.all(stage.getAnimations({ subtree: true }).map(({ finished }) => finished)));
  await shoot(page, "trail");
  await page.goBack();
  await page.getByRole("link", { name: "Nowa rozmowa" }).click();
  await expect(page.getByRole("heading", { name: /^(Nic na Ciebie nie czeka|Czeka)/ })).toBeVisible();
  await send(page, "Czego brakuje w fakturach Kwarcowej Piekarni w zeszłym miesiącu?");
  const findings = page.getByRole("region", { name: /^Kwarcowa Piekarnia/ });
  await expect(findings).toContainText("Brak faktury");
  await expect(findings).toContainText("Kwoty się nie zgadzają");
  const screen = page.frameLocator("iframe");
  await findings.getByRole("button", { name: "Otwórz faktury" }).click();
  await page.getByRole("button", { name: "Z prawej" }).click();
  await expect(rows(screen).first()).toBeVisible();
  await shoot(page, "6-question");
  await findings.getByRole("button", { name: "Opakowania Szary Zając" }).click();
  await expect(screen.getByRole("heading", { name: /OZ\// })).toBeVisible();
  await shoot(page, "7-sums");

  await send(page, "Przygotuj raport Kwarcowej Piekarni za zeszły miesiąc");
  await expect(page.getByRole("region", { name: /^Raport: Kwarcowa Piekarnia/ })).toContainText("8357,97");
  await shoot(page, "8-report");

  await send(page, "Napisz do Kwarcowej Piekarni wiadomość o uwagach z zeszłego miesiąca");
  await page.getByRole("button", { name: "Popraw albo wyślij" }).click();
  const letter = screen.getByRole("region", { name: "Wiadomość do firmy" });
  await expect(letter.getByLabel("Treść")).toHaveValue(/Telekom Świerszcz[\s\S]*OZ\/|OZ\/[\s\S]*Telekom Świerszcz/);
  await shoot(page, "9-draft");
  await letter.getByLabel("Temat").fill("Dwie sprawy z zeszłego miesiąca");
  await letter.getByRole("button", { name: "Zapisz zmiany" }).click();
  await expect(page.getByText(/^Zapisane w Artefaktach/)).toContainText("v2");
  await letter.getByRole("button", { name: "Wyślij (symulacja)" }).click();
  await screen.getByRole("dialog").getByRole("button", { name: "Wyślij", exact: true }).click();
  await expect(letter.getByText(/Nic nie opuściło tego komputera/)).toBeVisible();
  await expect(page.getByText(/^Zapisane w Artefaktach/)).toContainText("v3");
  await shoot(page, "10-sent");

  await page.goto("/artifacts");
  await expect(page.getByRole("list", { name: "Lista artefaktów" }).getByRole("link", { name: /Kwarcowa Piekarnia: raport za/ })).toBeVisible();
  await shoot(page, "11-artifacts");
  await page.getByRole("list", { name: "Lista artefaktów" }).getByRole("link", { name: /Kwarcowa Piekarnia: wiadomość/ }).first().click();
  await expect(page.getByRole("region", { name: "Wersja 3" })).toContainText("Wysłana (symulacja)");
  await expect(page.getByRole("region", { name: "Wersja 3" })).toContainText("Dwie sprawy z zeszłego miesiąca");
  await shoot(page, "12-sent-version");
  await page.getByRole("button", { name: "Pokaż v1" }).click();
  await expect(page.getByRole("region", { name: "Wersja 1" })).toContainText("Szkic agenta");
  await shoot(page, "13-first-version");
});
