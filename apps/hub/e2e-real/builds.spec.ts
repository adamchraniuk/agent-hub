import { expect, test } from "@playwright/test";

test("the real PC builder counts the budgets, and the build that is taken is the one from the drawing, part by part", async ({ page }) => {
  await page.goto("/");
  const message = page.getByRole("textbox", { name: "Wiadomość", exact: true });
  await message.fill("Komputer do gier w 1440p do 12000 zł");
  await message.press("Enter");
  await page.getByRole("button", { name: "Zobacz zestawy" }).click();
  const at = page.getByRole("dialog", { name: "Okno zestawów" });
  const slider = at.getByRole("slider", { name: "A gdyby budżet był" });
  await expect(slider).toHaveAttribute("aria-valuetext", /^12 000 zł/);
  const note = at.getByRole("region", { name: "Co się zmienia" });
  const take = note.getByRole("button", { name: /^Weź budżet/ });
  while (!(await take.count())) await slider.press("ArrowRight");
  const parts = () => at.getByRole("list", { name: "Lista części" }).locator("li").filter({ has: page.locator("strong") }).locator("strong, .money").evaluateAll((all) => all.map((one) => one.firstChild!.textContent));
  const shown = await parts();
  const amount = (await at.locator("output").innerText()).trim();
  await take.click();
  await expect(slider).toHaveAttribute("aria-valuetext", new RegExp(`^${amount}\\. To zestaw`));
  const taken = await parts();
  expect(taken).toEqual(shown.filter((text) => text !== "Z zestawu procesora"));
  await page.keyboard.press("Escape");
  await expect(page.getByText("· v2")).toBeVisible();
});
