import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { chip, companyOf, finding, history, host, invoices, listen, monthOf, more, overflows, rows, said, shoot, tab, viewOf, watch, type Where } from "./screen.ts";
import { framing, GOING, GOING_GUEST, TYPING, TYPING_FRAMED, UNDOING } from "./setup.ts";

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = watch(page); });
test.afterEach(() => expect(errors).toEqual([]));

const queue = (where: Where) => where.getByRole("region", { name: "Po kolei", exact: true });
const bakery = async (where: Where) => {
  await companyOf(where).selectOption({ label: "Kwarcowa Piekarnia" });
  await monthOf(where).selectOption({ index: 2 });
};

test.describe("taking a decision back", () => {
  test.use({ storageState: UNDOING });
  test.describe.configure({ mode: "serial" });

  test("the message offers it at once, and the Invoice also after a reload, with the history", async ({ page }) => {
    await page.goto("/");
    await bakery(page);
    await rows(page).filter({ hasText: "RL-11-2026-1174" }).getByRole("button").click();
    const view = viewOf(page);
    await view.getByRole("button", { name: "Zatwierdź" }).click();
    await expect(said(page, "Zatwierdzone faktury: 1.")).toBeVisible();
    await expect(view.getByRole("button", { name: "Cofnij decyzję" })).toBeFocused();
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await expect(said(page, "Cofnięte decyzje: 1.")).toBeVisible();
    await expect(view.getByRole("button", { name: "Zatwierdź" })).toBeVisible();

    await view.getByRole("button", { name: "Odrzuć" }).click();
    await expect(view.getByText("Odrzucona, nie wchodzi do sum.")).toBeVisible();
    await expect(page.getByTestId("sum-cost")).toContainText("7719,70 zł");
    await page.reload();
    await view.getByRole("button", { name: "Cofnij decyzję" }).click();
    await expect(view.getByRole("button", { name: "Zatwierdź" })).toBeEnabled();
    await expect(page.getByTestId("sum-cost")).toContainText("8357,97 zł");
    const history = view.getByRole("region", { name: "Historia decyzji" }).getByRole("listitem");
    await expect(history).toHaveText([/^Zatwierdzono /, /^Cofnięto zatwierdzenie /, /^Odrzucono /, /^Cofnięto odrzucenie /]);
    await expect(history.first()).toContainText("2026");
    await history.last().scrollIntoViewIfNeeded();
    await shoot(page, "history");
  });

  test("on a phone the message stands above the bar with the decision, which can be taken back at once", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await bakery(page);
    await rows(page).filter({ hasText: "RL-11-2026-1174" }).getByRole("button").click();
    const view = viewOf(page);
    await view.getByRole("button", { name: "Zatwierdź" }).click();
    await expect(said(page, "Zatwierdzone faktury: 1.")).toBeVisible();
    await expect(view.getByRole("button", { name: /^Następna sprawa/ })).toBeVisible();
    await view.getByRole("button", { name: "Cofnij decyzję" }).click();
    await expect(said(page, "Cofnięte decyzje: 1.")).toBeVisible();
  });

  test("a decision of the demo data has no name and no date, and the screen says so", async ({ page }) => {
    await page.goto("/");
    await bakery(page);
    await rows(page).filter({ hasText: "SP/11/2026/9" }).getByRole("button").click();
    const history = viewOf(page).getByRole("region", { name: "Historia decyzji" }).getByRole("listitem");
    await expect(history).toHaveText(["Odrzucono Nie zapisano, kto i kiedy. Tak jest w danych przykładowych i przy decyzjach sprzed tej historii."]);
    await viewOf(page).getByRole("button", { name: "Cofnij decyzję" }).click();
    await expect(history).toHaveCount(2);
  });

  test("a rejected copy does not come back beside the one that took its place, and the way leads there", async ({ page, baseURL }) => {
    const xml = readFileSync("samples/cost-bakery.xml");
    const add = (name: string, data: Buffer) => page.request.post(`${baseURL}/api/imports/file?name=${name}`, { data, headers: { "content-type": "application/octet-stream" } });
    await add("a.xml", xml);
    await page.goto("/?tab=add");
    await history(page).getByRole("button", { name: "OR/2026/12/308" }).click();
    const view = viewOf(page);
    await view.getByRole("button", { name: "Odrzuć" }).click();
    await expect(view.getByText("Odrzucona, nie wchodzi do sum.")).toBeVisible();
    const old = page.url();
    await add("b.xml", Buffer.from(xml.toString().replace(/<P_1>(.+)-\d\d</, "<P_1>$1-01<")));
    await page.goto("/?tab=add");
    await expect(history(page).filter({ hasText: "b.xml" })).toContainText("Dodana");
    await page.goto(old);
    await view.getByRole("button", { name: "Cofnij decyzję" }).click();
    await expect(said(page, "Nie cofnięto, bo w biurze jest już druga faktura z tym numerem. Najpierw odrzuć tamtą: OR/2026/12/308.")).toBeVisible();
    await shoot(page, "undo-taken");
    await page.getByRole("button", { name: "Pokaż drugą", exact: true }).click();
    await expect(view.getByRole("button", { name: "Zatwierdź" })).toBeEnabled();
    expect(page.url()).not.toBe(old);
  });
});

test.describe("one by one", () => {
  test.use({ storageState: GOING });

  test("Findings come first, a missing Invoice is a matter too, and the end leads to the report", async ({ page }) => {
    const { findings } = (await (await page.request.get("/api/findings")).json()) as { findings: { id: string; kind: string; companyId: string; month: string; partner: string }[] };
    const missing = findings.find(({ kind, partner }) => kind === "missing" && partner.startsWith("Telekom"))!;
    await page.goto(`/?${new URLSearchParams({ company: missing.companyId, month: missing.month, tab: "queue", finding: missing.id })}`);
    await expect(queue(page)).toContainText("Sprawa 2 z 4");
    await expect(queue(page).getByRole("heading", { level: 2 })).toHaveText(/^Gdzie jest faktura od Telekom/);
    await expect(page).not.toHaveURL(/finding=/);
    await page.goto("/");
    await bakery(page);
    await page.getByRole("button", { name: "Zacznij po kolei, sprawy: 4" }).click();
    const here = queue(page);
    const heading = here.getByRole("heading", { level: 2 });
    await expect(here).toContainText("Sprawa 1 z 4");
    await expect(heading).toHaveText("Kwoty się nie zgadzają. Co zrobić z tą fakturą?");
    await expect(heading).toBeFocused();
    await expect(here.getByRole("button", { name: "Zatwierdź" })).toBeDisabled();
    await here.getByRole("button", { name: "Zostaw na później" }).click();
    await expect(heading).toHaveText(/^Gdzie jest faktura od Telekom Świerszcz/);
    await shoot(page, "queue-missing");
    await here.getByRole("button", { name: "To jest w porządku…" }).click();
    await here.getByLabel("Dlaczego to jest w porządku?").fill("Umowa zakończona");
    await page.keyboard.press("Enter");
    await expect(here).toContainText("Sprawa 3 z 4");
    await expect(heading).toHaveText("Zatwierdzić sprzedaż dla Kawiarnia Pod Żaglem?");
    await expect(heading).toBeFocused();

    await tab(page, "Miesiąc").click();
    await tab(page, "Po kolei: 3").click();
    await expect(heading).toHaveText("Zatwierdzić sprzedaż dla Kawiarnia Pod Żaglem?");
    await here.getByRole("button", { name: "Zatwierdź" }).click();
    await expect(heading).toHaveText(/Paliwa Rudy Lis/);
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await expect(heading).toHaveText("Zatwierdzić sprzedaż dla Kawiarnia Pod Żaglem?");
    await here.getByRole("button", { name: "Zatwierdź" }).click();
    await expect(heading).toHaveText(/Paliwa Rudy Lis/);
    await here.getByRole("button", { name: "Zatwierdź" }).click();
    await expect(heading).toHaveText("Kwoty się nie zgadzają. Co zrobić z tą fakturą?");
    await expect(here).toContainText("Sprawa 4 z 4");
    await expect(here.getByRole("button", { name: "Zostaw na później" })).toHaveCount(0);
    await here.getByRole("button", { name: "To jest w porządku…" }).click();
    await here.getByLabel("Dlaczego to jest w porządku?").fill("Dostawca przyśle korektę");
    await page.keyboard.press("Enter");
    await expect(heading).toHaveText("Zatwierdzić koszt od Opakowania Szary Zając Sp. z o.o.?");
    await here.getByRole("button", { name: "Zatwierdź" }).click();
    await expect(heading).toHaveText("Wszystko sprawdzone");
    await expect(here).toContainText("Załatwione sprawy: 4.");
    await shoot(page, "queue-end");
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await expect(heading).toHaveText("Zatwierdzić koszt od Opakowania Szary Zając Sp. z o.o.?");
    await here.getByRole("button", { name: "Zatwierdź" }).click();
    await expect(heading).toHaveText("Wszystko sprawdzone");
    await here.getByRole("button", { name: "Pokaż raport miesiąca" }).click();
    await expect(page.getByRole("region", { name: "Raport miesiąca" }).getByRole("heading", { level: 2 })).toHaveText(/^Raport miesiąca: /);
  });
});

test.describe("one by one on a phone, in the hub", () => {
  test.use({ storageState: GOING_GUEST });

  test("the matters fit, and the mode comes from the hub", async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(framing(`${baseURL}/?embed=1`, 370));
    const screen = page.frameLocator("iframe");
    await expect(invoices(screen).first()).toBeVisible();
    const paper = () => screen.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor);
    await host(page, { mode: "dark", version: "1" });
    await expect(screen.locator("html")).toHaveAttribute("data-mode", "dark");
    const dark = await paper();
    await host(page, { mode: "light", version: "1" });
    await expect(screen.locator("html")).toHaveAttribute("data-mode", "light");
    expect(await paper()).not.toBe(dark);
    await expect(screen.getByText("Ustawienia")).toHaveCount(0);

    await tab(screen, "Po kolei").click();
    for (let at = 1; at <= 7; at++) {
      await expect(queue(screen)).toContainText(new RegExp(`Sprawa ${at} z `));
      await expect(queue(screen).getByRole("button", { name: "Zostaw na później" })).toBeInViewport();
      expect(await overflows(screen.locator("body"))).toBe(false);
      await queue(screen).getByRole("button", { name: "Zostaw na później" }).click();
    }
    for (const name of ["Raport", "Wiadomość", "Dodaj faktury"]) {
      await tab(screen, name).click();
      expect(await overflows(screen.locator("body"))).toBe(false);
    }
  });
});

test.describe("unsaved text", () => {
  test.use({ storageState: TYPING });

  test("a move away asks first, by a button, the list, Escape and the browser's Back", async ({ page }) => {
    await page.goto("/");
    await bakery(page);
    await rows(page).filter({ hasText: "OZ/11/2026/56" }).getByRole("button").click();
    const view = viewOf(page);
    const field = view.getByLabel("Dlaczego to jest w porządku?");
    await view.getByRole("button", { name: "To jest w porządku…" }).click();
    await page.keyboard.press("Escape");
    await expect(field).toHaveCount(0);

    await view.getByRole("button", { name: "To jest w porządku…" }).click();
    await field.fill("Dostawca przyśle korektę");
    const question = page.getByRole("dialog", { name: "Porzucić niezapisany tekst?" });
    const stay = async () => {
      await question.getByRole("button", { name: "Wróć do formularza" }).click();
      await expect(field).toHaveValue("Dostawca przyśle korektę");
    };
    await rows(page).filter({ hasText: "SP/11/2026/9" }).getByRole("button").click();
    await shoot(page, "unsaved");
    await stay();
    await tab(page, "Raport").click();
    await stay();
    await chip(page, "Zatwierdzone").click();
    await stay();
    await field.press("Escape");
    await stay();
    await page.goBack();
    await stay();
    await expect(page).toHaveURL(/invoice=/);

    const asked = page.waitForEvent("dialog");
    void page.reload().catch(() => {});
    const leaving = await asked;
    expect(leaving.type()).toBe("beforeunload");
    await leaving.dismiss();
    await expect(field).toHaveValue("Dostawca przyśle korektę");

    await page.goBack();
    await question.getByRole("button", { name: "Porzuć", exact: true }).click();
    await expect(viewOf(page)).toHaveCount(0);
    await expect(page).not.toHaveURL(/invoice=/);
  });

  test("a chosen filter and a search keep a list that a keyboard can use", async ({ page }) => {
    await page.goto("/");
    await bakery(page);
    await page.getByLabel("Szukaj faktury").fill("bystra");
    await expect(rows(page)).toHaveCount(1);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(viewOf(page).getByRole("heading", { name: /Młyn Bystra Sarna/ })).toBeFocused();
    await page.locator("summary").filter({ hasText: "Więcej" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Przywróć dane przykładowe…" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Przywróć dane przykładowe…" })).toBeHidden();
    await expect(page.locator("summary").filter({ hasText: "Więcej" })).toBeFocused();
  });
});

test.describe("in the hub's frame", () => {
  test.use({ storageState: TYPING_FRAMED });

  test("Escape goes to the hub only when the screen does not need it, and a letter to a company is asked of the chat", async ({ page, baseURL }) => {
    await page.goto(framing(`${baseURL}/?embed=1`, 1000));
    const heard = await listen(page);
    const screen = page.frameLocator("iframe");
    await bakery(screen);
    await rows(screen).filter({ hasText: "OZ/11/2026/56" }).getByRole("button").click();
    const view = viewOf(screen);
    await view.getByRole("button", { name: "To jest w porządku…" }).click();
    await page.keyboard.press("Escape");
    await expect(view.getByLabel("Dlaczego to jest w porządku?")).toHaveCount(0);
    await more(screen, "Przywróć dane przykładowe…");
    await expect(screen.getByRole("dialog", { name: "Przywrócić dane przykładowe?" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(screen.getByRole("dialog")).toHaveCount(0);
    await page.waitForTimeout(100);
    expect(await heard("escape")).toEqual([]);
    await invoices(screen).first().getByRole("button").focus();
    await page.keyboard.press("Escape");
    await expect.poll(() => heard("escape")).toEqual([{ type: "escape" }]);

    await finding(view, "Kwoty się nie zgadzają").getByRole("button", { name: "Napisz do firmy" }).click();
    await expect.poll(() => heard("ask")).toEqual([{ type: "ask", text: expect.stringMatching(/^Napisz wiadomość do firmy Kwarcowa Piekarnia o tym, co trzeba wyjaśnić za /) }]);

    await view.getByRole("button", { name: "To jest w porządku…" }).click();
    await view.getByLabel("Dlaczego to jest w porządku?").fill("Tak ma być");
    await expect.poll(() => heard("unsaved")).toEqual([{ type: "unsaved", unsaved: true }]);
    await host(page, { version: "1", showing: { key: "other", view: { month: "2026-11" } } });
    await expect(screen.getByRole("dialog", { name: "Porzucić niezapisany tekst?" })).toBeVisible();
    await screen.getByRole("button", { name: "Porzuć", exact: true }).click();
    await expect(view).toHaveCount(0);
    await expect.poll(async () => (await heard("unsaved")).at(-1)).toEqual({ type: "unsaved", unsaved: false });
  });
});
