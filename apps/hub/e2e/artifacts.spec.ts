import { expect, type Page, test } from "@playwright/test";

const AGENTS = "http://127.0.0.1:3042";
const say = async (page: Page, text: string) => {
  await page.getByLabel("Wiadomość").fill(text);
  await page.getByLabel("Wiadomość").press("Enter");
};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("artifacts: found on their page, opened in an earlier version, continued from it, renamed and deleted", async ({ page }) => {
  await page.goto("/");
  await say(page, "Komputer do gier w 1440p do 9000 zł");
  await expect(page.getByTestId("build")).toHaveCount(2);
  await say(page, "Zrób to ciszej");
  await expect(page.getByText(/^Artefakt: Komputer: .* v2$/)).toBeVisible();
  await page.getByRole("button", { name: "Nowa rozmowa" }).click();
  await say(page, "Popraw błędy: Wczoraj poszłem do sklepu po 2 chleby i masło");
  await expect(page.getByText(/^Artefakt: Poprawiony tekst: .* v1$/)).toBeVisible();

  await page.getByRole("link", { name: "Artefakty" }).click();
  const list = page.getByRole("list", { name: "Lista artefaktów" }).getByRole("listitem");
  const builds = list.filter({ hasText: "Składanie komputera" });
  await expect(builds.first()).toBeVisible();
  await page.getByLabel("Agent").selectOption({ label: "Tłumaczenie i korekta" });
  await expect(list.first()).toContainText("Poprawiony tekst");
  await expect(builds).toHaveCount(0);
  await page.getByLabel("Agent").selectOption("");
  await expect(builds.first()).toBeVisible();
  await page.screenshot({ path: "test-results/artifacts.png" });
  await page.getByLabel("Szukaj po nazwie").fill("KOMPUTER: GRY");
  await expect(list.filter({ hasText: "Poprawiony" })).toHaveCount(0);
  await list.first().getByRole("link").click();

  const history = page.getByRole("region", { name: "Historia wersji" }).getByRole("listitem");
  await expect(history).toHaveCount(2);
  await expect(history.last()).toContainText("Komputer do gier w 1440p do 9000 zł");
  await page.getByRole("button", { name: "Pokaż v1" }).click();
  await expect(page.getByRole("region", { name: "Wersja 1" }).getByTestId("build")).toHaveCount(2);
  await page.screenshot({ path: "test-results/artifact.png" });
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await fits(page)).toBe(true);
  await page.screenshot({ path: "test-results/phone-artifact.png" });
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole("button", { name: "Kontynuuj od v1" }).click();
  await expect(page.getByText("Od tej wersji zaczynasz.")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(5);
  await page.screenshot({ path: "test-results/artifact-continued.png" });
  await say(page, "Zrób to jeszcze ciszej");
  await expect(page.getByRole("article")).toHaveCount(7);
  await expect(page.getByRole("article").last()).toContainText("Artefakt:");
  const { bodies } = await (await page.request.get(`${AGENTS}/stats`)).json();
  expect(bodies.at(-1).body).toMatchObject({ text: "Zrób to jeszcze ciszej", artifact: expect.any(String), last: { needs: { budget: 9000 } } });

  await page.getByRole("article").last().getByRole("link", { name: /^Komputer: / }).click();
  await page.getByRole("button", { name: "Zmień nazwę" }).click();
  await page.getByLabel("Nazwa").fill("Prezent");
  await page.getByRole("button", { name: "Zapisz" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Prezent");
  page.once("dialog", (dialog) => void dialog.dismiss());
  await page.getByRole("button", { name: "Usuń" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Prezent");
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Usuń" }).click();
  await expect(page).toHaveURL("/artifacts");
  await expect(list.filter({ hasText: "Prezent" })).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 800 });
  expect(await fits(page)).toBe(true);
  await page.screenshot({ path: "test-results/phone-artifacts.png" });
});
