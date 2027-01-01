import { expect, type Page, test } from "@playwright/test";
import { PASSWORD, USER } from "./login";

const say = async (page: Page, text: string) => {
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).fill(text);
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).press("Enter");
};
const field = (page: Page) => page.getByRole("textbox", { name: "Wiadomość", exact: true });
const tabs = (page: Page) => page.getByRole("navigation", { name: "Otwarte" });
const tab = (page: Page, name: string | RegExp) => tabs(page).getByRole("link", { name });
const shut = (page: Page, name: string) => tabs(page).getByRole("button", { name: `Zamknij kartę: ${name}` });
const main = (page: Page, name: string) => page.getByRole("navigation", { name: "Główna" }).getByRole("link", { name });
const title = (page: Page, name: string | RegExp) => page.getByRole("heading", { level: 1, name });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
/** Conversations made without the page, so that nothing is open yet. */
const make = async (page: Page, ...texts: string[]) => {
  const ids: string[] = [];
  for (const text of texts) {
    const id = `karta-${crypto.randomUUID()}`;
    const answer = await page.request.post("/api/chat", { data: { id, text, files: [], context: { parcelVariant: 0, parcelOpen: false } } });
    expect(answer.ok()).toBe(true);
    ids.push(id);
    await expect.poll(async () => ((await (await page.request.get("/api/conversations")).json()) as { id: string; active: boolean }[]).find((one) => one.id === id)?.active).toBe(false);
  }
  return ids;
};

test.beforeEach(async ({ page }) => { await page.request.get("http://127.0.0.1:3042/reset"); });

test("each open thing has a tab with an address, and Back and a new load of the page keep them", async ({ page }) => {
  await page.goto("/");
  await expect(main(page, "Biurko")).toHaveAttribute("aria-current", "page");
  await expect(tabs(page)).toBeHidden();
  await say(page, "Potrzebuję 31 ryz papieru A4");
  await expect(tab(page, "Potrzebuję 31 ryz papieru A4")).toHaveAttribute("aria-current", "page");
  const paper = page.url();
  await main(page, "Biurko").click();
  await expect(title(page, /^(Od czego zaczniemy|Nic na Ciebie nie czeka|Czeka|Biurko)/)).toBeVisible();
  await say(page, "Popraw błędy: Wczoraj poszłem do parku");
  await page.getByRole("article").getByRole("link", { name: /^Poprawiony tekst: / }).click();
  await expect(tab(page, /^Poprawiony tekst: /)).toHaveAttribute("aria-current", "page");
  await expect(tabs(page).getByRole("link")).toHaveCount(3);

  await tab(page, "Potrzebuję 31 ryz papieru A4").click();
  await expect(page).toHaveURL(paper);
  await expect(page.getByRole("region", { name: "Dostępność" })).toBeVisible();
  await page.goBack();
  await expect(title(page, /^Poprawiony tekst: /)).toBeVisible();
  await page.goBack();
  await expect(title(page, /^Popraw błędy/)).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(2);
  await page.reload();
  await expect(tabs(page).getByRole("link")).toHaveText([/^Potrzebuję 31 ryz/, /^Popraw błędy/, /^Poprawiony tekst/]);
});

test("closing a tab: another one stays where it is, and the current one gives its place to its neighbour and the focus with it", async ({ page }) => {
  const [first, second, third] = await make(page, "Potrzebuję 41 ryz papieru A4", "Potrzebuję 42 ryz papieru A4", "Potrzebuję 43 ryz papieru A4");
  for (const id of [first, second, third]) {
    await page.goto(`/?c=${id}`);
    await expect(tabs(page).locator("[aria-current]")).toBeVisible();
  }
  await shut(page, "Potrzebuję 41 ryz papieru A4").click();
  await expect(tabs(page).getByRole("link")).toHaveCount(2);
  await expect(tab(page, "Potrzebuję 43 ryz papieru A4")).toBeFocused();
  await expect(page).toHaveURL(`/?c=${third}`);
  await shut(page, "Potrzebuję 43 ryz papieru A4").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/?c=${second}`);
  await expect(tab(page, "Potrzebuję 42 ryz papieru A4")).toBeFocused();
  await shut(page, "Potrzebuję 42 ryz papieru A4").click();
  await expect(page).toHaveURL("/");
  await expect(tabs(page)).toBeHidden();
  await page.getByRole("link", { name: "Wszystkie rozmowy" }).click();
  await expect(page.getByRole("list", { name: "Lista rozmów" }).getByRole("link", { name: "Potrzebuję 42 ryz papieru A4" }).first()).toBeVisible();
});

test("a deleted conversation and a deleted artifact lose their tabs, and a new name comes to the tab", async ({ page }) => {
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto("/");
  await say(page, "Popraw błędy: Wczoraj poszłem do kina");
  await page.getByRole("article").getByRole("link", { name: /^Poprawiony tekst: / }).click();
  await page.getByRole("button", { name: "Zmień nazwę" }).click();
  await page.getByRole("textbox", { name: "Nazwa" }).fill("Tekst o kinie");
  await page.getByRole("button", { name: "Zapisz" }).click();
  await expect(tab(page, "Tekst o kinie")).toBeVisible();
  await page.getByRole("button", { name: "Usuń", exact: true }).click();
  await expect(page).toHaveURL("/artifacts");
  await expect(tab(page, "Tekst o kinie")).toHaveCount(0);
  await page.getByRole("link", { name: "Wszystkie rozmowy" }).click();
  await page.getByRole("button", { name: "Usuń rozmowę: Popraw błędy: Wczoraj poszłem do kina" }).click();
  await expect(tabs(page)).toBeHidden();
});

test("a message that is not sent waits in its conversation, and picked files are not dropped without a question", async ({ page }) => {
  const [first, second] = await make(page, "Potrzebuję 51 ryz papieru A4", "Potrzebuję 52 ryz papieru A4");
  await page.goto(`/?c=${first}`);
  await expect(tab(page, "Potrzebuję 51 ryz papieru A4")).toBeVisible();
  await page.getByRole("link", { name: "Wszystkie rozmowy" }).click();
  await page.getByRole("list", { name: "Lista rozmów" }).getByRole("link", { name: "Potrzebuję 52 ryz papieru A4" }).click();
  await field(page).fill("a do tego toner");
  await tab(page, "Potrzebuję 51 ryz papieru A4").click();
  await expect(page).toHaveURL(`/?c=${first}`);
  await expect(field(page)).toHaveValue("");
  await main(page, "Biurko").click();
  await expect(title(page, /^(Od czego zaczniemy|Nic na Ciebie nie czeka|Czeka|Biurko)/)).toBeVisible();
  await field(page).fill("zaczęte na biurku");
  await main(page, "Artefakty").click();
  await expect(title(page, "Artefakty")).toBeVisible();
  await shut(page, "Potrzebuję 52 ryz papieru A4").click();
  await main(page, "Biurko").click();
  await expect(field(page)).toHaveValue("zaczęte na biurku");
  await page.getByRole("link", { name: "Wszystkie rozmowy" }).click();
  await page.getByRole("list", { name: "Lista rozmów" }).getByRole("link", { name: "Potrzebuję 52 ryz papieru A4" }).click();
  await expect(field(page)).toHaveValue("a do tego toner");

  await field(page).fill("");
  await page.getByTestId("files").setInputFiles({ name: "faktura.xml", mimeType: "application/xml", buffer: Buffer.from("<a/>") });
  const asked: string[] = [];
  page.on("dialog", (dialog) => { asked.push(dialog.message()); void dialog.dismiss(); });
  await tab(page, "Potrzebuję 51 ryz papieru A4").click();
  await expect.poll(() => asked).toHaveLength(1);
  await shut(page, "Potrzebuję 52 ryz papieru A4").click();
  await expect.poll(() => asked).toHaveLength(2);
  expect(new Set(asked)).toEqual(new Set(["Masz tu tekst albo pliki, które nie są zapisane ani wysłane. Porzucić je?"]));
  await expect(page).toHaveURL(`/?c=${second}`);
  await expect(page.getByRole("list", { name: "Pliki do wysłania" }).getByRole("listitem")).toHaveCount(1);
});

test("a frame beside the tabs does not load again when another tab is closed or the menus open", async ({ page }) => {
  let loads = 0;
  page.on("request", (request) => { if (request.isNavigationRequest() && request.frame() !== page.mainFrame()) loads++; });
  const [paper, plot] = await make(page, "Potrzebuję 61 ryz papieru A4", "Pokaż działkę 326201_1.4119.16/9");
  await page.goto(`/?c=${paper}`);
  await expect(tab(page, "Potrzebuję 61 ryz papieru A4")).toBeVisible();
  await page.goto(`/?c=${plot}`);
  await page.getByRole("button", { name: "Otwórz działkę" }).click();
  const note = page.frameLocator("iframe").getByLabel("Notatka");
  await note.fill("niezapisane");
  await page.getByRole("group", { name: "Położenie okna" }).getByRole("button", { name: "Z prawej" }).click();
  await page.locator(".account > summary").click();
  await page.keyboard.press("Escape");
  if (!(await shut(page, "Potrzebuję 61 ryz papieru A4").isVisible())) await page.locator(".others > summary").click();
  await shut(page, "Potrzebuję 61 ryz papieru A4").click();
  await expect(tabs(page).getByRole("link")).toHaveCount(1);
  await expect(note).toHaveValue("niezapisane");
  expect(loads).toBe(1);
});

test("what does not fit is in a menu, the current one never, also on a phone", async ({ page }) => {
  const ids = await make(page, ...Array.from({ length: 8 }, (_, i) => `Potrzebuję 7${i} ryz papieru A4`));
  for (const id of ids) {
    await page.goto(`/?c=${id}`);
    await expect(tabs(page).locator("li.here")).toBeVisible();
  }
  const shown = tabs(page).locator(":scope > ul > li");
  const count = await shown.count();
  expect(count).toBeGreaterThanOrEqual(5);
  await expect(shown.last()).toHaveText("Potrzebuję 77 ryz papieru A4");
  const more = tabs(page).locator("summary");
  await expect(more).toContainText(`Pozostałe otwarte: ${8 - count}`);
  await more.focus();
  await page.keyboard.press("Enter");
  await tab(page, "Potrzebuję 70 ryz papieru A4").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/?c=${ids[0]}`);
  await expect(shown.first()).toHaveClass("here");
  await expect(shown).toHaveCount(count);

  for (const width of [390, 360, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(shown).toHaveText(["Potrzebuję 70 ryz papieru A4"]);
    await expect(more).toContainText("Pozostałe otwarte: 7");
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await expect(page.getByRole("button", { name: "Menu i rozmowy" })).toBeInViewport({ ratio: 1 });
  }
  await more.click();
  await expect(tabs(page).getByRole("listitem")).toHaveCount(8);
  const menu = (await tabs(page).locator(".menu > div").boundingBox())!;
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.x + menu.width).toBeLessThanOrEqual(320);
  await shut(page, "Potrzebuję 73 ryz papieru A4").click();
  await expect(tabs(page).getByRole("listitem")).toHaveCount(7);
  await tab(page, "Potrzebuję 74 ryz papieru A4").click();
  await expect(page).toHaveURL(`/?c=${ids[4]}`);
});

test.describe("one browser, two people", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the next person sees no names and no tabs of the one before, and a guest's tabs go with them to the account", async ({ page }) => {
    const kept = () => page.evaluate(() => JSON.stringify({ ...localStorage }));
    await page.goto("/");
    await say(page, "Potrzebuję 81 ryz papieru A4");
    await expect(tab(page, "Potrzebuję 81 ryz papieru A4")).toBeVisible();
    expect(await kept()).not.toContain("81 ryz");
    await page.getByText("Konto", { exact: true }).click();
    await page.getByRole("link", { name: "Zaloguj" }).click();
    await page.getByLabel("E-mail").fill(USER);
    await page.getByLabel("Hasło").fill(PASSWORD);
    await page.getByRole("button", { name: "Zaloguj" }).click();
    await expect(tab(page, "Potrzebuję 81 ryz papieru A4")).toBeVisible();
    const address = page.url();

    await page.getByText("Konto", { exact: true }).click();
    await page.getByRole("link", { name: "Konto i wylogowanie" }).click();
    await page.getByRole("button", { name: "Wyloguj" }).click();
    await page.getByText("Konto", { exact: true }).click();
    await expect(page.getByText("Rozmawiasz jako gość.")).toBeVisible();
    const lists = page.waitForResponse((answer) => new URL(answer.url()).pathname === "/api/conversations");
    await page.goto(address.includes("?c=") ? address : "/");
    await (await lists).finished();
    await expect(title(page, /^(Od czego zaczniemy|Nic na Ciebie nie czeka|Czeka|Biurko|Nowa rozmowa)/)).toBeVisible();
    await expect(page.getByText("Potrzebuję 81 ryz")).toHaveCount(0);
    await expect(tabs(page)).toBeHidden();
    expect(await kept()).not.toContain("81 ryz");
  });
});
