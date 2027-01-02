import { readFile } from "node:fs/promises";
import { request } from "node:http";
import { expect, type Page, test } from "@playwright/test";

const AGENTS = "http://127.0.0.1:3042";
const stats = async (page: Page) => (await page.request.get(`${AGENTS}/stats`)).json();
const say = async (page: Page, text: string) => {
  await expect(page.getByRole("button", { name: "Wyślij" })).toBeVisible();
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).fill(text);
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).press("Enter");
};
const answers = (page: Page, agent: string) => page.getByRole("article", { name: agent });
let problems: string[] = [];

test.beforeEach(async ({ page }) => {
  await page.request.get(`${AGENTS}/reset`);
  problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) problems.push(m.text()); });
  await page.goto("/");
});
test.afterEach(() => expect(problems).toEqual([]));

test("one conversation goes through three agents and survives a reload", async ({ page }) => {
  await say(page, "Potrzebuję 30 ryz papieru A4");
  await expect(answers(page, "Zamówienia z hurtowni").getByRole("region", { name: "Dostępność" })).toBeVisible();
  await say(page, "Komputer do gier do 9000 zł");
  await expect(page.getByTestId("build")).toHaveCount(2);
  await page.getByRole("button", { name: "Zmieniaj ten zestaw" }).click();
  await say(page, "Zrób to ciszej");
  await expect(page.getByText(/Zmieniłem jeden zestaw|nie zmienił żadnej części/)).toBeVisible();
  expect((await stats(page)).bodies.at(-1).body.selected).toBe("Cichy i z zapasem");
  await say(page, "Pokaż działkę 326201_1.4119.16/9");
  await page.getByRole("button", { name: "Otwórz działkę" }).click();
  await expect(page.frameLocator("iframe").getByRole("heading")).toHaveText("Edytor 326201_1.4119.16/9");
  await page.reload();
  await expect(page.getByRole("article")).toHaveCount(8);
  await expect(page.getByRole("button", { name: "Otwórz działkę" })).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("a text is corrected on a card, and the graph of the run comes from the agent", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await say(page, "Popraw błędy: Wczoraj poszłem do sklepu po 2 chleby i masło");
  const card = page.getByRole("region", { name: "Poprawiony tekst" });
  await expect(card).toContainText("Wczoraj poszedłem do sklepu");
  await card.getByRole("button", { name: "Kopiuj" }).click();
  await expect(card.getByRole("button", { name: "Skopiowane" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Wczoraj poszedłem do sklepu po 2 chleby i masło");
  await card.getByRole("button", { name: "Przejrzyj poprawki" }).click();
  await expect(page.getByRole("dialog", { name: "Okno tekstu" }).locator(".prose del")).toHaveText("poszłem");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Przebieg", exact: true }).click();
  await page.getByRole("link", { name: "Pokaż na grafie" }).click();
  await page.getByRole("button", { name: /^Poprawianie / }).click();
  await expect(page.locator(".node.walked").first()).toBeVisible();
});

test("an order is sent only after the confirmation on the card", async ({ page }) => {
  await say(page, "Zamawiam ten papier");
  await page.getByRole("button", { name: "Anuluj" }).click();
  await expect(page.getByText("nic nie zostało wysłane")).toBeVisible();
  expect((await stats(page)).orders).toBe(0);
  await say(page, "Jednak zamawiam");
  await page.getByRole("button", { name: "Potwierdzam" }).click();
  await expect(page.getByRole("region", { name: /Prośba o zamówienie OR-/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Potwierdzam" })).toHaveCount(0);
  expect((await stats(page)).orders).toBe(1);
});

test("the plot editor beside the chat knows when the agent works and says which layout is open", async ({ page }) => {
  await say(page, "Pokaż działkę 326201_1.4119.16/9");
  await page.getByRole("button", { name: "Otwórz działkę" }).click();
  await page.getByRole("button", { name: "Z prawej" }).click();
  const panel = page.getByRole("dialog", { name: "Okno działki" });
  const editor = page.frameLocator("iframe");
  await page.evaluate(() => { const heard: unknown[] = []; Object.assign(window, { heard }); addEventListener("message", (e) => heard.push(e.data.variant)); });
  await expect(editor.locator("#version")).not.toBeEmpty();
  const version = await editor.locator("#version").textContent();
  await say(page, "Odczytaj plan działki");
  await expect(page.getByText("Odczytałem parametry planu")).toBeVisible();
  await expect(editor.locator("#version")).not.toHaveText(version!);
  await page.request.get(`${AGENTS}/parcel/confirm`);
  await page.getByRole("button", { name: "Ułóż warianty" }).click();
  await expect(page.getByText("Gotowe warianty")).toBeVisible();
  await editor.getByRole("button", { name: "Wariant 2" }).click();
  // The frame is another process, so its message arrives a moment after the click.
  await expect.poll(() => page.evaluate(() => (window as unknown as { heard: unknown[] }).heard.at(-1))).toBe(1);
  await say(page, "Przesuń taras wolno");
  await expect(editor.getByRole("status")).toHaveText("Agent pracuje");
  await expect.poll(async () => (await stats(page)).bodies.at(-1).body).toMatchObject({ text: "Przesuń taras wolno", selected: 1 });
  await page.getByRole("button", { name: /^Zatrzymaj/ }).click();
  await expect(editor.getByRole("status")).toBeEmpty();
  await expect.poll(async () => (await stats(page)).aborted).toBe(1);
  await panel.getByRole("button", { name: "Zamknij okno" }).click();
  await page.getByRole("button", { name: "Otwórz działkę" }).first().click();
  await expect(editor.getByRole("heading")).toBeVisible();
});

/** The editor takes the height of the window, not only what a browser gives an empty frame. */
const fills = (page: Page, part = 0.6) => expect.poll(async () => (await page.locator("iframe").boundingBox())!.height / page.viewportSize()!.height).toBeGreaterThan(part);

test("the plot opens on the whole screen without loading again, and a change written there goes to its agent", async ({ page }) => {
  await say(page, "Pokaż działkę 326201_1.4119.16/9");
  await page.getByRole("button", { name: "Otwórz działkę" }).click();
  await page.getByRole("button", { name: "Z prawej" }).click();
  const editor = page.frameLocator("iframe");
  await expect(editor.locator("#version")).not.toBeEmpty();
  const before = (await stats(page)).bodies.length;
  await editor.locator("body").evaluate((body) => { body.dataset.kept = "yes"; });
  await fills(page);
  const small = (await page.locator("iframe").boundingBox())!.width;
  await page.getByRole("button", { name: "Pełny ekran" }).click();
  expect((await page.locator("iframe").boundingBox())!.width).toBeGreaterThan(small * 1.3);
  await fills(page);
  await page.screenshot({ path: "test-results/plot-whole-screen.png" });
  await page.getByLabel("Co zmienić").fill("Mniej kostki, więcej zieleni");
  await page.getByRole("dialog").getByRole("button", { name: "Wyślij" }).click();
  await expect.poll(async () => (await stats(page)).bodies.slice(before).map((b: { body: { text: string } }) => b.body.text)).toEqual(["Mniej kostki, więcej zieleni"]);
  await expect(page.getByLabel("Co zmienić")).toHaveValue("");
  await page.getByRole("button", { name: "Z prawej" }).click();
  await expect(page.getByLabel("Co zmienić")).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Okno działki" })).toBeVisible();
  await expect(editor.locator("body")).toHaveAttribute("data-kept", "yes");
  await fills(page);
});

const file = (name: string, content = "%PDF-1.7 made up") => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(content) });
test("a file goes to the agent as it comes, whole also above 10 MB, and a stranger is refused before sending it", async ({ page, baseURL }) => {
  const size = 12_000_000;
  await page.request.get(`${AGENTS}/invoices/large`);
  const cookie = (await page.context().cookies()).map(({ name, value }) => `${name}=${value}`).join("; ");
  const sending = (name: string, headers: Record<string, string>) => {
    const out = request(`${baseURL}/api/files?name=${name}`, { method: "POST", headers: { "Content-Type": "application/octet-stream", "Content-Length": size, ...headers } });
    const answer = new Promise<number>((done, fail) => out.on("response", (response) => { response.resume(); done(response.statusCode!); }).on("error", fail));
    out.write(Buffer.alloc(1_000_000, "a"));
    return { out, answer };
  };
  const stranger = sending("obcy.pdf", {});
  expect(await stranger.answer).toBe(401);
  stranger.out.on("error", () => {}).destroy();

  const mine = sending("moja.pdf", { cookie });
  await expect.poll(async () => (await stats(page)).begun).toEqual(["moja.pdf"]);
  expect((await stats(page)).files).toEqual([]);
  mine.out.end(Buffer.alloc(size - 1_000_000, "a"));
  expect(await mine.answer).toBe(200);
  expect((await stats(page)).files).toMatchObject([{ name: "moja.pdf", size }]);
});

/** As the browser gives files that a person drags from a folder or copies. */
const give = (page: Page, how: "drop" | "paste", name: string) => page.evaluate(([how, name]) => {
  const data = new DataTransfer();
  data.items.add(new File(["%PDF-1.7 made up"], name!, { lastModified: 1 }));
  if (how === "paste") document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  else for (const type of ["dragover", "drop"]) document.body.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }));
}, [how, name]);

test("files are added with the button, by dropping and by pasting, and go without a word to the agent that takes them", async ({ page }) => {
  await expect(page.getByText(/Pliki: PDF, JPG, JPEG, PNG, WEBP do 8 MB, XML do 1 MB/)).toBeVisible();
  const picked = page.getByRole("list", { name: "Pliki do wysłania" });
  await page.getByTestId("files").setInputFiles([file("faktura.xml", "<a/>"), file("zbędna.pdf"), file("umowa.docx"), file("duża.xml", "x".repeat(1_000_001))]);
  await give(page, "drop", "zepsuta.xml");
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).focus();
  await give(page, "paste", "obca.xml");
  await expect(picked.getByRole("listitem")).toHaveCount(6);
  await expect(picked.getByRole("listitem").filter({ hasText: "umowa.docx" })).toContainText("nikt nie przyjmuje");
  await expect(picked.getByRole("listitem").filter({ hasText: "duża.xml" })).toContainText("Limit to 1 MB");
  await picked.getByRole("button", { name: "Usuń plik: zbędna.pdf" }).click();
  await page.getByTestId("files").setInputFiles(Array.from({ length: 8 }, (_, at) => file(`${at}.pdf`)));
  await expect(picked.getByRole("listitem").filter({ hasText: "7.pdf" })).toContainText("Najwyżej naraz: 10");
  for (const at of [0, 1, 2, 3, 4, 5, 6]) await picked.getByRole("button", { name: `Usuń plik: ${at}.pdf` }).click();
  await expect(picked.getByRole("listitem").filter({ hasText: "7.pdf" })).toHaveText("7.pdf✕");
  await picked.getByRole("button", { name: "Usuń plik: 7.pdf" }).click();
  await page.screenshot({ path: "test-results/files-picked.png" });
  expect((await stats(page)).files).toEqual([]);
  await page.getByRole("button", { name: "Wyślij" }).click();

  const sent = page.getByRole("list", { name: "Wysłane pliki" });
  await expect(sent.getByRole("listitem")).toHaveText(["faktura.xml", "zepsuta.xml", "obca.xml"]);
  await expect(picked).toHaveCount(0);
  const card = answers(page, "Faktury").getByRole("region", { name: /^Kwarcowa Piekarnia/ });
  await expect(card).toContainText("Wczytane pliki: 1 z 3");
  expect((await stats(page)).bodies.at(-1)).toMatchObject({ path: "/invoices/api/agent/chat", body: { text: "", files: [{ name: "faktura.xml" }, { name: "zepsuta.xml" }, { name: "obca.xml" }] } });
  await expect(page.getByText("Zły agent?")).toHaveCount(0);
  await card.getByRole("button", { name: "obca.xml" }).click();
  await expect(page.frameLocator("iframe").getByRole("heading")).toHaveText(/ import [\w-]{36}$/);
  await page.screenshot({ path: "test-results/files-answer.png" });

  await page.reload();
  await expect(sent.getByRole("listitem")).toHaveText(["faktura.xml", "zepsuta.xml", "obca.xml"]);
  await page.getByRole("link", { name: "Wszystkie rozmowy" }).click();
  await expect(page.getByRole("list", { name: "Lista rozmów" }).getByRole("link", { name: /^faktura\.xml, zepsuta\.xml, obca\.xml/ }).first()).toBeVisible();
});

test("a file that two agents take goes by its words or its name, and otherwise the page asks before it sends anything", async ({ page }) => {
  await page.request.get(`${AGENTS}/parcel/files`);
  await page.reload();
  await expect(page.getByText(/Pliki: PDF, JPG, JPEG, PNG, WEBP do 8 MB, XML do 1 MB$/)).toBeVisible();
  await page.getByTestId("files").setInputFiles([file("skan.pdf")]);
  await page.getByRole("button", { name: "Wyślij" }).click();
  const asked = page.getByRole("group", { name: "Dla kogo są te pliki?" });
  await expect(asked.getByRole("button")).toHaveText(["Działki", "Faktury"]);
  await page.screenshot({ path: "test-results/files-asked.png" });
  expect((await stats(page)).files).toEqual([]);
  await expect(page.getByRole("article")).toHaveCount(0);
  await asked.getByRole("button", { name: "Działki" }).click();
  await expect(answers(page, "Działki").getByRole("button", { name: "Otwórz działkę" })).toBeVisible();
  expect((await stats(page)).bodies.at(-1)).toMatchObject({ path: "/parcel/api/agent/chat", body: { text: "", files: [{ name: "skan.pdf" }] } });

  await page.getByTestId("files").setInputFiles([file("faktura maj.pdf")]);
  await page.getByRole("button", { name: "Wyślij" }).click();
  await expect(answers(page, "Faktury")).toHaveCount(1);
  await page.getByTestId("files").setInputFiles([file("inny.pdf")]);
  await say(page, "Zaprojektuj ogród na tej działce");
  await expect(page.getByRole("list", { name: "Wysłane pliki" })).toHaveCount(3);
  await expect.poll(async () => (await stats(page)).bodies.at(-1)).toMatchObject({ path: "/parcel/api/agent/chat", body: { text: "Zaprojektuj ogród na tej działce", files: [{ name: "inny.pdf" }] } });

  await page.getByTestId("files").setInputFiles(["1", "2", "3", "4"].map((at) => file(`mapa ${at}.pdf`)));
  await page.getByRole("button", { name: "Wyślij" }).click();
  await expect(page.getByRole("list", { name: "Pliki do wysłania" }).getByRole("listitem").first()).toContainText("Najwyżej naraz: 3");
});

test("a document of a plot is not sent to another agent when the one for plots does not take files", async ({ page }) => {
  await page.getByTestId("files").setInputFiles([file("wypis i wyrys.pdf")]);
  await page.getByRole("button", { name: "Wyślij" }).click();
  await expect(page.getByRole("list", { name: "Pliki do wysłania" })).toContainText("Agent „Działki” nie przyjmuje teraz plików");
  expect((await stats(page)).files).toEqual([]);
});

test("the largest file reaches its agent whole", async ({ page }) => {
  await page.getByTestId("files").setInputFiles([{ name: "skan.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(8_000_000, "made up ") }]);
  await page.getByRole("button", { name: "Wyślij" }).click();
  await expect(page.getByRole("list", { name: "Wysłane pliki" })).toContainText("skan.pdf");
  expect((await stats(page)).files).toMatchObject([{ name: "skan.pdf", size: 8_000_000 }]);
});

test("a file that the agent refuses stays by the field with the reason, and the others go with the words", async ({ page }) => {
  const picked = page.getByRole("list", { name: "Pliki do wysłania" });
  await page.getByTestId("files").setInputFiles([file("awaria.pdf")]);
  await say(page, "Ile to razem?");
  await expect(picked.getByRole("listitem")).toContainText("To nie jest plik XML");
  await expect(page.getByRole("textbox", { name: "Wiadomość", exact: true })).toHaveValue("Ile to razem?");
  await expect(page.getByRole("article")).toHaveCount(0);
  await page.getByTestId("files").setInputFiles([file("dobra.pdf")]);
  await page.getByRole("button", { name: "Wyślij" }).click();
  await expect(page.getByRole("list", { name: "Wysłane pliki" }).getByRole("listitem")).toHaveText(["dobra.pdf"]);
  await expect(picked.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("textbox", { name: "Wiadomość", exact: true })).toHaveValue("");
  await expect.poll(async () => (await stats(page)).bodies.at(-1)?.body).toMatchObject({ text: "Ile to razem?", files: [{ name: "dobra.pdf" }] });
});

test("files go also from the field of the window on the whole screen, and the chat fits a phone with them", async ({ page }) => {
  await say(page, "Czego brakuje w fakturach Kwarcowej Piekarni?");
  await page.getByRole("button", { name: "Otwórz faktury" }).click();
  const dialog = page.getByRole("dialog", { name: "Okno faktur" });
  await give(page, "drop", "z-panelu.pdf");
  await expect(dialog.getByRole("list", { name: "Pliki do wysłania" })).toContainText("z-panelu.pdf");
  await page.screenshot({ path: "test-results/files-wide.png" });
  await dialog.getByRole("button", { name: "Wyślij" }).click();
  await expect(dialog.getByRole("list", { name: "Pliki do wysłania" })).toHaveCount(0);
  await expect(dialog.getByRole("status").filter({ hasText: "obca.xml" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Zapytaj o faktury")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByTestId("files").setInputFiles([file("bardzo-długa-nazwa-pliku-z-fakturą-za-energię-elektryczną-grudzień-2026.pdf"), file("umowa.docx")]);
  await expect(page.getByRole("list", { name: "Pliki do wysłania" }).getByRole("listitem")).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/files-phone.png" });
});

test("an answer about Invoices has a card, and the window shows what it is about, also after a click and on the whole screen", async ({ page }) => {
  await say(page, "Czego brakuje w fakturach Kwarcowej Piekarni?");
  const card = page.getByRole("region", { name: "Kwarcowa Piekarnia · listopad 2026" });
  await expect(card.getByText("Do wyjaśnienia: 2")).toBeVisible();
  await card.getByRole("button", { name: "Otwórz faktury" }).click();
  await page.getByRole("button", { name: "Z prawej" }).click();
  const panel = page.getByRole("dialog", { name: "Okno faktur" });
  await expect(panel.getByText("Odpowiedź o: Kwarcowa Piekarnia · listopad 2026")).toBeVisible();
  const screen = page.frameLocator("iframe");
  await expect(screen.getByRole("heading")).toHaveText("2026-11 lista");
  await screen.locator("body").evaluate((body) => { body.dataset.kept = "yes"; });
  await card.getByRole("button", { name: "Telekom Świerszcz" }).click();
  await expect(screen.getByRole("heading")).toHaveText(/^2026-11 faktura/);

  await page.getByRole("button", { name: "Pełny ekran" }).click();
  await expect(page.getByRole("dialog").getByText("Odpowiedź o: Kwarcowa Piekarnia · listopad 2026")).toBeVisible();
  await page.getByLabel("Zapytaj o faktury").fill("a koszty według kategorii?");
  await page.getByRole("dialog").getByRole("button", { name: "Wyślij" }).click();
  await expect(screen.getByRole("heading")).toHaveText("2026-11 lista");
  await expect(page.getByRole("dialog").getByRole("status").filter({ hasText: "8357,97" })).toBeVisible();
  expect((await stats(page)).bodies.map((b: { path: string }) => b.path)).toEqual(["/invoices/api/agent/chat", "/invoices/api/agent/chat"]);
  await fills(page);
  await page.keyboard.press("Escape");
  await expect(screen.locator("body")).toHaveAttribute("data-kept", "yes");
});

test("an open window waits for a click when another answer comes, and each card brings its own back", async ({ page }) => {
  await say(page, "Czego brakuje w fakturach Kwarcowej Piekarni?");
  const invoices = page.getByRole("dialog", { name: "Okno faktur" });
  const plot = page.getByRole("dialog", { name: "Okno działki" });
  const cards = page.getByRole("region", { name: "Kwarcowa Piekarnia" });
  await cards.getByRole("button", { name: "Otwórz faktury" }).click();
  await page.getByRole("button", { name: "Z lewej" }).click();
  await say(page, "Pokaż działkę 326201_1.4119.16/9");
  await expect(page.getByRole("button", { name: "Otwórz działkę" })).toBeVisible();
  await expect(invoices).toBeVisible();
  await page.getByRole("button", { name: "Otwórz działkę" }).click();
  await expect(plot).toHaveAttribute("aria-modal", "false");
  await expect(page.locator("iframe")).toHaveCount(1);
  await cards.getByRole("button", { name: "Otwórz faktury" }).click();
  await expect(invoices).toBeVisible();
  await expect(plot).toHaveCount(0);
  await page.getByRole("button", { name: "Zamknij okno" }).click();
  await expect(page.locator("iframe")).toBeHidden();
});

test("Stop ends the agent's work, and the run is saved as stopped", async ({ page }) => {
  await say(page, "papier wolno");
  await expect.poll(async () => (await stats(page)).bodies.length).toBe(1);
  await page.getByRole("button", { name: /^Zatrzymaj/ }).click();
  await expect.poll(async () => (await stats(page)).aborted).toBe(1);
  await expect(page.getByText("Zatrzymane. Ta odpowiedź może być niepełna.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Zatrzymane. Ta odpowiedź może być niepełna.")).toBeVisible();
  await say(page, "Potrzebuję papieru");
  await expect(page.getByRole("region", { name: "Dostępność" })).toBeVisible();
  await page.goto("/runs");
  await expect(page.getByRole("row").nth(2)).toContainText("zatrzymane");
});

test("the monitoring shows work at hand, and then its time, tokens and cost", async ({ page }) => {
  await say(page, "papier wolno");
  await expect.poll(async () => (await stats(page)).bodies.length).toBe(1);
  await page.getByText("Konto", { exact: true }).click();
  await page.getByRole("link", { name: "Monitoring" }).click();
  const now = page.getByRole("region", { name: "Teraz" });
  await expect(now.getByRole("row", { name: /Zamówienia z hurtowni w toku/ })).toBeVisible();
  await expect(now).toContainText("1 z 2 zajęte");
  await page.goBack();
  await page.getByRole("button", { name: /^Zatrzymaj/ }).click();
  await say(page, "Pokaż działkę 326201_1.4119.16/9");
  await expect(page.getByRole("button", { name: "Otwórz działkę" })).toBeVisible();
  await page.goto("/monitoring");
  await page.getByRole("button", { name: "Dziś" }).click();
  await expect(page.getByRole("region", { name: "Zdrowie" }).getByRole("row", { name: /^Działki/ })).toContainText(" s");
  const cost = page.getByRole("region", { name: "Tokeny i koszt" });
  await expect(page.getByRole("group", { name: "Czy teraz wszystko działa?" })).toContainText(/Wszystko działa.*sprawdzone o \d.*Odpowiada 5 z 5 agentów, sprawdzone o \d/);
  await expect(page.getByRole("group", { name: "Ile to kosztowało?" })).toContainText(/co najmniej 0,0285.*Kwota jest niepełna. Wywołania bez znanej ceny:\s1\./);
  await cost.getByRole("button", { name: "Do czego" }).click();
  await expect(cost.getByRole("row", { name: /^Działki: układanie wariantów/ })).toBeVisible();
  await cost.getByRole("button", { name: "Model" }).click();
  await expect(cost.getByRole("row", { name: /^claude-code:opus/ })).toContainText("0,75");
  await expect(cost.getByRole("row", { name: /^google:made-up/ })).toContainText("nieznany");
  await expect(cost.getByRole("row", { name: /gpt-6.1-terra/ })).toHaveCount(0);
  await cost.getByLabel("Licz też testy modeli (wywołania: 1)").check();
  await expect(cost.getByRole("row", { name: /gpt-6.1-terra/ })).toBeVisible();
  await page.screenshot({ path: "test-results/monitoring.png", fullPage: true });
  await cost.screenshot({ path: "test-results/costs.png" });
});

test("the monitoring says that all works only when everything has just answered", async ({ page }) => {
  const works = page.getByRole("group", { name: "Czy teraz wszystko działa?" });
  await page.route("**/api/agents", async (route) => {
    const answer = await (await route.fetch()).json();
    await route.fulfill({ json: { ...answer, agents: answer.agents.map((one: { id: string }) => (one.id === "parcel" ? { ...one, up: false, modelReady: false } : one)) } });
  });
  await page.goto("/monitoring");
  await expect(works.getByRole("alert")).toHaveText("Nie wszystko działaDziałki: nie odpowiada.");
  await expect(works).toContainText("Odpowiada 4 z 5 agentów");

  await page.route("**/api/agents", (route) => route.fulfill({ status: 500, json: { error: "Test" } }));
  await page.reload();
  await expect(works).toContainText("Nie wiadomo");
  await expect(works).toContainText("Agenci: brak odpowiedzi.");
  await expect(works).not.toContainText("Wszystko działa");
  await page.unroute("**/api/agents");

  await page.clock.install();
  await page.reload();
  await expect(works).toContainText("Wszystko działa");
  await page.route("**/api/monitoring", () => {});
  await page.clock.runFor(20_000);
  await expect(works).toContainText(/Nie wiadomo.*Kolejka i worker: ostatnia odpowiedź o \d/);
});

test("the log shows only errors when asked, and a failed run ends where it broke", async ({ page }) => {
  await say(page, "Papier, awaria");
  await expect(page.getByText("Northdesk nie dokończył odpowiedzi.").first()).toBeVisible();
  await say(page, "Potrzebuję papieru");
  await expect(page.getByRole("region", { name: "Dostępność" })).toBeVisible();
  await page.goto("/monitoring");
  await page.getByRole("button", { name: "Dziś" }).click();
  await page.getByRole("link", { name: "Zobacz przebiegi z błędem" }).click();
  await expect(page).toHaveURL("/runs?wrong=1&days=1");
  await expect(page.getByLabel("Tylko błędy")).toBeChecked();
  await expect(page.getByRole("button", { name: "Dziś" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("row", { name: /^błąd Papier, awaria/ }).first()).toBeVisible();
  await expect(page.getByRole("row", { name: /Potrzebuję papieru/ })).toHaveCount(0);
  await page.getByLabel("Tylko błędy").uncheck();
  await expect(page.getByRole("row", { name: /^gotowe Potrzebuję papieru/ }).first()).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Papier, awaria" }).first().click();
  const way = page.getByRole("region", { name: "Droga odpowiedzi" }).getByRole("listitem");
  await expect(way.first()).toContainText("Papier, awaria");
  await expect(way.last()).toContainText(/Wynik: błąd.*Northdesk nie dokończył odpowiedzi/);
  expect((await page.request.get("/api/runs?days=5")).status()).toBe(400);

  await page.goto("/runs");
  await page.getByRole("main").getByRole("link", { name: "Potrzebuję papieru" }).first().click();
  await expect(way.filter({ hasText: "Agent sprawdza dostępność" })).toHaveCount(1);
  await expect(page.getByText("checkAvailability")).toBeHidden();
  await page.getByText("Nazwy wewnętrzne kroków").click();
  await expect(page.getByText("checkAvailability")).toBeVisible();
});

test("the agent goes on after the page is closed, and the page shows its work again", async ({ page }) => {
  await say(page, "papier wolno");
  await expect.poll(async () => (await stats(page)).bodies.length).toBe(1);
  await page.goto("/runs");
  await expect(page.getByRole("row").nth(1)).toContainText("w toku");
  expect((await stats(page)).aborted).toBe(0);
  await page.goto("/conversations");
  const talk = page.getByRole("list", { name: "Lista rozmów" }).getByRole("listitem").filter({ hasText: "papier wolno" }).first();
  await expect(talk).toContainText("agent pracuje");
  await talk.getByRole("link").click();
  await expect(page.getByRole("status")).toContainText("agent pracuje");
  await page.getByRole("button", { name: /^Zatrzymaj/ }).click();
  await expect(page.getByText("Zatrzymane. Ta odpowiedź może być niepełna.")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(2);
});

test("two matters in one message: two blocks, each with its own Stop, and writing goes on", async ({ page }) => {
  await say(page, "Zamów papier wolno i złóż komputer do gier do 9000 zł");
  await expect(page.getByRole("article")).toHaveCount(3);
  await expect(page.getByRole("article").nth(1)).toHaveAccessibleName("Zamówienia z hurtowni");
  await expect(page.getByRole("article").nth(1)).toContainText("Sprawa: „Zamów papier wolno”");
  await expect(answers(page, "Składanie komputera").getByTestId("build")).toHaveCount(2);
  await expect(answers(page, "Zamówienia z hurtowni").getByRole("status")).toContainText("agent pracuje");
  await say(page, "A macie toner?");
  await expect(page.getByRole("article").nth(4).getByRole("status")).toContainText("Czeka, aż ten agent skończy");
  await page.getByRole("button", { name: /^Zatrzymaj/ }).first().click();
  await expect(page.getByRole("article").nth(1)).toContainText("Zatrzymane.");
  await expect(page.getByRole("article").nth(4)).toContainText("Mamy ten papier");
  await expect(page.getByRole("status")).toHaveCount(0);
});

test("a card waits for a decision while another agent works, and its own agent asks for the decision first", async ({ page }) => {
  await say(page, "Zamawiam ten papier");
  await expect(page.getByRole("button", { name: "Potwierdzam" })).toBeVisible();
  await say(page, "Komputer do gier do 9000 zł");
  await expect(page.getByTestId("build")).toHaveCount(2);
  await say(page, "Jeszcze toner do drukarki");
  await expect(page.getByRole("article").last()).toContainText("czeka na Twoją decyzję");
  await page.getByRole("button", { name: "Potwierdzam" }).click();
  await expect(page.getByRole("region", { name: /Prośba o zamówienie OR-/ })).toBeVisible();
  await page.getByRole("button", { name: "Wyślij ponownie" }).click();
  await expect(page.getByRole("article").last()).toContainText("Mamy ten papier");
  expect((await stats(page)).orders).toBe(1);
});

test("a confirmation stopped halfway is not sent again by itself", async ({ page }) => {
  await say(page, "Zamawiam ten papier wolno");
  await page.getByRole("button", { name: "Potwierdzam" }).click();
  await expect.poll(async () => (await stats(page)).orders).toBe(1);
  await page.reload();
  await expect(answers(page, "Zamówienia z hurtowni")).toContainText("Zamówienie…");
  await page.getByRole("button", { name: /^Zatrzymaj/ }).click();
  await expect(page.getByText("Zatrzymane.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Zatrzymane.")).toBeVisible();
  await expect(answers(page, "Zamówienia z hurtowni")).toContainText("Nie wiadomo, czy zamówienie doszło do Northdesk.");
  await expect(page.getByRole("button", { name: "Składanie komputera" })).toHaveCount(0);
  await page.waitForTimeout(500);
  expect((await stats(page)).orders).toBe(1);
});

test("the page connects again after the hub answered with an error", async ({ page }) => {
  await say(page, "Potrzebuję papieru");
  await expect(answers(page, "Zamówienia z hurtowni")).toContainText("Mamy ten papier");
  let refused = 0;
  await page.route("**/events", (route) => (++refused <= 2 ? route.fulfill({ status: 503, json: { error: "away" } }) : route.fallback()));
  await page.reload();
  await expect(page.getByText("Hub nie odpowiada.")).toBeVisible();
  await expect(answers(page, "Zamówienia z hurtowni")).toContainText("Mamy ten papier");
  await expect(page.getByText("Hub nie odpowiada.")).toHaveCount(0);
  expect(refused).toBe(3);
});

test("a card of an answer that failed cannot be confirmed", async ({ page }) => {
  await say(page, "Zamawiam ten papier, awaria");
  await expect(page.getByText("ta karta jest już nieaktywna")).toBeVisible();
  await expect(page.getByRole("button", { name: "Potwierdzam" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Spróbuj ponownie" })).toBeVisible();
  expect((await stats(page)).orders).toBe(0);
});

test("the hub answers for itself: its services, and a button that goes straight to the right agent", async ({ page }) => {
  await say(page, "Witaj, jakie usługi oferujesz?");
  const hub = answers(page, "Hub");
  await expect(hub).toContainText("dobiera części do komputera");
  await expect(hub).not.toContainText("nikt");
  await hub.getByRole("button", { name: "Potrzebuję 30 ryz papieru A4" }).click();
  await expect(answers(page, "Zamówienia z hurtowni").getByRole("region", { name: "Dostępność" })).toBeVisible();
  await hub.getByRole("button", { name: "Zła odpowiedź" }).click();
  await page.getByLabel("Co było nie tak?").fill("za długo");
  await page.getByRole("button", { name: "Dodaj do poprawy" }).click();
  await page.goto("/evals");
  const row = page.getByRole("region", { name: "Do poprawy" }).getByRole("listitem").filter({ hasText: "jakie usługi" });
  await row.getByRole("button", { name: "Utwórz przypadek testowy" }).click();
  await expect(row).toContainText("przypadek zapisany");
  await row.getByRole("button", { name: "Poprawione" }).click();
});

test("no agent fits: the user hands the message over, marks the answer and opens the run", async ({ page }) => {
  await say(page, "Jaka jest jutro pogoda?");
  await expect(answers(page, "Hub")).toContainText("Tym nikt w zespole się nie zajmuje");
  expect((await stats(page)).bodies).toHaveLength(0);
  await answers(page, "Hub").getByText("Zły agent?").click();
  await answers(page, "Hub").getByRole("button", { name: "Zamówienia z hurtowni" }).click();
  await expect(answers(page, "Zamówienia z hurtowni")).toBeVisible();
  await expect(answers(page, "Hub")).toHaveCount(0);
  const saved = page.waitForResponse((r) => r.request().method() === "PATCH");
  await page.getByRole("button", { name: "Zła odpowiedź" }).click();
  await expect(page.getByRole("button", { name: "Zła odpowiedź" })).toHaveAttribute("aria-pressed", "true");
  await saved;
  await page.getByRole("link", { name: "Przebieg", exact: true }).click();
  await expect(page.getByRole("main")).toContainText("zła odpowiedź");
  await page.getByRole("link", { name: "Pokaż na grafie" }).click();
  await page.getByRole("button", { name: "Tool", exact: true }).click();
  await expect(page.locator(".node.walked")).toHaveCount(2);
});

test("agents and scores", async ({ page }) => {
  await page.goto("/agents");
  await expect(page.getByRole("region", { name: "Składanie komputera" })).toContainText("działa");
  await expect(page.getByRole("region", { name: "Tłumaczenie i korekta" })).toContainText("claude-code:haiku");
  await expect(page.getByRole("link", { name: /^Gatunki roślin/ })).toHaveCount(1);
  await expect(page.getByRole("link", { name: /^Gatunki roślin/ })).toHaveAttribute("href", "http://127.0.0.1:3042/parcel/species");
  await page.goto("/evals");
  await expect(page.getByRole("row", { name: /B-1/ })).toContainText("90%");
  const cases = page.getByRole("region", { name: "Składanie komputera" });
  await expect(cases).toContainText("Bez błędu: 13 z 13 przypadków z wynikiem. Bez wyniku: 2.");
  await expect(cases.getByRole("row")).toHaveCount(0);
  await cases.getByText("Pokaż wszystkie przypadki").click();
  await expect(cases.getByRole("row", { name: /mam 3000 zł/ })).toContainText("bez wyniku");
});

test("the agents' page does not say who works when the check fails", async ({ page }) => {
  await page.goto("/agents");
  const main = page.getByRole("main");
  const answer = main.getByRole("status");
  await expect(answer).toContainText(/Działa 5 z 5 agentów.*Sprawdzone o \d/);
  await page.route("**/api/agents", (route) => route.fulfill({ status: 500, json: { error: "Test" } }));
  await main.getByRole("button", { name: "Sprawdź teraz" }).click();
  await expect(answer).toContainText(/Nie wiadomo, kto działa.*Ostatnia odpowiedź przyszła o \d/);
  await expect(answer).not.toContainText("5 z 5");
  await expect(main.getByRole("heading", { name: "Składanie komputera: ostatnio działa" })).toBeVisible();

  await page.reload();
  await expect(answer).toHaveText("Nie wiadomo, kto działa");
  await page.unroute("**/api/agents");
  await main.getByRole("button", { name: "Sprawdź teraz" }).click();
  await expect(answer).toContainText("Działa 5 z 5 agentów");
});

test("graphs: the recorded example plays to the end, and a box shows its links", async ({ page }) => {
  await page.goto("/graphs");
  await page.getByRole("button", { name: "Składanie komputera" }).click();
  await expect(page.getByLabel("Rozmowa lub przebieg")).toBeVisible();
  await page.getByLabel("Tempo").selectOption("2");
  const steps = page.locator(".flow-steps button");
  const count = await steps.count();
  await steps.nth(count - 2).click();
  await expect(page.locator(".flow-count")).toHaveText(`${count - 1} / ${count}`);
  await page.getByRole("button", { name: "Odtwórz" }).click();
  await expect(page.locator(".flow-count")).toHaveText(`${count} / ${count}`);
  await expect(page.getByRole("button", { name: "Od nowa" })).toBeVisible();
  await page.getByRole("button", { name: /^checkBuild/ }).click();
  await expect(page.getByRole("region", { name: "checkBuild" })).toContainText("src/lib/rules.ts");
});

test("the page of graphs says that the graph can be moved exactly when a part of it is cut", async ({ page }) => {
  await page.goto("/graphs");
  const note = page.getByText("Graf nie mieści się tu w całości");
  const frame = page.locator(".flow-scroll");
  const seen = new Set<boolean>();
  const check = async () => {
    await expect(frame).toBeVisible();
    const isCut = await frame.evaluate((one) => one.scrollWidth > one.clientWidth);
    await expect(note).toBeVisible({ visible: isCut });
    seen.add(isCut);
  };
  await check();
  await page.getByRole("button", { name: "Zwiń listę" }).click();
  await check();
  for (const width of [1300, 1200, 1100, 950, 850, 380]) {
    await page.setViewportSize({ width, height: 900 });
    await check();
  }
  expect(seen.size).toBe(2);
});

test("on a phone the monitoring keeps each date in one line", async ({ page }) => {
  await say(page, "Potrzebuję papieru");
  await expect(page.getByRole("region", { name: "Dostępność" })).toBeVisible();
  await page.setViewportSize({ width: 380, height: 800 });
  await page.goto("/monitoring");
  const date = page.getByRole("table", { name: "Zadania według dni" }).getByText(/^\d{4}-\d\d-\d\d$/).first();
  expect(await date.evaluate((one) => one.getClientRects().length)).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test("a bad answer: the reason goes to the list to fix, and one click makes a test case", async ({ page }) => {
  await say(page, "Potrzebuję papieru");
  await page.getByRole("button", { name: "Zła odpowiedź" }).click();
  await page.getByLabel("Co było nie tak?").fill("nie podał ceny");
  await page.getByRole("button", { name: "Dodaj do poprawy" }).click();
  await expect(page.getByLabel("Co było nie tak?")).toHaveCount(0);
  await page.goto("/evals");
  const row = page.getByRole("region", { name: "Do poprawy" }).getByRole("listitem").filter({ hasText: "nie podał ceny" });
  await row.getByRole("button", { name: "Utwórz przypadek testowy" }).click();
  await expect(row).toContainText("przypadek zapisany");
  await row.getByRole("button", { name: "Poprawione" }).click();
  await expect(row).toHaveCount(0);
  const cases = JSON.parse(await readFile("test-results/cases/northdesk.json", "utf8"));
  expect(cases.at(-1)).toMatchObject({ text: "Potrzebuję papieru", wrong: "nie podał ceny" });
});

test("a plot is picked on the map in the window, and later changed for another one", async ({ page }) => {
  await say(page, "Zaprojektuj ogród na mojej działce");
  await page.getByRole("button", { name: "Otwórz mapę" }).click();
  await page.getByRole("button", { name: "Z prawej" }).click();
  const panel = page.getByRole("dialog", { name: "Okno działki" });
  const editor = page.frameLocator("iframe");
  await expect(panel.getByText("Wybierz działkę")).toBeVisible();
  await expect(editor.getByRole("heading", { name: /^Mapa/ })).toBeVisible();
  await expect(editor.locator("#version")).not.toBeEmpty();
  await fills(page);
  await page.getByRole("button", { name: "Pełny ekran" }).click();
  await editor.getByRole("button", { name: "Wariant 1" }).click();
  await expect(page.getByText("Działka 326201_1.4119.16/9: 1039 m²")).toHaveCount(2);
  await page.getByRole("button", { name: "Z prawej" }).click();
  await expect(editor.getByRole("heading", { name: "Edytor 326201_1.4119.16/9" })).toBeVisible();
  await panel.getByRole("button", { name: "Inna działka" }).click();
  await expect(panel.getByText("Wybierz działkę")).toBeVisible();
  await panel.getByRole("button", { name: "Zamknij okno" }).click();
  await page.getByRole("button", { name: "Otwórz mapę" }).click();
  await expect(panel).toBeVisible();
});

test("on a phone the list of conversations and the plot open over the chat", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await say(page, "Pokaż działkę 326201_1.4119.16/9");
  await expect(page.getByRole("dialog", { name: "Okno działki" })).toHaveCount(0);
  await page.getByRole("button", { name: "Otwórz działkę" }).click();
  await expect(page.frameLocator("iframe").getByRole("heading")).toBeVisible();
  await fills(page);
  await page.screenshot({ path: "test-results/phone-plot.png" });
  await page.getByRole("button", { name: "Zamknij okno" }).click();
  await page.getByRole("link", { name: "Nowa rozmowa" }).click();
  await expect(page.getByRole("heading", { name: /^(Od czego zaczniemy|Nic na Ciebie nie czeka|Czeka|Biurko)/ })).toBeVisible();
  await say(page, "Potrzebuję papieru");
  await expect(page.getByRole("region", { name: "Dostępność" })).toBeVisible();
  await page.getByRole("button", { name: "Zła odpowiedź" }).click();
  await page.screenshot({ path: "test-results/phone-chat.png" });
  await page.getByRole("button", { name: "Menu i rozmowy" }).click();
  await page.getByRole("link", { name: "Wszystkie rozmowy" }).click();
  await page.screenshot({ path: "test-results/phone-list.png" });
  await page.getByRole("list", { name: "Lista rozmów" }).getByRole("link", { name: /^Pokaż działkę/ }).first().click();
  await expect(page.getByText("Działka 326201_1.4119.16/9: 1039 m²")).toBeVisible();
  for (const path of ["/", "/conversations", "/artifacts", "/runs", "/monitoring", "/log", "/evals", "/graphs", "/agents", "/skills", "/skills/new"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("a skill: written once, given to an agent, changed, restored and switched off", async ({ page }) => {
  await page.getByText("Konto", { exact: true }).click();
  await page.getByRole("link", { name: "Skille" }).click();
  await page.getByRole("link", { name: "Nowy skill" }).click();
  await expect(page.getByText("nie przyjmuje skilli")).toHaveCount(1);
  await expect(page.getByLabel(/^Działki/)).not.toBeChecked();
  await page.getByLabel("Nazwa").fill("Ceny z VAT");
  await page.getByLabel("Kiedy używać").fill("Gdy podajesz cenę");
  await page.getByLabel("Treść").fill("Podawaj też cenę brutto.");
  await page.getByRole("button", { name: "Zapisz skill" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ceny z VAT");
  await expect(page.getByRole("button", { name: "Zapisz jako v2" })).toBeDisabled();

  await page.goto("/");
  await say(page, "Potrzebuję papieru");
  await expect(answers(page, "Zamówienia z hurtowni").getByRole("region", { name: "Dostępność" })).toBeVisible();
  expect((await stats(page)).bodies.at(-1).body.skills).toMatchObject([{ id: "ceny-z-vat", version: 1 }]);

  await page.goto("/skills/ceny-z-vat");
  await page.getByLabel("Treść").fill("Podawaj tylko cenę brutto.");
  await page.getByLabel("Co się zmieniło").fill("bez netto");
  await page.getByRole("button", { name: "Zapisz jako v2" }).click();
  const history = page.getByRole("region", { name: "Historia wersji" }).getByRole("listitem");
  await expect(history).toHaveCount(2);
  await expect(history.first()).toContainText("bez netto");
  await expect(history.last()).toContainText("odpowiedzi: 1");
  await page.screenshot({ path: "test-results/skill.png" });
  await history.last().getByRole("button", { name: "Przywróć" }).click();
  await expect(history).toHaveCount(3);
  await expect(page.getByLabel("Treść")).toHaveValue("Podawaj też cenę brutto.");
  await page.getByLabel("Włączony").uncheck();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("wyłączony");
  await page.goto("/skills");
  await expect(page.getByRole("row", { name: /Ceny z VAT/ })).toContainText("v3");
  await page.screenshot({ path: "test-results/skills.png" });

  await page.goto("/runs");
  await page.screenshot({ path: "test-results/runs.png" });
});

test("a long title of the panel keeps its buttons together in the first row, also on a phone", async ({ page }) => {
  await say(page, "Napisz do Kwarcowej Piekarni wiadomość o uwagach z zeszłego miesiąca");
  await page.getByRole("button", { name: "Popraw albo wyślij" }).click();
  await page.getByRole("button", { name: "Z prawej" }).click();
  const panel = page.getByRole("dialog", { name: "Okno faktur" });
  const title = panel.getByText("Odpowiedź o: Wiadomość do firmy Kwarcowa Piekarnia");
  const [wide, close] = [panel.getByRole("group", { name: "Położenie okna" }), panel.getByRole("button", { name: "Zamknij okno" })];
  const inOneRow = async () => {
    const [text, last, frame] = [(await title.boundingBox())!, (await close.boundingBox())!, (await panel.boundingBox())!];
    expect(last.x).toBeGreaterThanOrEqual(text.x + text.width);
    expect(last.y).toBeLessThan(text.y + text.height);
    expect(frame.x + frame.width - last.x - last.width).toBeLessThan(20);
    return last;
  };
  for (const width of [1440, 1100]) {
    await page.setViewportSize({ width, height: 900 });
    const [{ y, x }, before] = [await inOneRow(), (await wide.boundingBox())!];
    expect(before.y).toBe(y);
    expect(x - before.x - before.width).toBeLessThan(20);
    await page.screenshot({ path: `test-results/panel-title-${width}.png` });
  }
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(title).toBeVisible();
  await expect(wide).toBeHidden();
  await inOneRow();
  await page.screenshot({ path: "test-results/panel-title-390.png" });
});
