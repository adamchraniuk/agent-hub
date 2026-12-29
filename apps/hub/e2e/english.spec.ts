import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });
const POLISH = /[ąćęłńóśźż]/i;

test("the browser's language counts first, then the choice of the person, on every page and in new steps", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Hello! How can I help?" })).toBeVisible();
  await page.getByLabel("Message").fill("I need 30 reams of A4 paper");
  await page.getByLabel("Message").press("Enter");
  const answer = page.getByRole("article", { name: "Office supplies" });
  await expect(answer.getByRole("region", { name: "Availability" })).toContainText("Total net");
  await answer.getByRole("link", { name: "Run", exact: true }).click();
  await expect(page.getByText("The conversation goes to the agent")).toBeVisible();
  for (const path of ["/runs", "/agents", "/skills", "/skills/new", "/graphs", "/evals"]) {
    await page.goto(path);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(page.getByText(/…$/)).toHaveCount(0);
    expect((await page.locator("main").locator("h1, h2, h3, button, label:not(:has(select)), th, legend, .quiet, .hint").allInnerTexts()).filter((t) => POLISH.test(t.replace(/Białystok|Słonimska/g, "")))).toEqual([]);
  }
  await page.getByRole("button", { name: "Polski" }).click();
  await expect(page.getByRole("navigation", { name: "Główna" })).toBeVisible();
  await page.goto("/runs");
  await expect(page.getByRole("heading", { name: "Przebiegi" })).toBeVisible();
});
