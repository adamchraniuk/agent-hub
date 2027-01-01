import { expect, type Page, test } from "@playwright/test";
import { PASSWORD, USER } from "./login";

const say = async (page: Page, text: string) => {
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).fill(text);
  await page.getByRole("textbox", { name: "Wiadomość", exact: true }).press("Enter");
};
const account = (page: Page) => page.getByText("Konto", { exact: true }).click();
const signIn = async (page: Page) => {
  await account(page);
  await page.getByRole("link", { name: "Zaloguj" }).click();
  await page.getByLabel("E-mail").fill(USER);
  await page.getByLabel("Hasło").fill(PASSWORD);
  await page.getByRole("button", { name: "Zaloguj" }).click();
};
const pages = (page: Page) => page.getByRole("navigation", { name: "Główna" }).getByRole("link");

test.use({ storageState: { cookies: [], origins: [] } });

test("a guest has the chat and artifacts only, and their conversation and artifacts go with them to the account", async ({ page, browser }) => {
  await page.goto("/");
  await account(page);
  await expect(page.getByText("Rozmawiasz jako gość.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(pages(page)).toHaveText(["Biurko", "Artefakty", "Rozmowy"]);
  await say(page, "Potrzebuję 30 ryz papieru A4");
  await expect(page.getByRole("region", { name: "Dostępność" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Przebieg", exact: true })).toHaveCount(0);

  const stranger = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await stranger.goto(page.url());
  await expect(stranger.getByRole("article")).toHaveCount(0);
  await stranger.getByRole("link", { name: "Rozmowy", exact: true }).click();
  await expect(stranger.getByText("Nie masz jeszcze rozmów.")).toBeVisible();

  await say(page, "Popraw błędy: Wczoraj poszłem do sklepu");
  await page.getByRole("article").getByRole("link", { name: /^Poprawiony tekst: / }).click();
  await expect(page.getByRole("button", { name: "Kontynuuj od v1" })).toBeVisible();

  await signIn(page);
  await account(page);
  await expect(page.getByText("Ola", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Artefakty", exact: true }).click();
  await page.getByRole("list", { name: "Lista artefaktów" }).getByRole("link", { name: /^Poprawiony tekst: / }).first().click();
  await page.getByRole("button", { name: "Kontynuuj od v1" }).click();
  await expect(page.getByRole("article")).toHaveCount(4);
  await expect(pages(page)).toHaveText(["Biurko", "Artefakty", "Rozmowy"]);
  await account(page);
  await expect(page.getByRole("navigation", { name: "Pozostałe strony" }).getByRole("link")).toHaveText(["Skille"]);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Rozmowy", exact: true }).click();
  await page.getByRole("list", { name: "Lista rozmów" }).getByRole("link", { name: /^Potrzebuję 30 ryz/ }).click();
  await expect(page.getByRole("article")).toHaveCount(4);

  await account(page);
  await page.getByRole("link", { name: "Konto i wylogowanie" }).click();
  await page.getByRole("button", { name: "Wyloguj" }).click();
  await account(page);
  await expect(page.getByText("Rozmawiasz jako gość.")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Rozmowy", exact: true }).click();
  await expect(page.getByText("Nie masz jeszcze rozmów.")).toBeVisible();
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
