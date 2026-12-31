import { expect, type Page } from "@playwright/test";
import { test } from "./test";

test.use({ locale: "en-GB" });

/** Results of the evaluation and names of parts are data and stay as they were written. */
const leftovers = (page: Page) => page.locator("body").evaluate((body) => {
  const copy = body.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("script, style, .chart .name, tbody td:first-child, [lang=pl]").forEach((e) => e.remove());
  const said = [copy.innerText, ...[...copy.querySelectorAll("[aria-label], [placeholder]")].flatMap((e) => [e.getAttribute("aria-label") ?? "", e.getAttribute("placeholder") ?? ""])];
  return said.flatMap((t) => t.split("\n")).filter((t) => /[ąćęłńóśźż]/i.test(t.replace(/zł(oty)?|Język \/ Language/g, "")));
});

test("every screen is in English, and a build is still there after a switch to Polish", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Build a computer" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  expect(await leftovers(page)).toEqual([]);
  await page.getByLabel(/Write in your own words/).fill("A quiet computer for games in 1440p, up to 20,000 zł, I already have a case");
  await page.getByRole("button", { name: "Read my needs" }).click();
  await expect(page.getByLabel("Budget (zł)")).toHaveValue("20000");
  await expect(page.getByTestId("owned")).toContainText("My case");
  await page.getByRole("button", { name: "Choose two builds" }).click();
  const builds = page.getByTestId("build");
  await expect(builds).toHaveCount(2);
  expect(await leftovers(page)).toEqual([]);
  await page.getByRole("button", { name: "Change parts: Most power for the budget" }).click();
  const editor = (name: string) => page.getByRole("article", { name });
  const slot = editor("Most power for the budget").getByTestId("slot-gpu");
  await slot.getByRole("button", { name: /Enter a price/ }).click();
  await slot.getByLabel("My price in złoty").fill("3,100.50");
  await slot.getByRole("button", { name: "Save" }).click();
  await expect(slot.locator(".price")).toHaveText("3,100.5 zł");
  await slot.getByRole("button", { name: "Change: Graphics card" }).click();
  await expect(slot.getByRole("list", { name: "Graphics card: options" })).toContainText("Breaks a rule: Picture on the monitor");
  expect(await leftovers(page)).toEqual([]);

  await page.getByRole("link", { name: "Architecture" }).click();
  await expect(page.locator("#run")).toContainText("Your last choice of parts");
  await page.locator("#run").selectOption({ index: 1 });
  await page.getByTestId("steps").getByRole("button", { name: /Code checks the build/ }).first().click();
  await expect(page.getByTestId("detail")).toContainText("Met:");
  expect(await leftovers(page)).toEqual([]);
  await page.getByRole("link", { name: "Quality" }).click();
  await expect(page.getByRole("img", { name: /Price of both builds/ })).toBeVisible();
  await page.getByText("All results in a table").click();
  expect(await leftovers(page)).toEqual([]);

  await page.getByRole("link", { name: "Builder" }).click();
  await page.getByText("Ola", { exact: true }).click();
  await page.getByRole("button", { name: "Polski" }).click();
  await expect(page.getByRole("heading", { name: "Złóż komputer" })).toBeVisible();
  await page.getByRole("button", { name: "Porównaj" }).click();
  await expect(builds.nth(1).getByRole("heading", { name: "Cichy i z zapasem" })).toBeVisible();
  await page.getByRole("button", { name: "Zmień części: Cichy i z zapasem" }).click();
  const second = editor("Cichy i z zapasem");
  await second.getByLabel("Co zmienić").fill("Ciszej");
  await second.getByRole("button", { name: "Zmień zestaw" }).click();
  await expect(second).toContainText("Odpowiedź testowa");
  await page.getByRole("group", { name: "Zestaw", exact: true }).getByRole("button", { name: "Najwięcej mocy w budżecie" }).click();
  await expect(editor("Najwięcej mocy w budżecie")).toContainText("A test answer");
});
