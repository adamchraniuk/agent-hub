import { expect, test } from "@playwright/test";

test("localhost leads to the same page at 127.0.0.1, with its path and query", async ({ page }) => {
  const asked = "a&b\"<c> ł;url=x,y";
  const moved = await page.goto(`http://localhost:3041/skills?q=${encodeURIComponent(asked)}&n=1`);
  expect(moved?.headers()["cache-control"]).toBe("no-store");
  await page.waitForURL((url) => url.hostname === "127.0.0.1");
  const { origin, pathname, searchParams } = new URL(page.url());
  expect([origin, pathname, [...searchParams]]).toEqual(["http://127.0.0.1:3041", "/skills", [["q", asked], ["n", "1"]]]);
  await expect(page.getByRole("heading").first()).toBeVisible();
});
