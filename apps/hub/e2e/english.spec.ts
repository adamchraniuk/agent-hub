import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });
const POLISH = /[ąćęłńóśźż]/i;

test("the browser's language counts first, then the choice of the person, on every page and in new steps", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^(Where do we start|Nothing waits for you|One thing|\d+ things|Waiting for you|Desk)/ })).toBeVisible();
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("I need 30 reams of A4 paper");
  await page.getByRole("textbox", { name: "Message", exact: true }).press("Enter");
  const answer = page.getByRole("article", { name: "Office supplies" });
  await expect(answer.getByRole("region", { name: "Availability" })).toContainText("Total net");
  await answer.getByRole("link", { name: "Run", exact: true }).click();
  await expect(page.getByText("The conversation goes to the agent", { exact: true })).toBeVisible();
  for (const path of ["/conversations", "/artifacts", "/runs", "/monitoring", "/log", "/agents", "/skills", "/skills/new", "/graphs", "/evals"]) {
    await page.goto(path);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(page.getByText(/…$/)).toHaveCount(0);
    expect((await page.locator("main").locator("h1, h2, h3, button, label:not(:has(select)), th, legend, .quiet, .hint").allInnerTexts()).filter((t) => POLISH.test(t.replace(/Szczecin|Jagiellońska/g, "")))).toEqual([]);
  }
  await page.getByText("Account", { exact: true }).click();
  await page.getByRole("button", { name: "Polski" }).click();
  await expect(page.getByRole("navigation", { name: "Główna" })).toBeVisible();
  await page.goto("/runs");
  await expect(page.getByRole("heading", { name: "Przebiegi" })).toBeVisible();
});

test("the three places, the open things and the account fit on a phone also in English", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("I need 30 reams of A4 paper");
  await page.getByRole("textbox", { name: "Message", exact: true }).press("Enter");
  const open = page.getByRole("navigation", { name: "Open" });
  await expect(open.getByRole("link", { name: "I need 30 reams of A4 paper" })).toBeInViewport({ ratio: 1 });
  expect(await open.evaluate((nav) => nav.scrollWidth - nav.clientWidth)).toBe(0);
  await page.getByRole("button", { name: "Menu and conversations" }).click();
  const places = page.getByRole("navigation", { name: "Main" });
  expect(await places.evaluate((nav) => nav.scrollWidth - nav.clientWidth)).toBe(0);
  const account = (await page.locator(".side .account > summary").boundingBox())!;
  expect(account.x + account.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("the limits of files and the reason of a refusal are in English", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/Files: PDF, JPG, JPEG, PNG, WEBP up to 8 MB, XML up to 1 MB/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Add files" })).toBeVisible();
  await page.getByTestId("files").setInputFiles([{ name: "invoice.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") }, { name: "contract.docx", mimeType: "application/octet-stream", buffer: Buffer.from("x") }]);
  const picked = page.getByRole("list", { name: "Files to send" }).getByRole("listitem");
  await expect(picked.filter({ hasText: "contract.docx" }).locator("small")).toHaveText(/up to 8 MB/);
  await expect(picked.locator("small")).toHaveCount(1);
  await page.screenshot({ path: "test-results/files-english.png" });
});

test("the login speaks the same language, and a choice made there counts in the hub", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/");
  await page.getByText("Account", { exact: true }).click();
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("E-mail").fill("nobody@example.com");
  await page.getByLabel("Password").fill("a wrong password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("The e-mail or the password is wrong.");
  await page.getByRole("button", { name: "Polski" }).click();
  await expect(page.getByRole("heading", { name: "Zaloguj się" })).toBeVisible();
  await page.goto("/");
  await page.getByText("Konto", { exact: true }).click();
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
  await card.getByRole("button", { name: "Open in the window" }).click();
  const shown = page.getByRole("dialog", { name: "Order window" });
  await expect(shown.getByRole("region", { name: "Send this order?" })).toContainText("To pay");
  await expect(shown.getByRole("region", { name: "Send this order?" })).toContainText("Waits for your decision");
  await expect(shown.locator(".form-lines input")).toHaveCount(0);
});
