import { expect, type Page, test } from "@playwright/test";
import { answers, CHANGED_ORDER, NEW_CUSTOMER, WITHDRAWN } from "./answers.ts";
import { AUTH_URL, CUSTOMER } from "./setup.ts";

/** The same order twice would be refused as already open, so each test asks for another number of reams. */
const orderOf = (reams: number) => `Zamawiam ${reams} ryz papieru z recyklingu A4 80 g, dostawa na adres firmy. Wilk Consulting, marek.wilk@wilk-consulting.example.com`;
const section = (page: Page, name: string) => page.getByRole("navigation", { name: "Sekcje" }).getByRole("button", { name });
const asking = (page: Page) => page.getByRole("region", { name: "Czy wysłać to zamówienie?" });
const list = (page: Page, name = "Prośby o zamówienie") => page.getByRole("region", { name, exact: true });
const box = (page: Page) => page.getByRole("textbox", { name: "Wiadomość do asystenta" });

async function send(page: Page, text: string) {
  await box(page).fill(text);
  await box(page).press("Enter");
}

async function order(page: Page, reams: number) {
  await page.goto("/");
  await send(page, orderOf(reams));
  await asking(page).getByRole("button", { name: "Potwierdzam" }).click();
  const heading = page.getByRole("heading", { name: /^Prośba o zamówienie OR-/ });
  await expect(heading).toBeVisible();
  return /OR-\w+/.exec((await heading.textContent())!)![0];
}

const isTooWide = (page: Page) => page.evaluate(() => [document.documentElement, ...document.querySelectorAll("main, main *")].some((box) => box.scrollWidth > box.clientWidth + 1 && ["auto", "scroll"].includes(getComputedStyle(box).overflowX) && !box.matches(".chips, .tabs, .canvas, .legend")) || document.documentElement.scrollWidth > innerWidth);

test("a guest is asked to sign in, and a customer sees the assistant without the back office", async ({ browser }) => {
  const guest = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await guest.goto("/");
  await expect(guest.getByRole("link", { name: "Przejdź do logowania" })).toHaveAttribute("href", new RegExp(`^${AUTH_URL}/login\\?to=`));
  const customer = await (await browser.newContext({ storageState: CUSTOMER })).newPage();
  await customer.goto("/");
  await expect(box(customer)).toBeEnabled();
  await expect(customer.getByRole("navigation")).toHaveCount(0);
});

test("a panel that did not open says why and opens at the next try", async ({ page }) => {
  await page.route("**/api/config", (route) => route.fulfill({ status: 503, json: { error: "Baza nie odpowiada" } }), { times: 1 });
  await page.goto("/");
  await expect(page.getByRole("alert")).toHaveText("Baza nie odpowiada");
  await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(box(page)).toBeEnabled();
});

test("the mode chosen in another app holds here, a new one shows at once, and the language changes the whole page", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "agent-hub.mode", value: "dark", url: baseURL! }]);

  await page.goto("/");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-mode", "dark");
  await expect(root).toHaveAttribute("lang", "pl");
  await page.getByText("Konto", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Ciemny" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Jasny" }).click();
  await expect(root).toHaveAttribute("data-mode", "light");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.getByRole("button", { name: "English" }).click();
  await expect(root).toHaveAttribute("lang", "en");
  await expect(page.getByRole("button", { name: "Back office" })).toBeVisible();
  await expect(root).toHaveAttribute("data-mode", "light");
});

test("the confirmation shows the whole order, waits through a change of section, and a double click sends one decision", async ({ page }) => {
  await page.goto("/");
  await send(page, orderOf(20));
  const card = asking(page);
  for (const text of ["Wilk Consulting, Warszawa", "marek.wilk@wilk-consulting.example.com", "adres firmy z konta", "faktura VAT", "Papier ksero z recyklingu A4 80 g", "20 ryz × 20,40 zł", "408,00 zł", "501,84 zł", "Do wysłania"]) await expect(card).toContainText(text);
  await expect(box(page)).toBeDisabled();
  await section(page, "Przepływ").click();
  await expect(card).toBeHidden();
  await section(page, "Asystent zamówień").click();
  await expect(card).toBeVisible();

  const decisions: string[] = [];
  page.on("request", (request) => { if (request.url().endsWith("/api/chat")) decisions.push(request.postData()!); });
  await card.getByRole("button", { name: "Potwierdzam" }).evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(page.getByText("Prośba o zamówienie jest wysłana.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Prośba o zamówienie OR-/ })).toHaveCount(1);
  expect(decisions).toHaveLength(1);
});

test("a cancelled order sends nothing", async ({ page }) => {
  await page.goto("/");
  await send(page, orderOf(21));
  const waiting = section(page, "Zaplecze").getByLabel(/^otwarte/);
  const before = await waiting.textContent();
  await asking(page).getByRole("button", { name: "Anuluj" }).click();
  await expect(page.getByText("Zamówienie anulowane. Nic nie zostało wysłane.")).toBeVisible();
  await expect(page.getByText("Dobrze, nic nie wysyłam.")).toBeVisible();
  await page.reload();
  await expect(waiting).toHaveText(before!);
});

test("the confirmation says what a change does and that a new customer gets an account and a receipt", async ({ page }) => {
  await page.route("**/api/chat", answers(CHANGED_ORDER));
  await page.goto("/");
  await send(page, "Dopisz 5 markerów i wyślij na Prostą 5");
  const change = page.getByRole("region", { name: "Czy zmienić zamówienie OR-TEST01?" });
  for (const text of ["Nowy adres dostawy", "Prosta 5, 00-838 Warszawa", "Dotychczas:", "Dochodzi", "Marker permanentny", "Już w prośbie", "Papier ksero A4", "zamiast 04.01.2027"]) await expect(change).toContainText(text);
  await expect(change.getByRole("button")).toHaveText(["Potwierdzam zmianę", "Nie zmieniaj"]);

  await page.unroute("**/api/chat");
  await page.route("**/api/chat", answers(NEW_CUSTOMER));
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Nowa rozmowa" }).click();
  await send(page, "Zamawiam 2 ryzy");
  for (const text of ["Pracownia Lipa, Kraków", "Ewa Lipa", "tel. 600 100 200", "paragon", "powstanie konto klienta", "Bez NIP-u"]) await expect(asking(page)).toContainText(text);
});

test("a new chat and a new language ask before they throw a conversation away", async ({ page }) => {
  const asked: string[] = [];
  let agree = false;
  page.on("dialog", (dialog) => { asked.push(dialog.message()); void (agree ? dialog.accept() : dialog.dismiss()); });
  const fresh = page.getByRole("button", { name: "Nowa rozmowa" });
  await page.goto("/");
  await send(page, orderOf(32));
  await expect(asking(page)).toBeVisible();
  await fresh.click();
  expect(asked.pop()).toContain("czeka na Twoje potwierdzenie");
  await asking(page).getByRole("button", { name: "Anuluj" }).click();
  await expect(page.getByText("Dobrze, nic nie wysyłam.")).toBeVisible();

  await page.getByText("Konto", { exact: true }).click();
  await page.getByRole("button", { name: "English" }).click();
  expect(asked.pop()).toContain("ta rozmowa zniknie");
  await expect(page.locator("html")).toHaveAttribute("lang", "pl");
  await expect(page.getByText("Dobrze, nic nie wysyłam.")).toBeVisible();
  await page.keyboard.press("Escape");

  await box(page).fill("Jeszcze jedno");
  await fresh.click();
  expect(asked.pop()).toContain("Wpisana wiadomość zniknie");
  await expect(box(page)).toHaveValue("Jeszcze jedno");
  await box(page).fill("");
  await fresh.click();
  expect(asked).toHaveLength(0);
  await expect(page.getByRole("heading", { name: "Dzień dobry! W czym możemy pomóc?" })).toBeVisible();

  await send(page, orderOf(33));
  await asking(page).getByRole("button", { name: "Anuluj" }).click();
  await expect(page.getByText("Dobrze, nic nie wysyłam.")).toBeVisible();
  agree = true;
  await page.getByText("Konto", { exact: true }).click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  expect(asked).toHaveLength(1);
});

const warning = (page: Page) => page.getByText("Nie wiadomo, czy zamówienie doszło do Northdesk.");
const openRequests = async (page: Page) => ((await (await page.request.get("/api/order-requests")).json()) as { id: string }[]).map(({ id }) => id);

/** Cuts the next answer after the first piece that holds the text, as a lost connection does. */
async function cutAfter(page: Page, text: string) {
  await page.evaluate((last) => {
    const { fetch } = window;
    window.fetch = async (...asked) => {
      window.fetch = fetch;
      const pieces = (await (await fetch(...asked)).text()).split(/(?<=\n\n)/);
      const kept = pieces.slice(0, pieces.findIndex((piece) => piece.includes(last)) + 1);
      return new Response(new ReadableStream({
        async start(controller) {
          for (const piece of kept) controller.enqueue(new TextEncoder().encode(piece));
          await new Promise((done) => setTimeout(done, 100));
          controller.error(new TypeError("network error"));
        },
      }), { headers: { "content-type": "text/event-stream" } });
    };
  }, text);
}

test("an order that never reached Northdesk: the warning stays, no retry, and asking about recent orders works", async ({ page }) => {
  await page.goto("/");
  await send(page, orderOf(27));
  await expect(asking(page)).toBeVisible();
  const before = await openRequests(page);
  await page.route("**/api/chat", (route) => route.abort(), { times: 1 });
  await asking(page).getByRole("button", { name: "Potwierdzam" }).click();
  await expect(warning(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Ponów" })).toHaveCount(0);
  await page.getByRole("button", { name: "Zapytaj o ostatnie zamówienia" }).click();
  await expect(page.getByText(/^Otwarte prośby: /)).toBeVisible();
  await expect(warning(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Zapytaj o ostatnie zamówienia" })).toHaveCount(0);
  expect(await openRequests(page)).toEqual(before);
});

test("a confirmation that the server refuses says that nothing was sent, and the talk goes on", async ({ page }) => {
  await page.goto("/");
  await send(page, orderOf(34));
  await expect(asking(page)).toBeVisible();
  const before = await openRequests(page);
  await page.route("**/api/chat", (route) => {
    const body = route.request().postDataJSON() as { messages: { parts: { approval?: { signature?: string } }[] }[] };
    for (const part of body.messages.at(-1)!.parts) if (part.approval) part.approval.signature = "AAAA";
    return route.continue({ postData: JSON.stringify(body) });
  }, { times: 1 });
  await asking(page).getByRole("button", { name: "Potwierdzam" }).click();
  await expect(page.getByRole("alert")).toHaveText(/^Ta karta straciła ważność, więc nic nie zostało wysłane/);
  await expect(warning(page)).toHaveCount(0);
  expect(await openRequests(page)).toEqual(before);
  await send(page, "Halo?");
  await expect(page.getByText("W czym jeszcze pomóc?")).toBeVisible();
  expect(await openRequests(page)).toEqual(before);
});

test("a withdrawn request shows its card", async ({ page }) => {
  await page.route("**/api/chat", answers(WITHDRAWN));
  await page.goto("/");
  await send(page, "Wycofaj prośbę OR-TEST01");
  await expect(page.getByText("Prośba OR-TEST01 została wycofana.")).toBeVisible();
});

test("an order that reached Northdesk while its answer was lost is found, and no later message sends it again", async ({ page }) => {
  await page.goto("/");
  await send(page, orderOf(28));
  await expect(asking(page)).toBeVisible();
  const before = await openRequests(page);
  await page.route("**/api/chat", async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await asking(page).getByRole("button", { name: "Potwierdzam" }).click();
  await expect(warning(page)).toBeVisible();
  const after = await openRequests(page);
  expect(after).toHaveLength(before.length + 1);
  await send(page, "Halo?");
  await expect(page.getByText("W czym jeszcze pomóc?")).toBeVisible();
  await page.getByRole("textbox", { name: "Wiadomość do asystenta" }).fill("Pokaż moje ostatnie zamówienia");
  await expect(page.getByRole("button", { name: "Wyślij", exact: true })).toBeEnabled();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^Otwarte prośby: /)).toContainText(after.find((id) => !before.includes(id))!);
  expect(await openRequests(page)).toEqual(after);
});

test("an answer cut after the order was made keeps its card, offers no retry, and the talk goes on", async ({ page }) => {
  await page.goto("/");
  await send(page, orderOf(29));
  await expect(asking(page)).toBeVisible();
  await cutAfter(page, "tool-output-available");
  await asking(page).getByRole("button", { name: "Potwierdzam" }).click();
  await expect(page.getByRole("alert")).toContainText("Odpowiedź urwała się");
  await expect(page.getByRole("heading", { name: /^Prośba o zamówienie OR-/ })).toBeVisible();
  await expect(warning(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ponów" })).toHaveCount(0);
  const sent = await openRequests(page);
  await send(page, "Halo?");
  await expect(page.getByText("W czym jeszcze pomóc?")).toBeVisible();
  expect(await openRequests(page)).toEqual(sent);
});

test("an answer cut in the middle of a look-up can be tried again or left for another message", async ({ page }) => {
  await page.goto("/");
  await cutAfter(page, "tool-input-available");
  await send(page, orderOf(31));
  await expect(page.getByRole("button", { name: "Ponów" })).toBeVisible();
  await send(page, "Halo?");
  await expect(asking(page)).toBeVisible();
});

test("staff accept and reject requests beside the list, and the decided one stays on the screen", async ({ page }) => {
  const [first, second] = [await order(page, 23), await order(page, 24)];
  await section(page, "Zaplecze").click();
  const desk = list(page);
  await expect(desk.getByRole("button", { name: /OR-/ }).first()).toHaveAttribute("aria-current", "true");
  await desk.getByRole("button", { name: first }).click();
  const shown = page.getByRole("article", { name: `Prośba o zamówienie ${first}` });
  for (const text of ["Wilk Consulting", "CUS-0000", "e-mail jest na koncie", "ul. Złota 44, 00-120 Warszawa", "wszystko z magazynu", "PAP-A4-R80", "577,12 zł"]) await expect(shown).toContainText(text);
  const sent: string[] = [];
  page.on("request", (request) => { if (request.url().endsWith("/decide")) sent.push(request.url()); });
  await shown.getByRole("button", { name: "Przyjmij" }).dblclick();
  await expect(shown.getByRole("status")).toContainText("przyjęta");
  expect(sent).toHaveLength(1);

  await desk.getByRole("button", { name: second }).click();
  const other = page.getByRole("article", { name: `Prośba o zamówienie ${second}` });
  await other.getByRole("button", { name: "Odrzuć" }).click();
  await expect(other.getByText(`Odrzucić prośbę ${second}?`)).toBeVisible();
  await other.getByRole("button", { name: "Nie", exact: true }).click();
  await expect(other.getByRole("button", { name: "Odrzuć" })).toBeFocused();
  expect(sent).toHaveLength(1);
  await other.getByRole("button", { name: "Odrzuć" }).click();
  await other.getByRole("button", { name: "Tak, odrzuć" }).click();
  await expect(other.getByRole("status")).toContainText("odrzucona");
  await other.getByRole("button", { name: "Następna prośba" }).click();
  await expect(page.getByRole("article").getByRole("button", { name: "Przyjmij" })).toBeVisible();
});

test("a request that changed meanwhile is not decided", async ({ page }) => {
  const id = await order(page, 25);
  await section(page, "Zaplecze").click();
  await list(page).getByRole("button", { name: id }).click();
  await page.route("**/decide", (route) => route.fulfill({ status: 409, json: { error: "Klient zmienił prośbę" } }), { times: 1 });
  await page.getByRole("article").getByRole("button", { name: "Przyjmij" }).click();
  await expect(page.getByRole("alert")).toContainText("Klient zmienił prośbę");
  await expect(page.getByRole("article").getByRole("button", { name: "Przyjmij" })).toBeEnabled();
});

test("a recount goes from the stock to the count, and what is typed stays until it is sent", async ({ page }) => {
  await page.goto("/");
  await section(page, "Zaplecze").click();
  const part = (name: string | RegExp) => page.getByRole("navigation", { name: "Części zaplecza" }).getByRole("button", { name });
  await part("Magazyn").click();
  await page.getByRole("searchbox").fill("WRI-HL-YEL");
  await expect(page.getByText("produkty: 1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Zgłoś przeliczenie/ }).click();
  const reason = page.getByRole("textbox", { name: /Dlaczego trzeba przeliczyć/ });
  await reason.fill("Półka wygląda na pustą");
  await section(page, "Asystent zamówień").click();
  await section(page, "Zaplecze").click();
  await expect(reason).toHaveValue("Półka wygląda na pustą");
  let asked = false;
  page.once("dialog", (dialog) => { asked = dialog.type() === "beforeunload"; void dialog.dismiss(); });
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => asked).toBe(true);
  await page.getByRole("button", { name: "Wyślij zgłoszenie" }).click();
  await expect(page.getByText("zgłoszono przeliczenie")).toBeVisible();

  await part("Przeliczenia: 1").click();
  await expect(list(page, "Zgłoszenia przeliczenia")).toContainText(/na stanie \d+/);
  const shown = page.getByRole("article");
  await expect(shown).toContainText("Półka wygląda na pustą");
  await shown.getByRole("spinbutton", { name: "Policzona ilość" }).fill("12");
  await shown.getByRole("button", { name: "Zapisz wynik" }).click();
  await expect(shown.getByRole("status")).toContainText("policzono 12");
});

test("a phone shows the list, then the details, then the list again, and nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  expect(await isTooWide(page)).toBe(false);
  await send(page, orderOf(26));
  await expect(asking(page)).toBeVisible();
  expect(await isTooWide(page)).toBe(false);
  await asking(page).getByRole("button", { name: "Potwierdzam" }).click();
  const id = /OR-\w+/.exec((await page.getByRole("heading", { name: /^Prośba o zamówienie OR-/ }).textContent())!)![0];
  await section(page, "Zaplecze").click();
  await expect(page.getByRole("article")).toBeHidden();
  expect(await isTooWide(page)).toBe(false);
  await list(page).getByRole("button", { name: id }).click();
  await expect(page.getByRole("heading", { name: "Wilk Consulting" })).toBeFocused();
  await expect(list(page)).toBeHidden();
  expect(await isTooWide(page)).toBe(false);
  await page.getByRole("button", { name: "Lista" }).click();
  await expect(list(page).getByRole("button", { name: id })).toBeFocused();
  await page.getByRole("button", { name: "Magazyn" }).click();
  await expect(page.getByRole("searchbox")).toBeVisible();
  expect(await isTooWide(page)).toBe(false);
});

const areas = (page: Page, label: string, name: string | RegExp) => page.getByRole("navigation", { name: label }).getByRole("button", { name });

test("a recorded conversation stands beside the judge's verdicts, and a verdict shows the turns it rests on", async ({ page }) => {
  const paid: string[] = [];
  page.on("request", (request) => { if (/evaluate|suggestions/.test(request.url())) paid.push(request.url()); });
  await page.route(/\/api\/quality\/conversations\/[^/?]+$/, async (route) => {
    const response = await route.fetch();
    const detail = await response.json();
    const [rule] = await (await page.request.get("/api/quality/rules")).json();
    detail.evaluations = [{ id: "EV-1", conversationId: detail.conversation.id, judge: { provider: "test", model: "sędzia" }, judgedAt: "2026-12-30T10:00:00.000Z", score: 0, verdicts: [{ ruleId: rule.id, ruleVersion: rule.version, outcome: "broken", probability: 0.9, evidenceTurns: [2] }] }];
    await route.fulfill({ response, json: detail });
  });
  await page.goto("/");
  await section(page, "Jakość").click();
  await list(page, "Rozmowy").getByRole("button").nth(1).click();
  const verdicts = page.getByRole("region", { name: "Oceny sędziego" });
  const talk = page.getByRole("region", { name: "Zapis rozmowy" });
  await expect(talk).toBeVisible();
  await expect(verdicts).toContainText("Złamane: 1, dotrzymane: 0");
  await verdicts.getByRole("button", { name: "wypowiedź 2" }).click();
  await expect(talk.locator(".marked")).toHaveCount(1);
  await expect(talk.locator(".marked")).toHaveAttribute("data-turn", "2");
  const answer = verdicts.getByRole("group", { name: /^Poprawna odpowiedź/ }).first().getByRole("button", { name: "złamana" });
  const was = await answer.getAttribute("aria-pressed");
  if (was !== "true") await answer.click();
  await expect(answer).toHaveAttribute("aria-pressed", "true");
  expect(paid).toEqual([]);
});

test("unsaved edits of a rule and a scenario live through a change of section, and nothing drops them without a question", async ({ page }) => {
  const asked: string[] = [];
  let agree = false;
  page.on("dialog", (dialog) => { asked.push(dialog.type() === "beforeunload" ? "closing" : dialog.message()); void (agree ? dialog.accept() : dialog.dismiss()); });
  await page.goto("/");
  await section(page, "Jakość").click();
  await areas(page, "Części jakości", /^Złote zasady/).click();
  const rules = list(page, "Złote zasady");
  await page.getByRole("article").getByRole("button", { name: "Edytuj" }).click();
  const ruleTitle = page.getByRole("textbox", { name: "Tytuł" });
  await ruleTitle.fill("Zmieniona zasada");
  await rules.locator("li button").nth(3).click();
  expect(asked.splice(0)).toEqual([expect.stringContaining("niezapisane zmiany")]);
  await areas(page, "Części jakości", "Rozmowy").click();
  await section(page, "Scenariusze").click();

  await list(page, "Scenariusze").getByRole("button", { name: /SCN-002/ }).click();
  await page.getByRole("button", { name: "Edytuj" }).click();
  const title = page.getByRole("textbox", { name: "Tytuł", exact: true });
  await title.fill("Zmieniony scenariusz");
  await list(page, "Scenariusze").getByRole("button", { name: /SCN-003/ }).click();
  await page.getByRole("button", { name: "Nowy", exact: true }).click();
  await page.getByRole("button", { name: "Anuluj" }).click();
  expect(asked.splice(0)).toHaveLength(3);
  await areas(page, "Części scenariuszy", /^Serie/).click();
  await areas(page, "Części scenariuszy", "Scenariusze").click();
  await section(page, "Jakość").click();
  await areas(page, "Części jakości", /^Złote zasady/).click();
  await expect(ruleTitle).toHaveValue("Zmieniona zasada");
  await section(page, "Scenariusze").click();
  await expect(title).toHaveValue("Zmieniony scenariusz");
  expect(asked).toEqual([]);

  await page.close({ runBeforeUnload: true });
  await expect.poll(() => asked.splice(0)).toEqual(["closing"]);
  agree = true;
  await list(page, "Scenariusze").getByRole("button", { name: /SCN-003/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: /^5 tonerów magenta/ })).toBeVisible();
  await list(page, "Scenariusze").getByRole("button", { name: /SCN-002/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: /^3 niszczarki/ })).toBeVisible();
  expect(asked).toHaveLength(1);
});

test("a scenario is checked, reviewed and saved, and a talk with the model starts only after a yes", async ({ page }) => {
  const runs: string[] = [];
  page.on("request", (request) => { if (/\/runs?$/.test(request.url()) && request.method() === "POST") runs.push(request.postData()!); });
  const questions: string[] = [];
  page.on("dialog", (dialog) => { questions.push(dialog.message()); void dialog.dismiss(); });
  await page.goto("/");
  await section(page, "Scenariusze").click();
  await page.getByRole("searchbox", { name: "Szukaj scenariusza" }).fill("SCN-004");
  const row = list(page, "Scenariusze").getByRole("button");
  await expect(row).toHaveCount(1);
  await row.click();
  const note = page.getByRole("textbox", { name: /^Notatka/ });
  await note.fill("Termin jest dobry");
  await page.getByRole("button", { name: "Sprawdź narzędzia" }).click();
  await expect(row).toContainText("narzędzia: zaliczone");
  await expect(note).toHaveValue("Termin jest dobry");
  await page.getByText("Sprawdź rozmowę", { exact: true }).click();
  await page.getByRole("button", { name: /^Rozmowa z modelem/ }).click();
  expect(questions).toEqual([expect.stringContaining("Kontynuować?")]);
  expect(runs).toHaveLength(1);
  expect(runs[0]).not.toContain("model");
  await page.getByRole("button", { name: "Zatwierdź" }).click();
  await expect(row).toContainText("zatwierdzony");

  await page.getByRole("button", { name: "Edytuj" }).click();
  await page.getByRole("textbox", { name: "Tytuł", exact: true }).fill("30 ryz papieru, dostawa w drodze");
  await page.getByRole("button", { name: "Zapisz i sprawdź narzędzia" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "30 ryz papieru, dostawa w drodze" })).toBeVisible();
  await expect(row).toContainText("30 ryz papieru, dostawa w drodze");
});

test("on a phone quality, scenarios and the diagram fit, and a box of the diagram shows its details", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await section(page, "Jakość").click();
  await list(page, "Rozmowy").getByRole("button").first().click();
  await page.getByRole("button", { name: "Oceny sędziego" }).click();
  await expect(page.getByRole("region", { name: "Oceny sędziego" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Zapis rozmowy" })).toBeHidden();
  expect(await isTooWide(page)).toBe(false);
  await section(page, "Scenariusze").click();
  expect(await isTooWide(page)).toBe(false);
  await list(page, "Scenariusze").getByRole("button", { name: /SCN-005/ }).click();
  expect(await isTooWide(page)).toBe(false);
  await page.getByRole("button", { name: "Edytuj" }).click();
  await expect(page.getByRole("textbox", { name: "Tytuł", exact: true })).toBeVisible();
  expect(await isTooWide(page)).toBe(false);

  await section(page, "Przepływ").click();
  const canvas = page.getByRole("group", { name: /^Schemat/ });
  await expect(canvas.locator("svg")).toBeVisible();
  expect(await canvas.evaluate((box) => box.scrollWidth > box.clientWidth)).toBe(true);
  await canvas.getByRole("button", { name: /^requestOrder/ }).click();
  const details = page.getByRole("heading", { level: 2, name: "requestOrder" });
  await expect(details).toBeInViewport();
  await page.getByRole("button", { name: "Przebieg", exact: true }).click();
  await page.getByRole("button", { name: "Dalej" }).click();
  await expect(page.locator("[aria-current=step]")).toBeInViewport();
  expect(await isTooWide(page)).toBe(false);
});
