import { expect } from "@playwright/test";
import { test } from "./test";

test("localhost leads to the same page at 127.0.0.1, with its path and query", async ({ page }) => {
  const asked = "a&b\"<c> ł;url=x,y";
  const moved = await page.goto(`http://localhost:3031/?q=${encodeURIComponent(asked)}&n=1`);
  expect(moved?.headers()["cache-control"]).toBe("no-store");
  await page.waitForURL((url) => url.hostname === "127.0.0.1");
  const { origin, pathname, searchParams } = new URL(page.url());
  expect([origin, pathname, [...searchParams]]).toEqual(["http://127.0.0.1:3031", "/", [["q", asked], ["n", "1"]]]);
  await expect(page.getByRole("heading").first()).toBeVisible();
});
