import { expect, type Page, test } from "@playwright/test";
import { PASSWORD, USER } from "./login";

const say = async (page: Page, text: string) => {
  await page.getByLabel("Wiadomość").fill(text);
  await page.getByLabel("Wiadomość").press("Enter");
};
const signIn = async (page: Page) => {
  await page.getByRole("link", { name: "Zaloguj" }).click();
  await page.getByLabel("E-mail").fill(USER);
  await page.getByLabel("Hasło").fill(PASSWORD);
  await page.getByRole("button", { name: "Zaloguj" }).click();
};
const pages = (page: Page) => page.getByRole("navigation", { name: "Główna" }).getByRole("link");

test.use({ storageState: { cookies: [], origins: [] } });

test("a guest has the chat only, and their conversation goes with them to the account", async ({ page, browser }) => {
  await page.goto("/");
  await expect(page.getByText("Rozmawiasz jako gość.")).toBeVisible();
  await expect(pages(page)).toHaveText(["Czat"]);
  await say(page, "Potrzebuję 30 ryz papieru A4");
  await expect(page.getByRole("region", { name: "Dostępność" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Przebieg", exact: true })).toHaveCount(0);

  const stranger = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await stranger.goto(page.url());
  await expect(stranger.getByRole("complementary", { name: "Rozmowy" }).getByRole("listitem")).toHaveCount(0);
  await expect(stranger.getByRole("article")).toHaveCount(0);

  await signIn(page);
  await expect(page.getByText("Ola", { exact: true })).toBeVisible();
  await expect(pages(page)).toHaveText(["Czat", "Skille"]);
  await page.getByRole("complementary", { name: "Rozmowy" }).getByRole("button", { name: /^Potrzebuję 30 ryz/ }).click();
  await expect(page.getByRole("article")).toHaveCount(2);

  await page.getByRole("link", { name: "Konto i wylogowanie" }).click();
  await page.getByRole("button", { name: "Wyloguj" }).click();
  await expect(page.getByText("Rozmawiasz jako gość.")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Rozmowy" }).getByRole("listitem")).toHaveCount(0);
});

test("a person writes a skill for themselves and cannot open an admin's page", async ({ page }) => {
  await page.goto("/skills");
  await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
  await page.getByLabel("E-mail").fill(USER);
  await page.getByLabel("Hasło").fill("zle haslo, zle");
  await page.getByRole("button", { name: "Zaloguj" }).click();
  await expect(page.getByRole("alert")).toHaveText("E-mail albo hasło się nie zgadza.");
  await page.getByLabel("Hasło").fill(PASSWORD);
  await page.getByRole("button", { name: "Zaloguj" }).click();
  await page.getByRole("link", { name: "Nowy skill" }).click();
  await expect(page.getByText("Dla wszystkich", { exact: true })).toHaveCount(0);
  await page.getByLabel("Nazwa").fill("Po imieniu");
  await page.getByLabel("Kiedy używać").fill("zawsze");
  await page.getByLabel("Treść").fill("Mów do mnie Olu.");
  await page.getByRole("button", { name: "Zapisz skill" }).click();
  await expect(page.getByRole("heading", { name: /^Po imieniu/ })).toBeVisible();
  await page.goto("/skills");
  await expect(page.getByRole("row", { name: /Po imieniu/ })).toContainText("Twoje");
  for (const path of ["/runs", "/monitoring"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/");
  }
});
