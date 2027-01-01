import { expect, type Page, test } from "@playwright/test";
import type { SaidFinding, Trail, TrailInvoice } from "../src/lib/contract";
import recorded from "../src/testing/recorded/invoices.json" with { type: "json" };
import { COST, cost, letter, ORDER, order, report, SALE, sale } from "../src/testing/trail";

const AGENTS = "http://127.0.0.1:3042";
const field = (page: Page) => page.getByRole("textbox", { name: "Wiadomość", exact: true });
const say = async (page: Page, text: string) => { await field(page).fill(text); await field(page).press("Enter"); };
const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "Otwarte" }).getByRole("link", { name });
const moments = (page: Page) => page.getByRole("list", { name: "Momenty nici" }).getByRole("button");
const papers = (page: Page) => page.getByRole("region", { name: "Dokumenty nici" });
const paper = (page: Page, name: RegExp) => papers(page).getByRole("region", { name });
const knows = (page: Page, trail: object) => page.request.post(`${AGENTS}/trail`, { data: trail });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

const data = (kind: "report" | "message") => recorded[kind].find((chunk) => /monthReport|companyMessage/.test(chunk.type))!.data as unknown as { findings: SaidFinding[]; invoices: { id: string; number: string; gross: number }[] };
const finding = data("report").findings[0]!;
const row = data("report").invoices.find(({ id }) => id === finding.invoice)!;
/** The Invoice of the recorded report and message, as if it came from the order. */
const kept = (over: Partial<TrailInvoice> = {}) => cost({ id: row.id, number: row.number, gross: row.gross, findings: [finding], ifPaid: [finding], view: { company: "c", month: "2026-11", invoice: row.id }, ...over });

/** The fake order always has one number, so an earlier test may have asked for it too. */
const orderInChat = async (page: Page) => {
  for (const { id } of (await (await page.request.get("/api/conversations")).json()) as { id: string }[]) await page.request.delete(`/api/conversations/${id}`);
  await page.goto("/");
  await say(page, "Zamawiam ten papier");
  await page.getByRole("button", { name: "Potwierdzam", exact: true }).click();
  await expect(page.getByRole("link", { name: "Pokaż nić" })).toBeVisible();
};

test.beforeEach(async ({ page }) => { await page.request.get(`${AGENTS}/reset`); });

test("the order in the chat leads to its trail, which has a tab and stays after a new load of the page", async ({ page }) => {
  await knows(page, { order: order(), invoices: [sale(), cost()] });
  await orderInChat(page);
  await page.getByRole("link", { name: "Pokaż nić" }).click();
  await expect(page).toHaveURL(new RegExp(`/trails/order/${ORDER}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Nić zamówienia ${ORDER}`);
  await expect(moments(page)).toHaveCount(5);
  await expect(paper(page, /^Twoja prośba/)).toContainText("Zamawiam ten papier");
  await expect(paper(page, /^Faktura sprzedaży/)).toContainText("Księgi firmy Northdesk");
  await expect(paper(page, /^Faktura kosztowa/)).toContainText("Księgi firmy Testowa Papiernia");
  await expect(tab(page, `Nić ${ORDER}`)).toHaveAttribute("aria-current", "page");
  await page.reload();
  await expect(tab(page, `Nić ${ORDER}`)).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(field(page)).toBeVisible();
  for (const id of [SALE, COST]) {
    await page.goto(`/trails/invoice/${id}`);
    await expect(page).toHaveURL(new RegExp(`/trails/order/${ORDER}$`));
    await expect(moments(page)).toHaveCount(5);
  }
  await expect(page.getByRole("navigation", { name: "Otwarte" }).getByRole("link", { name: /^Nić/ })).toHaveCount(1);
});

test("the thread goes through the chosen value, and breaks where it changes", async ({ page }) => {
  await knows(page, { order: order(), invoices: [sale({ gross: 60_000 })] });
  await page.goto(`/trails/order/${ORDER}`);
  await expect(page.getByRole("button", { name: "Kwota 697,41 zł" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/Tu nić się urywa: Faktura sprzedaży .* ma „600,00\szł”, a wcześniej było „697,41\szł”/)).toBeVisible();
  const links = papers(page).locator(".back .sew");
  await expect(links).toHaveCount(0);
  await expect(papers(page).locator(".front rect")).toHaveCount(2);
  await page.getByRole("button", { name: "Ilość: 30 ryz" }).click();
  await expect(links).toHaveCount(1);
  await expect(page.getByText(/^Wszędzie to samo: Zamówienie, Faktura sprzedaży/)).toBeVisible();
  // The boxes lie on the values, also when the whole trail is drawn smaller.
  for (const near of [false, true]) {
    if (near) await page.getByRole("button", { name: "Pokaż z bliska" }).click();
    await expect(async () => {
      const gaps = await papers(page).evaluate((stage) => {
        const [boxes, marks] = [".front rect", "[data-v=quantity]"].map((what) => [...stage.querySelectorAll(what)].map((one) => one.getBoundingClientRect())) as [DOMRect[], DOMRect[]];
        return boxes.map((box, i) => Math.abs(box.left + box.width / 2 - marks[i]!.left - marks[i]!.width / 2) + Math.abs(box.top + box.height / 2 - marks[i]!.top - marks[i]!.height / 2));
      });
      expect(gaps).toHaveLength(2);
      for (const gap of gaps) expect(gap).toBeLessThan(2);
    }).toPass();
  }
});

test("a trial strikes the finding in every document and saves nothing", async ({ page }) => {
  await knows(page, { order: order(), invoices: [kept()] });
  await page.goto("/");
  await say(page, "Przygotuj raport Kwarcowej Piekarni za listopad");
  await expect(page.locator(".month-report")).toBeVisible();
  await say(page, "Napisz wiadomość do Kwarcowej Piekarni o listopadzie");
  await expect(page.locator(".company-message")).toBeVisible();
  const saved = async () => (await page.request.get("/api/artifacts")).text();
  await expect.poll(saved).toContain("companyMessage");
  const was = await saved();
  await page.goto(`/trails/invoice/${row.id}`);
  await expect(paper(page, /^Raport miesiąca/).first()).toContainText(row.number);
  await expect(papers(page).locator("del")).toHaveCount(0);
  await page.getByRole("button", { name: "A gdyby zapłacono dziś?" }).click();
  await expect(page.getByText("Na próbę, nic się nie zapisało.")).toBeVisible();
  await expect(paper(page, /^Faktura kosztowa/).locator("del")).toHaveCount(1);
  await expect(paper(page, /^Raport miesiąca/).locator("del")).toHaveCount(1);
  await expect(paper(page, /^Szkic wiadomości/)).toContainText("część spraw z tej wiadomości znika");
  await page.getByRole("button", { name: "Wróć do tego, co jest" }).click();
  await expect(papers(page).locator("del")).toHaveCount(0);
  expect(await saved()).toBe(was);
});

test("a silent agent is asked again alone, and the rest stays on the screen", async ({ page }) => {
  await knows(page, { silent: ["invoices"], order: order(), invoices: [sale()] });
  await page.goto(`/trails/order/${ORDER}`);
  await expect(page.getByText(/^Agent faktur nie odpowiada/)).toBeVisible();
  await expect(paper(page, /^Zamówienie/)).toBeVisible();
  await knows(page, { silent: ["northdesk"] });
  await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(paper(page, /^Faktura sprzedaży/)).toBeVisible();
  await expect(paper(page, /^Zamówienie/)).toBeVisible();
  await expect(page.getByText(/nie odpowiada/)).toHaveCount(0);
});

test("an address of nothing says so and opens no tab, and the invoice opens in its own window", async ({ page }) => {
  await page.goto("/trails/order/OR-ZZZZZZ");
  await expect(page.getByText("Nie ma takiej nici.")).toBeVisible();
  await expect(tab(page, "Nić OR-ZZZZZZ")).toHaveCount(0);
  await knows(page, { invoices: [sale({ state: "rejected" })] });
  await page.goto(`/trails/invoice/${SALE}`);
  await expect(paper(page, /^Faktura sprzedaży/)).toContainText("Odrzucona");
  await expect(page.getByRole("button", { name: /^A gdyby/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Pokaż z bliska" }).click();
  await page.getByRole("button", { name: "Otwórz fakturę" }).click();
  const window = page.getByRole("dialog", { name: "Okno faktur" });
  await expect(window.frameLocator("iframe").getByRole("heading")).toContainText(SALE);
  await page.keyboard.press("Escape");
  await expect(window).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Nić faktury ND/);
});

test("on a phone and from the keyboard: close up, moment by moment, without a page wider than the screen", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await knows(page, { order: order(), invoices: [sale(), cost()] });
  await page.goto(`/trails/order/${ORDER}`);
  await expect(page.getByRole("button", { name: "Pokaż całą nić" })).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  const last = moments(page).last();
  await last.focus();
  await page.keyboard.press("Enter");
  await expect(last).toHaveAttribute("aria-current", "step");
  await expect(last).toBeInViewport();
  await expect(paper(page, /^Faktura kosztowa/).locator("h2")).toBeInViewport();
  await papers(page).focus();
  await page.keyboard.press("Home");
  expect(await papers(page).locator(".doc").evaluateAll((all) => all.every((one) => one.getBoundingClientRect().width <= innerWidth - 32))).toBe(true);
  expect(await papers(page).locator(".sew").first().evaluate((one) => getComputedStyle(one).animationName)).toBe("none");
  const way = page.getByRole("list", { name: "Droga tej wartości" }).getByRole("listitem");
  await expect(way).toHaveText([/^Zamówienie, .*697,41\szł$/, /^Faktura sprzedaży .*697,41\szł$/, /^Faktura kosztowa .*697,41\szł$/]);
});

/** One whole matter, without the agents. */
const story = async (page: Page) => {
  const month = report();
  const kept = { version: 1, last: 1, others: [] };
  const trail: Trail = {
    order: ORDER, silent: [], request: { text: "Zamawiam 30 ryz papieru A4 80 g, dostawa na adres firmy.", at: "2026-12-10T08:12:00.000Z", conversation: { id: "c", title: "Papier" } }, placed: { from: "agent", now: order() }, invoices: [sale(), cost()],
    artifacts: [{ ...kept, id: "r", createdAt: "2026-12-31T07:05:00.000Z", kind: "monthReport", content: { ...month, invoices: month.invoices.slice(0, 1) } }, { ...kept, id: "m", createdAt: "2026-12-31T07:06:00.000Z", kind: "companyMessage", content: letter() }],
  };
  await page.route("**/api/trails/**", (route) => route.fulfill({ json: trail }));
  await page.goto(`/trails/order/${ORDER}`);
  await expect(moments(page)).toHaveCount(7);
};

test("neither the thread nor its rings cross any words, on every paper and for every value", async ({ page }) => {
  await story(page);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const near of [true, false]) {
      await page.getByRole("button", { name: near ? "Pokaż z bliska" : "Pokaż całą nić" }).or(page.getByRole("button", { name: near ? "Pokaż całą nić" : "Pokaż z bliska" })).click();
      for (const [value, count] of [[/^Kwota/, 5], [/^Ilość/, 3], [/^Testowa/, 4]] as const) {
        await page.getByRole("group", { name: "Idź za wartością" }).getByRole("button", { name: value }).click();
        await expect(papers(page).locator(".front rect")).toHaveCount(count);
        await expect(async () => {
          const crossed = await papers(page).evaluate((stage) => {
            const svg = stage.querySelector<SVGSVGElement>(".front")!;
            const scale = svg.getBoundingClientRect().width / svg.clientWidth;
            const from = svg.getBoundingClientRect();
            const points = [...svg.querySelectorAll<SVGGeometryElement>("path, rect")].flatMap((one) => {
              const long = one.getTotalLength();
              return Array.from({ length: Math.ceil(long / 2) }, (_, i) => one.getPointAtLength(i * 2)).map(({ x, y }) => [from.left + x * scale, from.top + y * scale] as const);
            });
            const walk = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
            const found: string[] = [];
            while (walk.nextNode()) {
              const range = document.createRange();
              range.selectNodeContents(walk.currentNode);
              for (const { left, right, top, bottom, height } of range.getClientRects()) {
                const spare = height * 0.2;
                if (points.some(([x, y]) => x > left && x < right && y > top + spare && y < bottom - spare)) found.push(walk.currentNode.textContent!);
              }
            }
            return found;
          });
          expect(crossed).toEqual([]);
        }).toPass({ timeout: 5_000 });
      }
    }
  }
});

test("after a scroll of the papers the marked moment is the one in sight, and the axis shows it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await story(page);
  const marked = moments(page).and(page.locator("[aria-current=step]"));
  const seen = async (at: number) => {
    await expect(moments(page).nth(at)).toHaveAttribute("aria-current", "step");
    await expect(marked).toHaveCount(1);
    await expect(marked).toBeInViewport({ ratio: 0.9 });
    await expect(papers(page).locator(".doc").nth(at)).toBeInViewport();
  };
  await seen(0);
  for (const at of [3, 6, 1]) {
    await papers(page).evaluate((stage, at) => { const one = stage.querySelectorAll(".moment")[at]!; stage.scrollBy({ left: one.getBoundingClientRect().left - 24 }); }, at);
    await seen(at);
  }
  // A phone turned while the papers still move to the chosen moment.
  await moments(page).nth(5).click();
  await page.setViewportSize({ width: 844, height: 390 });
  await seen(5);
  await page.setViewportSize({ width: 390, height: 844 });
  await seen(5);
  await moments(page).nth(4).click();
  await seen(4);
  // A turned phone, and a wide window in which the last papers cannot come to the left edge.
  await page.setViewportSize({ width: 844, height: 390 });
  await seen(4);
  await page.setViewportSize({ width: 1440, height: 900 });
  await moments(page).last().click();
  await expect.poll(() => papers(page).evaluate((stage) => stage.scrollLeft + stage.clientWidth >= stage.scrollWidth - 4)).toBe(true);
  await seen(6);
  await page.setViewportSize({ width: 390, height: 844 });
  await seen(6);
});

test("the bar of a trial and the way back are always in sight, and never over the papers", async ({ page }) => {
  await story(page);
  await page.getByRole("button", { name: "A gdyby zapłacono dziś?" }).click();
  for (const [width, height] of [[1440, 900], [390, 844], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    if (width === 1440) await page.getByRole("button", { name: "Pokaż z bliska" }).click();
    for (const end of [0, 9_999]) {
      await page.locator(".way").evaluate((way, top) => way.scrollTo({ top }), end);
      for (const one of [page.getByText("Na próbę, nic się nie zapisało."), page.getByRole("button", { name: "Wróć do tego, co jest" })]) await expect(one).toBeInViewport({ ratio: 1 });
    }
    expect(await page.locator(".trail").evaluate((trail) => trail.querySelector("footer")!.getBoundingClientRect().top - trail.querySelector(".way")!.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(0);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  }
});
