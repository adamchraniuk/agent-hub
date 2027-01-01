import { readFileSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { finding, history, overflows, rows, shoot, viewOf, watch } from "./screen.ts";
import { BARS, framing, SHEETS, STAMPING, STATE, TRYING } from "./setup.ts";

let errors: string[] = [];
test.beforeEach(({ page }) => { errors = watch(page); });
test.afterEach(() => expect(errors).toEqual([]));

/** Paid too late, with a wrong tax number of the seller and a wrong VAT in the total. */
const THREE = [["0067633605", "0067633650"], ["<Termin>2026-12-29", "<Termin>2026-12-22"], ["<P_14_1>43.14", "<P_14_1>34.14"], ["<P_15>327.89", "<P_15>318.89"]].reduce((text, [from, to]) => {
  expect(text).toContain(from!);
  return text.replace(from!, to!);
}, readFileSync("samples/cost-bakery.xml", "utf8"));

interface Box { left: number; right: number; top: number; bottom: number }
/** The notes from the first, each with its place, and the paper. */
const laid = (view: Locator) => view.locator(".spread").evaluate((root) => {
  const box = (one: Element): Box => { const { left, right, top, bottom } = one.getBoundingClientRect(); return { left, right, top, bottom }; };
  const notes = [...root.querySelectorAll<HTMLElement>("[data-note]")];
  return { paper: box(root.querySelector(".doc")!), notes: notes.map((note) => ({ name: note.getAttribute("aria-label"), note: box(note), title: box(note.querySelector("h3")!), place: box(root.querySelector(`[data-of="${note.dataset.note}"]`)!) })) };
});
const open = async (page: Page, name: RegExp | string) => { await page.goto("/"); await rows(page).filter({ hasText: name }).first().getByRole("button").click(); };

test.describe("three Findings", () => {
  test.use({ storageState: SHEETS });
  test("stand beside their places on a wide screen and under them in a narrow one, in the order of the document", async ({ page, baseURL }) => {
    await page.goto("/?tab=add");
    await page.getByTestId("files").setInputFiles({ name: "trzy.xml", mimeType: "text/xml", buffer: Buffer.from(THREE) });
    await history(page).getByRole("button", { name: "OR/2026/12/308" }).click();
    await expect(page).toHaveURL(/invoice=/);
    const { search } = new URL(page.url());

    for (const language of ["pl", "en"]) {
      if (language === "en") {
        await page.locator("summary", { hasText: "Ustawienia" }).click();
        await page.getByRole("button", { name: "English" }).click();
      }
      const view = page.getByRole("region", { name: language === "pl" ? "Faktura" : "Invoice", exact: true });
      const names = language === "pl" ? ["Po terminie", "Błędny NIP", "Kwoty się nie zgadzają"] : ["Overdue", "Wrong tax number", "Sums disagree"];
      for (const width of [1440, 1920]) {
        await page.setViewportSize({ width, height: 1100 });
        await expect(async () => {
          const { paper, notes } = await laid(view);
          expect(notes.map(({ name }) => name)).toEqual(names);
          notes.forEach(({ note, title, place }, at) => {
            expect(note.left).toBeGreaterThan(paper.right);
            expect(title.bottom).toBeGreaterThan(place.top);
            if (at) expect(note.top).toBeGreaterThanOrEqual(notes[at - 1]!.note.bottom);
          });
          expect(Math.abs(notes[0]!.title.top - notes[0]!.place.top)).toBeLessThan(8);
        }).toPass();
        expect(await overflows(page.locator("body"))).toBe(false);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(async () => {
        const { paper, notes } = await laid(view);
        for (const { note, place } of notes) {
          expect(note.top).toBeGreaterThanOrEqual(place.bottom);
          expect(note.top - place.bottom).toBeLessThan(70);
          expect([Math.round(note.left), Math.round(note.right)]).toEqual([Math.round(paper.left), Math.round(paper.right)]);
        }
      }).toPass();
      expect(await overflows(page.locator("body"))).toBe(false);
      await shoot(page, `sheet-three-phone-${language}`);
    }

    await page.setViewportSize({ width: 1440, height: 1100 });
    const note = (name: string) => page.getByRole("region", { name, exact: true });
    await page.locator("mark[data-place=tax_id]").focus();
    for (const button of [note("Wrong tax number").getByRole("button", { name: "Write to the company" }), note("Wrong tax number").getByRole("button", { name: "This is fine…" }), note("Sums disagree").getByRole("button", { name: "Write to the company" })]) {
      await page.keyboard.press("Tab");
      await expect(button).toBeFocused();
    }
    await note("Wrong tax number").getByRole("button", { name: "This is fine…" }).click();
    await note("Wrong tax number").getByLabel("Why is this fine?").fill("A longer reason makes the note taller");
    await expect(async () => {
      const { notes } = await laid(page.getByRole("region", { name: "Invoice", exact: true }));
      expect(notes[2]!.note.top).toBeGreaterThanOrEqual(notes[1]!.note.bottom);
    }).toPass();

    await page.reload();
    await page.goto(framing(`${baseURL}/${search}&embed=1`, 380));
    const screen = page.frameLocator("iframe");
    await expect(screen.locator("[data-note]")).toHaveCount(3);
    expect(await overflows(screen.locator("body"))).toBe(false);
  });
});

for (const [size, width, height] of [["a wide screen", 1440, 900], ["a phone", 390, 800]] as const) {
  test.describe(() => {
    test.use({ storageState: STATE, viewport: { width, height } });
    test(`a click in an answer leads to the place of the Finding on ${size}`, async ({ page }) => {
      await page.goto("/");
      const agent = page.getByRole("region", { name: "Zapytaj agenta" });
      await agent.getByLabel("Pytanie").fill("Czego brakuje w Northdesk w zeszłym miesiącu?");
      await agent.getByLabel("Pytanie").press("Enter");
      await agent.getByRole("button", { name: /^Po terminie/ }).click();
      const place = viewOf(page).getByTestId("due").locator("mark");
      await expect(place).toBeFocused();
      await expect(place).toBeInViewport();
      await expect(finding(viewOf(page), "Po terminie")).toBeVisible();
    });
  });
}

test.describe("a trial", () => {
  test.use({ storageState: TRYING });
  test("shows an Invoice as if it were paid today, saves nothing and can be left", async ({ page }) => {
    const sent: string[] = [];
    page.on("request", (request) => { if (request.method() !== "GET") sent.push(request.url()); });
    await open(page, "Po terminie");
    const [view, bar] = [viewOf(page), page.getByRole("group", { name: "Decyzja" })];
    const note = finding(view, "Po terminie");
    await expect(note.getByRole("button", { name: "Jest zapłacona" })).toBeVisible();
    await bar.getByRole("button", { name: "A gdyby zapłacono dziś?" }).click();
    await expect(note).toContainText("Na próbę: ta uwaga znika");
    await expect(note.getByRole("button")).toHaveCount(0);
    await expect(view.getByTestId("paid")).toHaveText("dziś, na próbę");
    await expect(bar).toContainText("Na próbę, nic się nie zapisało.");
    await expect(bar.getByRole("button")).toHaveCount(1);
    await expect(bar.getByRole("button", { name: "Wróć do tego, co jest" })).toBeFocused();
    await shoot(page, "sheet-trial");
    await page.keyboard.press("Enter");
    await expect(note.getByRole("button", { name: "Jest zapłacona" })).toBeVisible();
    await bar.getByRole("button", { name: "A gdyby zapłacono dziś?" }).click();
    await page.reload();
    await expect(view.getByTestId("paid")).toContainText("brak informacji");
    await expect(note.getByRole("button", { name: "Jest zapłacona" })).toBeVisible();
    expect(sent).toEqual([]);

    await open(page, "Do sprawdzenia");
    await expect(bar.getByRole("button", { name: "Zatwierdź" })).toBeVisible();
    await expect(bar.getByRole("button", { name: "A gdyby zapłacono dziś?" })).toHaveCount(0);
  });
});

test.describe("the bar with the decision", () => {
  test.use({ storageState: BARS });
  test("takes at most two rows in a narrow frame, with the reason and the trial, in both languages", async ({ page, browser, baseURL }) => {
    await page.goto("/?tab=add");
    await page.getByTestId("files").setInputFiles({ name: "trzy.xml", mimeType: "text/xml", buffer: Buffer.from(THREE) });
    await history(page).getByRole("button", { name: "OR/2026/12/308" }).click();
    await expect(page).toHaveURL(/invoice=/);
    const { search } = new URL(page.url());
    await open(page, /Biurowiec Pod Klonem.*Po terminie/);
    await expect(page).toHaveURL(/invoice=/);
    const approved = new URL(page.url()).search;
    for (const [locale, name, trial, why] of [["pl-PL", "Decyzja", "A gdyby zapłacono dziś?", "Zatwierdzisz po wyjaśnieniu uwag."], ["en-GB", "Decision", "What if it were paid today?", "You can approve it after the findings are closed."]] as const) {
      const context = await browser.newContext({ locale, storageState: BARS });
      const narrow = await context.newPage();
      for (const [address, text] of [[search, why], ["?tab=queue", why], [approved, /^(Zatwierdzona|Approved)\.$/]] as const) {
        for (const width of [380, 360]) {
          await narrow.goto(framing(`${baseURL}/${address}&embed=1`, width));
          const screen = narrow.frameLocator("iframe");
          const bar = screen.getByRole("group", { name });
          await expect(bar.getByText(text)).toBeVisible();
          const link = bar.getByRole("button", { name: trial });
          for (const button of await bar.getByRole("button").all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
          if (width === 380) expect((await bar.boundingBox())!.height).toBeLessThanOrEqual(122);
          expect(await overflows(screen.locator("body"))).toBe(false);
          expect(await bar.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
          await link.click();
          await expect(bar.getByRole("button")).toBeFocused();
          expect(await overflows(screen.locator("body"))).toBe(false);
        }
      }
      await context.close();
    }
  });
});

test.describe("a stamp", () => {
  test.use({ storageState: STAMPING, timezoneId: "Pacific/Kiritimati" });
  test("comes with a decision, says the day and the person, and goes when the decision is taken back", async ({ page }) => {
    await open(page, "Kawiarnia Pod Żaglem");
    const view = viewOf(page);
    const stamp = view.locator(".stamp");
    await expect(view.getByTestId("total")).toBeVisible();
    await expect(stamp).toHaveCount(0);
    for (const [button, word] of [["Zatwierdź", "Zatwierdzona"], ["Odrzuć", "Odrzucona"]] as const) {
      await view.getByRole("button", { name: button }).click();
      await expect(stamp).toHaveText(new RegExp(`^${word}\\d{1,2} \\p{L}+ \\d{4}, user$`, "u"));
      const day = (await stamp.locator("span").textContent())!.split(",")[0]!;
      await expect(view.getByRole("region", { name: "Historia decyzji" }).getByRole("listitem").last()).toContainText(day);
      await view.getByRole("button", { name: "Cofnij decyzję" }).click();
      await expect(stamp).toHaveCount(0);
    }
    await page.goto("/?state=approved");
    await rows(page).first().getByRole("button").click();
    await expect(stamp).toHaveText("Zatwierdzona");
  });
});

test("an Invoice that did not come is an empty sheet beside the last one that did", async ({ page }) => {
  await open(page, "Brak faktury");
  const view = page.getByRole("region", { name: "Uwaga", exact: true });
  await expect(view.locator(".absent")).toContainText(/Fakturabrak.*listopad 2026.*Telekom Świerszcz.*Kwarcowa Piekarnia/);
  await expect(finding(view, "Brak faktury")).toContainText("Przychodziła co miesiąc");
  const last = view.getByRole("region", { name: "Ostatnia, która przyszła" });
  await expect(last).toContainText("TS/2026/10/5588");
  await last.getByRole("button", { name: "Pokaż ostatnią" }).click();
  await expect(viewOf(page).getByRole("heading", { name: /TS\/2026\/10\/5588/ })).toBeFocused();
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goBack();
  await expect(last).toBeVisible();
  expect(await overflows(page.locator("body"))).toBe(false);
});
