import { expect, type Page, test } from "@playwright/test";
import { framing, WRITING, WRITING_FRAMED } from "./setup.ts";

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => expect(errors).toEqual([]));

type Where = Pick<Page, "getByRole" | "getByLabel" | "getByText">;
const message = (where: Where) => where.getByRole("region", { name: "Wiadomość do firmy" });
const send = async (where: Where) => {
  await message(where).getByRole("button", { name: "Wyślij (symulacja)" }).click();
  const dialog = where.getByRole("dialog", { name: "Wysłać wiadomość?" });
  await expect(dialog).toContainText("nic nie opuści tego komputera");
  return dialog;
};

test.describe("alone", () => {
  test.use({ storageState: WRITING });
  test.describe.configure({ mode: "serial" });

  test("the agent drafts a message, the person edits it and sends it, and nothing goes to another computer", async ({ page, baseURL }) => {
    const elsewhere: string[] = [];
    page.on("request", (request) => { if (!request.url().startsWith(baseURL!) && !request.url().startsWith("data:")) elsewhere.push(request.url()); });
    await page.goto("/");
    await page.getByLabel("Pytanie").fill("Napisz do Kwarcowej Piekarni wiadomość o uwagach z zeszłego miesiąca");
    await page.getByRole("button", { name: "Zapytaj" }).click();
    await expect(page.getByText(/^Szkic wiadomości do firmy Kwarcowa Piekarnia/)).toBeVisible();
    const letter = message(page);
    await expect(letter.getByText("kwarcowa-piekarnia@example.com").first()).toBeVisible();
    await expect(letter.getByText("Szkic agenta")).toBeVisible();
    await expect(letter.getByText(/^Wysyłka jest symulowana/)).toBeVisible();
    await expect(letter.getByLabel("Treść")).toHaveValue(/^Dzień dobry,[\s\S]*Telekom Świerszcz[\s\S]*Biuro rachunkowe$/);
    await page.screenshot({ path: "test-results/message-draft.png" });
    await page.getByRole("button", { name: "Zwiń" }).click();

    await letter.getByLabel("Treść").fill("Dzień dobry,\n\n<b>proszę</b> o fakturę za telefon.\n\nPozdrawiam");
    await expect(letter.getByRole("button", { name: "Wyślij (symulacja)" })).toBeDisabled();
    await letter.getByRole("button", { name: "Wróć do listy" }).click();
    await page.getByRole("region", { name: "Wiadomości do firm" }).getByRole("button").first().click();
    await expect(letter.getByLabel("Treść")).toHaveValue(/<b>proszę<\/b>/);
    await letter.getByRole("button", { name: "Zapisz zmiany" }).click();
    await expect(page.getByText("Zmiany są zapisane. Wiadomość czeka na wysłanie.")).toBeVisible();
    await expect(letter.getByText("Szkic, poprawiony")).toBeVisible();
    await page.screenshot({ path: "test-results/message-edited.png" });

    const dialog = await send(page);
    await page.screenshot({ path: "test-results/message-dialog.png" });
    await dialog.getByRole("button", { name: "Anuluj" }).click();
    await expect(letter.getByText("Szkic, poprawiony")).toBeVisible();
    await (await send(page)).getByRole("button", { name: "Wyślij" }).dblclick();
    await expect(letter.getByText(/Nic nie opuściło tego komputera/)).toBeVisible();
    await expect(letter.getByText("<b>proszę</b> o fakturę za telefon.")).toBeVisible();
    await expect(letter.getByRole("textbox")).toHaveCount(0);
    await expect(letter.getByRole("button", { name: /Wyślij|Zapisz/ })).toHaveCount(0);
    await page.screenshot({ path: "test-results/message-sent.png" });
    await letter.getByRole("button", { name: /Opakowania/ }).click();
    await page.getByRole("region", { name: "Faktura", exact: true }).getByRole("button", { name: "Wróć do wiadomości" }).click();
    await letter.getByRole("button", { name: "Wróć do listy" }).click();
    await expect(page.getByRole("region", { name: "Wiadomości do firm" })).toContainText("Wysłana (symulacja)");
    await page.screenshot({ path: "test-results/message-list.png" });
    expect(elsewhere).toEqual([]);
  });

  test("a change made in another window is not lost and not sent unseen", async ({ page, context }) => {
    await page.goto("/");
    await page.getByLabel("Pytanie").fill("Napisz wiadomość do Northdesk");
    await page.getByRole("button", { name: "Zapytaj" }).click();
    const [here, letter] = [message(page), message(page).getByLabel("Treść")];
    await expect(letter).toHaveValue(/Regały Łasica/);
    const other = await context.newPage();
    await other.goto(page.url());
    await message(other).getByLabel("Temat").fill("Z innego okna");
    await message(other).getByRole("button", { name: "Zapisz zmiany" }).click();
    await expect(message(other).getByText("Szkic, poprawiony")).toBeVisible();

    await (await send(page)).getByRole("button", { name: "Wyślij" }).click();
    await expect(here.getByText("Ta wiadomość zmieniła się w międzyczasie. Wczytaj ją jeszcze raz.")).toBeVisible();
    await expect(here.getByLabel("Temat")).toHaveValue("Z innego okna");
    await expect(here.getByText("Szkic, poprawiony")).toBeVisible();
  });

  test("on a phone the draft can be read, edited and sent", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/");
    await page.getByLabel("Pytanie").fill("Napisz wiadomość do Studia Trzmiel");
    await page.getByRole("button", { name: "Zapytaj" }).click();
    await expect(message(page).getByLabel("Treść")).toHaveValue(/Drukarnia Zielony Dzięcioł/);
    await page.getByRole("button", { name: "Zwiń" }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: "test-results/message-phone.png" });
    await (await send(page)).getByRole("button", { name: "Wyślij" }).click();
    await expect(message(page).getByText(/Nic nie opuściło tego komputera/)).toBeVisible();
    await expect(message(page).getByRole("heading", { name: /^Wiadomość do firmy/ })).toBeInViewport();
    await page.screenshot({ path: "test-results/message-phone-sent.png" });
  });
});

test.describe("in the hub's frame", () => {
  test.use({ storageState: WRITING_FRAMED });

  test("each saved change and the sending tell the hub the key, and nothing else", async ({ page, baseURL }) => {
    // Stands for the chat of the hub, which makes the draft.
    const answer = await page.request.post(`${baseURL}/api/agent/chat`, { data: { text: "Napisz do piekarni wiadomość", last: null } });
    const id = /"message":"([0-9a-f-]{36})"/.exec(await answer.text())![1]!;
    await page.goto(framing(`${baseURL}/?embed=1&message=${id}`, 760));
    await page.evaluate(() => {
      const said: unknown[] = Object.assign(window, { said: [] }).said;
      addEventListener("message", ({ data }) => said.push(data));
    });
    const said = () => page.evaluate(() => (window as unknown as { said: { type: string }[] }).said.filter(({ type }) => type === "artifact"));
    const screen = page.frameLocator("iframe");
    await message(screen).getByLabel("Temat").fill("Dwie sprawy");
    await message(screen).getByRole("button", { name: "Zapisz zmiany" }).click();
    await expect.poll(said).toEqual([{ type: "artifact", kind: "companyMessage", key: id }]);
    await page.screenshot({ path: "test-results/message-framed.png" });
    await (await send(screen)).getByRole("button", { name: "Wyślij" }).click();
    await expect.poll(said).toHaveLength(2);
    expect((await said())[1]).toEqual({ type: "artifact", kind: "companyMessage", key: id });
  });
});
