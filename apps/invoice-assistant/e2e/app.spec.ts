import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { chip, companyOf, history, invoices, monthOf, more, overflows, rows, said, shoot, tab } from "./screen.ts";
import { ADMIN, AUTH_PORT, ENGLISH, framing, GUEST, IMPORTING, IMPORTING_GUEST, NORTHDESK, RESTORING } from "./setup.ts";

const LOGIN = `http://127.0.0.1:${AUTH_PORT}/login`;
const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && !/Failed to load resource/.test(message.text()) && errors.push(message.text()));
});
test.afterEach(() => expect(errors).toEqual([]));

test("a person finds an Invoice with the filters and sees its lines, sums and Source", async ({ page }) => {
  await page.goto("/");
  await expect(companyOf(page).getByRole("option")).toHaveText(["Wszystkie firmy", "Northdesk", "Kwarcowa Piekarnia", "Studio Trzmiel"]);
  await expect(rows(page).first()).toBeVisible();
  const all = await rows(page).count();
  await shoot(page, "list");

  await companyOf(page).selectOption("Northdesk");
  await monthOf(page).selectOption({ index: 2 });
  await expect.poll(() => rows(page).count()).toBeLessThan(20);
  const month = await rows(page).count();
  await more(page, "Tylko źródło: Northdesk");
  await expect(rows(page)).toHaveCount(3);
  expect(all).toBeGreaterThan(3);
  await expect(page.getByTestId("sum-cost")).toContainText("0,00 zł");
  await chip(page, "Do sprawdzenia").click();
  await expect(rows(page)).toHaveCount(1);

  await rows(page).getByRole("button", { name: /Harbourlight Dental Clinic/ }).click();
  const view = page.getByRole("region", { name: "Faktura", exact: true });
  await expect(view.getByTestId("source")).toHaveText("Northdesk");
  await expect(view.getByRole("row", { name: /Papier ksero A4 80 g, biały/ })).toContainText("100 ryza × 18,90 zł");
  await expect(view.getByTestId("total")).toHaveText("Razem2898,00 zł666,54 zł3564,54 zł");
  await shoot(page, "invoice");

  await page.reload();
  await expect(view.getByTestId("source")).toHaveText("Northdesk");
  await expect(rows(page)).toHaveCount(1);
  await page.goBack();
  await expect(view).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await page.getByLabel("Szukaj faktury").fill("nikt taki");
  await expect(page.getByText("Żadna faktura nie pasuje do tych filtrów.")).toBeVisible();
  await page.getByRole("button", { name: "Wyczyść filtry" }).click();
  await expect(rows(page)).toHaveCount(month);
  await page.getByLabel("Szukaj faktury").fill("3564,54");
  await expect(rows(page)).toHaveCount(1);
  await page.getByLabel("Szukaj faktury").fill("");
  await companyOf(page).selectOption("Wszystkie firmy");
  await monthOf(page).selectOption("Wszystkie miesiące");
  await expect(rows(page)).toHaveCount(all);
});

test("a click right after \"back\" counts while Next.js still loads the page of the address before it", async ({ page }) => {
  await page.goto("/");
  await expect(rows(page).first()).toBeVisible();
  const all = await rows(page).count();
  await more(page, "Tylko źródło: Northdesk");
  await rows(page).first().getByRole("button").click();
  await expect(page.getByTestId("total")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("total")).toBeVisible();

  let asked = 0;
  let letGo = () => {};
  const held = new Promise<void>((done) => { letGo = done; });
  await page.route(/_rsc=/, async (route) => {
    if (++asked > 1) await held;
    await route.continue();
  });
  await page.goBack();
  await expect(page.getByTestId("total")).toHaveCount(0);
  await expect.poll(() => asked).toBe(2);
  await page.getByRole("button", { name: "Pokaż każde", exact: true }).click();
  await expect(rows(page)).toHaveCount(all);
  letGo();
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL("/");
  await expect(rows(page)).toHaveCount(all);
  await companyOf(page).selectOption("Northdesk");
  await expect(page).toHaveURL(/\?company=[^&]+$/);
  await expect(page.getByTestId("count")).not.toHaveText(String(all));
});

test.describe(() => {
  test.use({ storageState: RESTORING });
  test("restoring the data asks first, and says when it is done", async ({ page }) => {
    let restored = 0;
    page.on("request", (request) => { if (request.url().endsWith("/api/office/restore")) restored++; });
    await page.goto("/");
    await expect(rows(page).first()).toBeVisible();
    const before = await rows(page).allTextContents();
    await companyOf(page).selectOption("Studio Trzmiel");

    const question = page.getByRole("dialog", { name: "Przywrócić dane przykładowe?" });
    await more(page, "Przywróć dane przykładowe…");
    await shoot(page, "restore");
    await question.getByRole("button", { name: "Anuluj" }).click();
    await expect(question).toBeHidden();
    expect(restored).toBe(0);

    await more(page, "Przywróć dane przykładowe…");
    await question.getByRole("button", { name: "Przywróć", exact: true }).click();
    await expect(said(page, "Dane przykładowe są znowu takie jak na początku.")).toBeVisible();
    await expect(question).toBeHidden();
    await expect(rows(page)).toHaveCount(before.length);
    await expect(rows(page)).toHaveText(before);
    expect(restored).toBe(1);
  });
});

test("an unknown Invoice says so, a month that is none is left out, and the person can go on", async ({ page }) => {
  // Next.js keeps an empty alert of its own on every page.
  const refused = (text: string) => page.getByRole("alert").filter({ hasText: text });
  await page.goto("/?invoice=nothing");
  await expect(refused("Tej faktury już nie ma")).toBeVisible();
  await expect(rows(page).first()).toBeVisible();
  await page.getByRole("button", { name: "Wróć do listy" }).click();
  await expect(refused("Tej faktury już nie ma")).toHaveCount(0);
  await expect(page).not.toHaveURL(/invoice=/);
  await page.goto("/?month=never");
  await expect(rows(page).first()).toBeVisible();
  await expect(monthOf(page).locator("option:checked")).toHaveText("Wszystkie miesiące");
  await expect(refused("Nie")).toHaveCount(0);
});

test.describe(() => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test("a visitor without a session goes to the login and comes back to the same place", async ({ request, baseURL }) => {
    const answer = await request.get("/?month=2026-11", { maxRedirects: 0 });
    expect(answer.status()).toBe(307);
    expect(answer.headers().location).toBe(`${LOGIN}?to=${encodeURIComponent(`${baseURL}/?month=2026-11`)}`);
    expect((await request.get("/api/invoices")).status()).toBe(401);
  });
});

test.describe(() => {
  test.use({ storageState: GUEST });
  test("a guest has the screen in the hub's frame, and not on a page of its own", async ({ page, request, baseURL }) => {
    const alone = await request.get("/?embed=1", { maxRedirects: 0, headers: { "sec-fetch-dest": "document" } });
    expect([alone.status(), alone.headers().location?.split("?")[0]]).toEqual([307, LOGIN]);
    expect((await request.get("/", { maxRedirects: 0 })).status()).toBe(307);

    for (const width of [1000, 380]) {
      await page.goto(framing(`${baseURL}/?embed=1`, width));
      const screen = page.frameLocator("iframe");
      await expect(rows(screen).first()).toBeVisible();
      await expect(screen.getByRole("button", { name: "English" })).toHaveCount(0);
      expect(await overflows(screen.locator("body"))).toBe(false);
      await shoot(page, `frame-${width}`);
      await invoices(screen).first().getByRole("button").click();
      await expect(screen.getByTestId("total")).toBeVisible();
      expect(await overflows(screen.locator("body"))).toBe(false);
      await shoot(page, `frame-${width}-invoice`);
      if (width === 1000) {
        await expect(invoices(screen).first()).toBeVisible();
        continue;
      }
      await screen.getByRole("button", { name: "Wróć do listy" }).click();
      await expect(invoices(screen).first().getByRole("button")).toBeFocused();
    }
  });
});

const SAMPLE = "samples/cost-bakery.xml";

test.describe(() => {
  test.use({ storageState: IMPORTING });
  test("a person imports from the simulated KSeF and from files, and one bad file does not stop the others", async ({ page }) => {
    await page.goto("/");
    await expect(rows(page).first()).toBeVisible();
    const before = await rows(page).count();
    await tab(page, "Dodaj faktury").click();
    const adding = page.getByRole("region", { name: "Dodaj faktury" });
    await expect(adding.getByText("Aplikacja nie łączy się z prawdziwym KSeF.")).toBeVisible();
    await expect(adding.getByRole("button", { name: "Z Northdesk" })).toHaveCount(0);
    await shoot(page, "import-empty");
    await adding.getByRole("button", { name: "Z symulacji KSeF" }).click();
    await expect(adding.getByRole("status")).toHaveText("Nowe faktury z KSeF (symulacja): 8.");
    await expect(history(page).getByText("Dodana", { exact: true })).toHaveCount(8);
    const counted = async (more: number) => {
      await tab(page, "Miesiąc").click();
      await expect(rows(page)).toHaveCount(before + more);
      await tab(page, "Dodaj faktury").click();
    };
    await counted(9);

    const xml = readFileSync(SAMPLE, "utf8");
    const file = (name: string, content: string) => ({ name, mimeType: "text/xml", buffer: Buffer.from(content) });
    await adding.getByTestId("files").setInputFiles([
      file("opakowania.xml", xml),
      file("stawka.xml", xml.replace("<P_12>8<", "<P_12>99<")),
      file("zdjecie.xml", "PK"),
      file("ogromny.xml", `<a>${" ".repeat(1_000_001)}</a>`),
    ]);
    await expect(adding.getByRole("alert").getByRole("listitem")).toHaveCount(2);
    await expect(adding.getByRole("alert")).toContainText("zdjecie.xml: To nie jest plik XML, PDF ani zdjęcie");
    await expect(adding.getByRole("alert")).toContainText("ogromny.xml: Plik XML jest za duży. Limit to 1 MB.");
    const failed = history(page).filter({ hasText: "stawka.xml" });
    await expect(failed).toContainText("Nie udało się");
    await expect(failed).toContainText("Nieprawidłowa wartość pola P_12.");
    await shoot(page, "import");
    await counted(10);
    await expect(adding.getByRole("alert").getByRole("listitem")).toHaveCount(2);
    const refused = page.waitForResponse(async (r) => /\/imports(\?|$)/.test(r.url()) && r.request().method() === "GET" && (await r.json()).imports.some((one: { name: string; state: string }) => one.name === "stawka.xml" && one.state === "failed"));
    await failed.getByRole("button", { name: "Spróbuj ponownie" }).click();
    await refused;
    await expect(failed).toContainText("P_12");
    await failed.getByRole("button", { name: "Usuń" }).click();
    await expect(failed).toHaveCount(0);

    await adding.getByRole("button", { name: "Z symulacji KSeF" }).click();
    await expect(adding.getByRole("status")).toHaveText("W KSeF (symulacja) nie ma nic nowego.");
    await counted(10);

    await history(page).getByRole("button", { name: "OR/2026/12/308" }).click();
    const view = page.getByRole("region", { name: "Faktura", exact: true });
    await expect(view.getByTestId("total")).toHaveText("Razem277,55 zł50,34 zł327,89 zł");
    await expect(view.getByRole("row", { name: /Torba papierowa/ })).toContainText("1500 szt. × 0,1217 zł");
    const download = page.waitForEvent("download");
    await view.getByRole("link", { name: "opakowania.xml" }).click();
    expect(readFileSync((await (await download).path())!, "utf8")).toBe(xml);
    await shoot(page, "imported");
  });
});

test.describe(() => {
  test.use({ storageState: ADMIN });
  test("an admin accepts an order in Northdesk and imports its Invoice", async ({ page, request }) => {
    await page.goto("/");
    await tab(page, "Dodaj faktury").click();
    const adding = page.getByRole("region", { name: "Dodaj faktury" });
    const fetchOrders = adding.getByRole("button", { name: "Z Northdesk" });
    await fetchOrders.click();
    await expect(adding.getByRole("status")).toHaveText("W Northdesk nie ma nowych przyjętych zamówień.");

    const [order] = (await (await request.get(`${NORTHDESK}/api/order-requests`)).json()) as { id: string }[];
    expect((await request.post(`${NORTHDESK}/api/order-requests/${order!.id}/decide`, { data: { decision: "accepted", version: 0 } })).ok()).toBe(true);
    await fetchOrders.click();
    await expect(adding.getByRole("status")).toHaveText("Nowe faktury z Northdesk: 1.");
    await expect(history(page).getByText("Dodana", { exact: true })).toHaveCount(1);
    await shoot(page, "import-northdesk");

    await history(page).getByRole("button", { name: /^ND\/\d{4}\/\d{2}\/[A-Z2-7]{6}$/ }).click();
    const view = page.getByRole("region", { name: "Faktura", exact: true });
    await expect(view.getByTestId("source")).toHaveText("Northdesk");
    await expect(view.getByText("Amber Quay Logistics S.A.").first()).toBeVisible();
    await expect(view.getByRole("row", { name: /Papier ksero A4 80 g, biały/ })).toContainText("20 ryza (500 ark.) × 18,90 zł");
    await shoot(page, "northdesk-invoice");

    await page.goto(framing("http://127.0.0.1:3061/?embed=1", 380));
    const screen = page.frameLocator("iframe");
    await tab(screen, "Dodaj faktury").click();
    await expect(screen.getByRole("button", { name: "Z Northdesk" })).toBeVisible();
    expect(await overflows(screen.locator("body"))).toBe(false);
    await shoot(page, "frame-380-northdesk");
  });
});

test.describe(() => {
  test.use({ storageState: IMPORTING_GUEST });
  test("a guest imports in a narrow frame of the hub", async ({ page, baseURL }) => {
    await page.goto(framing(`${baseURL}/?embed=1`, 380));
    const screen = page.frameLocator("iframe");
    await expect(rows(screen).first()).toBeVisible();
    await tab(screen, "Dodaj faktury").click();
    await screen.getByRole("button", { name: "Z symulacji KSeF" }).click();
    await expect(history(screen).getByText("Dodana", { exact: true })).toHaveCount(8);
    await screen.getByTestId("files").setInputFiles({ name: "bardzo-dluga-nazwa-pliku-bez-zadnych-odstepow-2026-12-30.xml", mimeType: "text/xml", buffer: Buffer.from("<a/>") });
    await expect(history(screen).first()).toContainText("To nie jest e-faktura w strukturze FA(3).");
    expect(await overflows(screen.locator("body"))).toBe(false);
    await shoot(page, "frame-380-import");
  });
});

test("only the hub may show the screen in a frame", async ({ request }) => {
  expect((await request.get("/?embed=1")).headers()["content-security-policy"]).toBe("frame-ancestors http://127.0.0.1:3062");
});

test.describe(() => {
  test.use({ storageState: ENGLISH, locale: "en-US" });
  test("the screen is in English, and the choice of the person goes before the browser", async ({ page }) => {
    /** Texts of the Invoices themselves are marked as Polish. */
    const leftover = () => page.locator("body").evaluate((root) => {
      const texts: string[] = [];
      const walk = (element: Element) => {
        if (element.matches("[lang=pl], script, style, option")) return;
        for (const name of ["aria-label", "title"]) if (element.getAttribute(name)) texts.push(element.getAttribute(name)!);
        for (const node of element.childNodes) {
          if (node.nodeType === Node.TEXT_NODE) texts.push(node.textContent!);
          if (node instanceof Element) walk(node);
        }
      };
      walk(root);
      return texts.filter((text) => /[ąćęłńóśźż]|\b(?:nie|jest|oraz|faktur\w*|dane|brak)\b/i.test(text.replace("Język / Language", "")));
    });
    await page.goto("/");
    await page.getByRole("list", { name: "Invoices", exact: true }).getByRole("listitem").filter({ has: page.locator("[id^=invoice-]") }).first().getByRole("button").click();
    await expect(page.getByTestId("total")).toContainText("PLN");
    expect(await leftover()).toEqual([]);
    await shoot(page, "english");
    await page.getByRole("group", { name: "State" }).getByRole("button", { name: /^Findings/ }).click();
    await page.getByRole("list", { name: "Invoices", exact: true }).getByRole("button", { name: /Sums disagree/ }).click();
    await expect(page.getByRole("region", { name: "Sums disagree" })).toContainText(/VAT from the lines\s*PLN/);
    expect(await leftover()).toEqual([]);
    await tab(page, "One by one").click();
    await expect(page.getByRole("button", { name: "Leave for later" })).toBeVisible();
    expect(await leftover()).toEqual([]);
    await tab(page, "Add invoices").click();
    await page.getByTestId("files").setInputFiles({ name: "a.xml", mimeType: "text/xml", buffer: Buffer.from("<a/>") });
    await expect(page.getByText("This is not an e-invoice in the FA(3) structure.")).toBeVisible();
    expect(await leftover()).toEqual([]);
    await page.locator("summary").filter({ hasText: "Settings" }).click();
    await page.getByRole("button", { name: "Polski" }).click();
    await expect(page.getByRole("heading", { name: "Asystent faktur" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "pl");
  });
});
