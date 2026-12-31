import { expect, test } from "@playwright/test";
import { companyOf, finding, host, listen, monthOf, rows, said, shoot, tab, viewOf, watch, type Where } from "./screen.ts";
import { framing, LETTERS, LETTERS_FRAMED } from "./setup.ts";

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = watch(page); });
test.afterEach(() => expect(errors).toEqual([]));

const queue = (where: Where) => where.getByRole("region", { name: "Po kolei", exact: true });
const message = (where: Where) => where.getByRole("region", { name: "Wiadomość do firmy" });
const button = (where: Where, name: string) => finding(queue(where), "Kwoty się nie zgadzają").getByRole("button", { name });
const start = async (where: Where) => {
  await companyOf(where).selectOption({ label: "Kwarcowa Piekarnia" });
  await monthOf(where).selectOption({ index: 2 });
  await where.getByRole("button", { name: "Zacznij po kolei, sprawy: 4" }).click();
  await expect(queue(where)).toContainText("Sprawa 1 z 4");
};
const WRITES = "Agent pisze szkic…";
const READY = /^Szkic wiadomości jest gotowy: Kwarcowa Piekarnia\.$/;

test.describe("alone", () => {
  test.use({ storageState: LETTERS });
  test.describe.configure({ mode: "serial" });

  test("an answer without a draft is said, and the person can ask again", async ({ page }) => {
    await page.route("**/api/agent/chat", (route) => route.fulfill({ status: 503, json: { error: "Model nie odpowiada." } }));
    await page.goto("/");
    await start(page);
    await button(page, "Napisz do firmy").click();
    await expect(said(page, "Agent skończył, ale nie ma nowego szkicu.")).toBeVisible();
    await expect(queue(page)).toContainText("Nie ma nowego szkicu.");
    await expect(button(page, "Napisz do firmy")).toBeEnabled();
    errors = errors.filter((one) => !one.includes("503"));
  });

  test("the person goes on while the agent writes, opens the draft when it is ready, and comes back to the same matter", async ({ page }) => {
    let asked = 0;
    let write = () => {};
    const allowed = new Promise<void>((done) => { write = done; });
    await page.route("**/api/agent/chat", async (route) => { asked++; await allowed; await route.continue(); });
    await page.goto("/");
    await start(page);
    await button(page, "Napisz do firmy").click();
    await expect(button(page, WRITES)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(queue(page)).toContainText("Możesz przejść do następnej sprawy.");
    await shoot(page, "letter-writing");
    await queue(page).getByRole("button", { name: "Zostaw na później" }).click();
    await expect(queue(page)).toContainText("Sprawa 2 z 4");

    write();
    await expect(said(page, READY)).toBeVisible();
    await expect(queue(page)).toContainText("Sprawa 2 z 4");
    expect(asked).toBe(1);
    await expect(tab(page, "Wiadomość")).toHaveText("Wiadomość, szkice: 1");
    await shoot(page, "letter-ready");
    await page.locator(".toast").getByRole("button", { name: "Otwórz szkic" }).click();
    await expect(message(page).getByLabel("Treść")).toHaveValue(/Biuro rachunkowe$/);
    await message(page).getByRole("button", { name: "Wróć do sprawy" }).click();
    await expect(queue(page)).toContainText("Sprawa 2 z 4");

    await page.reload();
    await expect(button(page, "Otwórz szkic")).toBeVisible();
  });

  test("from an Invoice the way back leads to the Invoice, and a sent message lets the person write another", async ({ page }) => {
    await page.goto("/");
    await companyOf(page).selectOption({ label: "Kwarcowa Piekarnia" });
    await monthOf(page).selectOption({ index: 2 });
    await rows(page).filter({ hasText: "OZ/11/2026/56" }).getByRole("button").click();
    const card = finding(viewOf(page), "Kwoty się nie zgadzają");
    await card.getByRole("button", { name: "Otwórz szkic" }).click();
    await message(page).getByRole("button", { name: "Wyślij (symulacja)" }).click();
    await page.getByRole("dialog", { name: "Wysłać wiadomość?" }).getByRole("button", { name: "Wyślij" }).click();
    await expect(message(page).getByText(/Nic nie opuściło tego komputera/)).toBeVisible();
    await message(page).getByRole("button", { name: "Wróć do faktury" }).click();
    await expect(card.getByRole("button", { name: "Napisz do firmy" })).toBeVisible();
    await expect(tab(page, "Wiadomość")).toHaveText("Wiadomość");
  });
});

test.describe("in the hub's frame", () => {
  test.use({ storageState: LETTERS_FRAMED });

  test("the matter says when the hub could not ask, and when the draft of the agent is ready", async ({ page, baseURL }) => {
    await page.goto(framing(`${baseURL}/?embed=1`));
    const heard = await listen(page);
    const screen = page.frameLocator("iframe");
    await start(screen);
    await host(page, { version: "1", busy: false, refused: 0 });
    await button(screen, "Napisz do firmy").click();
    await expect(button(screen, WRITES)).toBeVisible();
    await host(page, { version: "1", busy: false, refused: 1 });
    await expect(said(screen, "Agent skończył, ale nie ma nowego szkicu.")).toBeVisible();

    await button(screen, "Napisz do firmy").click();
    await expect.poll(() => heard("ask")).toHaveLength(2);
    await host(page, { version: "1a…", busy: true, refused: 1 });
    await page.waitForTimeout(300);
    await expect(button(screen, WRITES)).toBeVisible();
    const { text } = (await heard("ask")).at(-1) as unknown as { text: string };
    await page.request.post(`${baseURL}/api/agent/chat`, { data: { text, last: null } }).then((answer) => answer.text());
    await host(page, { version: "1a", busy: false, refused: 1 });
    await expect(said(screen, READY)).toBeVisible();
    await expect(queue(screen)).toContainText("Sprawa 1 z 4");
    await button(screen, "Otwórz szkic").click();
    await expect(message(screen).getByLabel("Treść")).toHaveValue(/Biuro rachunkowe$/);
  });
});
