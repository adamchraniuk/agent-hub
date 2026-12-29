import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { ENGLISH_STATE } from "./setup";

test.use({ locale: "en-US", storageState: ENGLISH_STATE });
const RECT = "206101_1.0013.366/46";
const NARROW = "206101_1.0002.506/19";
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true }).click();

/** Lines with Polish words. What comes from Polish offices is marked as Polish in the page, and names of places are not translated. */
async function leftover(where: Locator): Promise<string[]> {
  const lines = await where.evaluate((root) => {
    const out: string[] = [];
    const walk = (e: Element) => {
      if (e.matches("[lang=pl], script, style")) return;
      for (const name of ["aria-label", "placeholder", "title"]) if (e.getAttribute(name)) out.push(e.getAttribute(name)!);
      for (const n of e.childNodes) {
        if (n.nodeType === Node.TEXT_NODE && n.textContent!.trim()) out.push(n.textContent!.trim());
        if (n instanceof Element) walk(n);
      }
    };
    walk(root);
    return out;
  });
  const names = /Białystok|Białymstoku|Białostoczek Płn\.|Słoboda|Starosielce|Wysoki Stoczek|Bacieczki|Rejestr Urbanistyczny|Język \/ Language/g;
  return lines.filter((t) => /[ąćęłńóśźż]|\b(?:nie|jest|oraz|brak|dla|taras|dom|miejsc|plan nr|geometria|ewidencja|obwód|maksimum)\b/i.test(t.replace(names, "")));
}

test("the whole path of a plot is in English, and the choice of the person goes before the browser", async ({ page }) => {
  await page.goto(`/?parcel=${encodeURIComponent(NARROW)}`);
  await expect(page.getByTestId("area")).toHaveText("1,225.6 m²");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const clean = async () => expect(await leftover(page.locator("body"))).toEqual([]);
  await clean();
  await page.getByRole("button", { name: "Add a task" }).first().click();
  await expect(page.getByTestId("task")).toContainText("Check: ");
  await clean();
  await tab(page, "Plan");
  await page.getByRole("button", { name: "Read the resolution" }).click();
  await expect(page.getByLabel("Building coverage, max.")).toHaveValue("40");
  await clean();
  await page.getByRole("button", { name: "Confirm the parameters" }).click();
  await tab(page, "Brief");
  await clean();
  await page.getByRole("button", { name: "Lay out two variants" }).click();
  await expect(page.getByRole("heading", { name: "Meets the checked rules" })).toBeVisible();
  await page.getByRole("button", { name: "More green space" }).click();
  await page.getByLabel("Element", { exact: true }).selectOption("house");
  await page.getByTestId("inspector").getByLabel("Position X").fill("2");
  await expect(page.getByRole("heading", { name: /Broken rules/ })).toBeVisible();
  await expect(page.getByTestId("edits")).toContainText("moved by");
  await clean();
  await page.screenshot({ path: "test-results/en-layout.png" });
  await tab(page, "Decision");
  await page.getByLabel("Result").fill("Confirmed by the surveyor");
  await page.getByRole("button", { name: "Close with the result" }).click();
  await page.getByLabel("Reason").fill("It fits.");
  await page.getByRole("button", { name: "Save the decision" }).click();
  await expect(page.getByText("Saved: Continue the analysis, Anna, designer")).toBeVisible();
  await clean();

  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Polski" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "pl");
  await expect(page.getByTestId("area")).toHaveText("1225,6 m²");
  await expect(page.getByTestId("findings")).toContainText("Anna, projektantka");
  await tab(page, "Układ");
  await expect(page.getByRole("button", { name: "Więcej zieleni" })).toBeVisible();
});

test("a garden and its PDF are in English", async ({ page }) => {
  await page.goto(`/?parcel=${encodeURIComponent(RECT)}`);
  await tab(page, "Brief");
  await page.getByRole("radio", { name: /Garden/ }).check();
  await page.getByRole("button", { name: "Design two garden variants" }).click();
  await expect(page.getByTestId("garden-list")).toContainText("Plants to buy");
  await expect(page.getByRole("button", { name: "Natural garden" })).toBeVisible();
  expect(await leftover(page.locator("body"))).toEqual([]);
  await page.screenshot({ path: "test-results/en-garden.png" });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download PDF" }).click()]);
  await download.saveAs("test-results/en-garden.pdf");
  expect((await readFile("test-results/en-garden.pdf")).length).toBeGreaterThan(5000);
});

test("the map and the frame in the hub take the language from the same cookie", async ({ page, context, baseURL }) => {
  await page.route(/geoportal\.gov\.pl|gugik\.gov\.pl|openstreetmap\.org/, (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Choose a plot" })).toBeVisible();
  await page.getByText("Example plots").click();
  await expect(page.getByRole("button", { name: /Wide, by a street/ })).toBeVisible();
  expect(await leftover(page.locator("body"))).toEqual([]);

  const host = createServer((_, answer) => answer.setHeader("Content-Type", "text/html").end(`<iframe style="width:1000px;height:800px" src="${baseURL}/?embed=1&parcel=${encodeURIComponent(NARROW)}"></iframe>`));
  await new Promise<void>((done) => host.listen(3025, "127.0.0.1", done));
  try {
    const editor = page.frameLocator("iframe");
    await page.goto("http://127.0.0.1:3025/");
    await expect(editor.getByRole("tab", { name: "Brief" })).toBeVisible();
    await expect(editor.getByRole("button", { name: "Polski" })).toHaveCount(0);
    await context.addCookies([{ name: "agent-hub.language", value: "pl", domain: "127.0.0.1", path: "/", sameSite: "Lax" }]);
    await page.reload();
    await expect(editor.getByRole("tab", { name: "Zamierzenie" })).toBeVisible();
  } finally { host.close(); }
});
