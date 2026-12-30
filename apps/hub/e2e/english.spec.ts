import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });
const POLISH = /[ąćęłńóśźż]/i;

test("the browser's language counts first, then the choice of the person, on every page and in new steps", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Hello! How can I help?" })).toBeVisible();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("I need 30 reams of A4 paper");
  await page.getByRole("textbox", { name: "Message", exact: true }).press("Enter");
  const answer = page.getByRole("article", { name: "Office supplies" });
  await expect(answer.getByRole("region", { name: "Availability" })).toContainText("Total net");
  await answer.getByRole("link", { name: "Run", exact: true }).click();
  await expect(page.getByText("The conversation goes to the agent")).toBeVisible();
  for (const path of ["/artifacts", "/runs", "/monitoring", "/agents", "/skills", "/skills/new", "/graphs", "/evals"]) {
    await page.goto(path);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(page.getByText(/…$/)).toHaveCount(0);
    expect((await page.locator("main").locator("h1, h2, h3, button, label:not(:has(select)), th, legend, .quiet, .hint").allInnerTexts()).filter((t) => POLISH.test(t.replace(/Szczecin|Jagiellońska/g, "")))).toEqual([]);
  }
  await page.getByRole("button", { name: "Polski" }).click();
  await expect(page.getByRole("navigation", { name: "Główna" })).toBeVisible();
  await page.goto("/runs");
  await expect(page.getByRole("heading", { name: "Przebiegi" })).toBeVisible();
});

test("the login speaks the same language, and a choice made there counts in the hub", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/");
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("E-mail").fill("nobody@example.com");
  await page.getByLabel("Password").fill("a wrong password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("The e-mail or the password is wrong.");
  await page.getByRole("button", { name: "Polski" }).click();
  await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("Rozmawiasz jako gość.")).toBeVisible();
});

test("an order is summed up with the English names of the products", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("I need 30 reams of A4 paper");
  await page.getByRole("textbox", { name: "Message", exact: true }).press("Enter");
  await expect(page.getByRole("region", { name: "Availability" })).toBeVisible();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("I order this paper");
  await page.getByRole("textbox", { name: "Message", exact: true }).press("Enter");
  const card = page.getByRole("article").filter({ has: page.getByRole("button", { name: "Confirm" }) });
  await expect(card).toContainText("Copy paper A4");
  await expect(card).not.toContainText("Papier ksero");
});
