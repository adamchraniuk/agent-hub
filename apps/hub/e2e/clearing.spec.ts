import { expect, type Page, test } from "@playwright/test";
import { CLEARABLE } from "../src/testing/desk";
import { after, polishDay } from "../src/lib/waiting/later";

const AGENTS = "http://127.0.0.1:3042";
const things = (page: Page) => page.getByRole("list", { name: "Co na Ciebie czeka" }).getByRole("listitem");
const row = (page: Page, name: string) => things(page).filter({ has: page.getByRole("heading", { name }) });
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const place = (page: Page) => page.getByRole("navigation", { name: "Główna" }).getByRole("link", { name: /^Biurko/ });
const agentHas = (page: Page, waiting: object) => page.request.post(`${AGENTS}/waiting`, { data: waiting });
const told = async (page: Page) => ((await (await page.request.get(`${AGENTS}/stats`)).json()).bodies as { path: string; body: { fine: string | null } }[]).filter(({ path }) => path.includes("/agent/waiting/")).map(({ path, body }) => [path.split("/").at(-1), body.fine]);
const aside = (page: Page, name: RegExp) => page.locator("details.away").filter({ has: page.locator("summary", { hasText: name }) });
const putOff = (page: Page, name: string) => row(page, name).locator("summary", { hasText: "Odłóż" });
const ALONE = "Brak faktury: Chmurnik Software";
const PILE = "Brak faktury: 3";

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(async ({ page }) => {
  await page.request.get(`${AGENTS}/reset`);
  await agentHas(page, { things: CLEARABLE });
  await page.goto("/");
  await expect(title(page)).toHaveText("Czeka na Ciebie 6 rzeczy");
});

test("one click on a ready reason closes a Finding, the next row gets the focus, and the same strip takes it back", async ({ page }) => {
  await row(page, ALONE).getByRole("button", { name: "W porządku…" }).click();
  const reason = page.getByRole("button", { name: "W tym miesiącu nie było faktury" });
  await expect(reason).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(row(page, ALONE)).toHaveCount(0);
  await expect(title(page)).toHaveText("Czeka na Ciebie 5 rzeczy");
  await expect(place(page)).toContainText("czeka: 5");
  await expect(things(page).last().getByRole("button", { name: /^Przejrzyj po kolei/ })).toBeFocused();
  const done = page.getByRole("status").filter({ hasText: ALONE });
  await expect(done).toContainText("W tym miesiącu nie było faktury");
  await done.getByRole("button", { name: "Cofnij" }).click();
  await expect(row(page, ALONE).getByRole("button", { name: /^Sprawdź uwagę/ })).toBeFocused();
  await expect(done).toHaveCount(0);
  expect(await told(page)).toEqual([["alone", "W tym miesiącu nie było faktury"], ["alone", null]]);
});

test("a Finding that stops an approval has no ready reason, and is closed only with one that the person writes", async ({ page }) => {
  const duplicate = row(page, "Duplikat: Chmurnik Software");
  const asks = duplicate.getByRole("button", { name: "W porządku…" });
  await asks.click();
  const own = duplicate.getByRole("textbox", { name: "Własny powód" });
  await expect(own).toBeFocused();
  await expect(duplicate.getByRole("button")).toHaveText(["Zapisz", "Anuluj"]);
  for (const empty of ["", "   "]) {
    await own.fill(empty);
    await own.press("Enter");
  }
  expect(await told(page)).toEqual([]);
  await own.press("Escape");
  await expect(asks).toBeFocused();
  await asks.click();
  await own.fill("Dwie różne dostawy");
  await own.press("Enter");
  await expect(duplicate).toHaveCount(0);
  expect(await told(page)).toEqual([["blocks", "Dwie różne dostawy"]]);
});

test("a Finding that changed meanwhile is not closed, and the person is told", async ({ page }) => {
  await row(page, ALONE).getByRole("button", { name: "W porządku…" }).click();
  await agentHas(page, { things: CLEARABLE.filter(({ id }) => id !== "alone") });
  await page.getByRole("button", { name: "Umowa z tą firmą się skończyła" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Tej rzeczy już tu nie ma" })).toBeVisible();
  expect(await told(page)).toEqual([]);
});

test("things that are alike are one row with their names, which is put off whole and comes back one by one", async ({ page }) => {
  const pile = row(page, PILE);
  await expect(pile).toContainText("Northdesk · grudzień 2026 · Telekom Świerszcz, Energia Modrzew, Biuro Rachunkowe Sowa");
  await expect(pile.getByRole("button", { name: "W porządku…" })).toHaveCount(0);
  await putOff(page, PILE).click();
  await pile.getByRole("button", { name: "Na tydzień" }).click();
  await expect(pile).toHaveCount(0);
  await expect(title(page)).toHaveText("Czekają na Ciebie 3 rzeczy");
  await expect(row(page, ALONE).getByRole("button", { name: /^Sprawdź uwagę/ })).toBeFocused();
  await page.reload();
  await expect(title(page)).toHaveText("Czekają na Ciebie 3 rzeczy");
  await expect(place(page)).toContainText("czeka: 3");
  const later = aside(page, /^Odłożone \(3\)$/);
  await later.locator("summary").click();
  await expect(later.getByRole("listitem")).toHaveCount(3);
  await later.getByRole("button", { name: "Przywróć: Brak faktury: Energia Modrzew" }).click();
  await expect(row(page, "Brak faktury: Energia Modrzew").getByRole("button", { name: /^Sprawdź uwagę/ })).toBeFocused();
  await expect(aside(page, /^Odłożone \(2\)$/)).toHaveCount(1);
  expect(await told(page)).toEqual([]);
});

test("the row of alike things leads to them one by one, and opens to single ones", async ({ page }) => {
  await row(page, PILE).getByRole("button", { name: /^Przejrzyj po kolei/ }).click();
  await expect(page.frameLocator("iframe").getByRole("heading")).toHaveText("2026-12 po kolei");
  await page.keyboard.press("Escape");
  await row(page, PILE).getByRole("button", { name: "Rozwiń" }).click();
  await expect(things(page)).toHaveCount(6);
  await expect(row(page, "Brak faktury: Telekom Świerszcz").getByRole("button", { name: /^Sprawdź uwagę/ })).toBeFocused();
  await expect(row(page, "Brak faktury: Telekom Świerszcz").getByRole("button", { name: "W porządku…" })).toBeVisible();
});

test("what waits for a company is named apart with both days, and is not in the number", async ({ page }) => {
  const asked = aside(page, /^Czeka na odpowiedź firmy \(1\)$/);
  await expect(asked.getByRole("listitem")).toContainText("Studio Trzmiel · wysłano 30 grudnia, wróci 6 stycznia");
  await agentHas(page, { things: CLEARABLE.filter(({ id }) => id === "asked") });
  await page.reload();
  await expect(title(page)).toHaveText("Nic na Ciebie nie czeka");
  await expect(asked.getByRole("listitem")).toBeVisible();
  await asked.getByRole("button", { name: /^Sprawdź uwagę/ }).click();
  await expect(page.frameLocator("iframe").getByRole("heading")).toHaveText("2026-12 uwaga asked");
});

test("a thing is put off to a chosen day, and a row that stands for more comes back at once", async ({ page }) => {
  const queue = "Faktury do sprawdzenia: 9";
  const day = after(polishDay(), 30);
  await putOff(page, queue).click();
  await row(page, queue).getByLabel("Do wybranego dnia").fill(day);
  await row(page, queue).getByLabel("Do wybranego dnia").press("Enter");
  await expect(row(page, queue)).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: `Odłożone: ${queue}` })).toContainText(new Date(day).toLocaleDateString("pl", { day: "numeric", month: "long" }));
  const nine = CLEARABLE.at(-1)!;
  await agentHas(page, { things: [{ ...nine, many: 10, title: "Faktury do sprawdzenia: 10" }] });
  await page.reload();
  await expect(row(page, "Faktury do sprawdzenia: 10")).toBeVisible();
});

test("the number beside the desk stays while a conversation is open, and is asked for again when the answer ends", async ({ page }) => {
  let asked = 0;
  page.on("request", (one) => { if (one.url().endsWith("/api/waiting/invoices")) asked++; });
  await agentHas(page, { things: CLEARABLE.slice(0, 2) });
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).fill("Witaj, jakie usługi oferujesz?");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("article", { name: "Hub" })).toBeVisible();
  await expect(place(page)).toContainText("czeka: 2");
  await page.waitForTimeout(1500);
  expect(asked).toBe(1);
  await agentHas(page, { silent: true });
  await page.getByRole("link", { name: "Artefakty" }).click();
  await expect(place(page)).toContainText("czeka: 2");
});

test("on a phone the menu, the reasons and the way back stay on the screen, and each of them can be touched", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  const inside = async () => {
    expect(await page.evaluate(() => { const box = document.querySelector(".messages")!; return [box.scrollWidth - box.clientWidth, document.documentElement.scrollWidth - innerWidth]; })).toEqual([0, 0]);
  };
  await putOff(page, PILE).click();
  for (const name of ["Do jutra", "Na tydzień", "Odłóż"]) {
    const button = row(page, PILE).getByRole("button", { name, exact: true });
    await expect(button).toBeInViewport({ ratio: 1 });
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await inside();
  await page.keyboard.press("Escape");
  await row(page, ALONE).getByRole("button", { name: "W porządku…" }).click();
  for (const button of await row(page, ALONE).getByRole("button").all()) {
    await expect(button).toBeInViewport({ ratio: 1 });
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await inside();
  await page.getByRole("button", { name: "W tym miesiącu nie było faktury" }).click();
  await expect(page.getByRole("button", { name: "Cofnij" })).toBeInViewport({ ratio: 1 });
  await inside();
});
