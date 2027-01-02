import { expect, test } from "@playwright/test";
import { companyOf, host, invoices, listen, rows, watch } from "./screen.ts";
import { framing, GUEST } from "./setup.ts";

test.use({ storageState: GUEST });

test("as an app of the hub the screen has no views of its own, says each place and leaves the history to the hub", async ({ page, baseURL }) => {
  const errors = watch(page);
  await page.goto(framing(`${baseURL}/?embed=app&tab=queue`));
  const screen = page.frameLocator("iframe");
  const matter = screen.getByRole("region", { name: "Po kolei", exact: true });
  await expect(matter).toBeVisible();
  await expect(screen.getByRole("navigation", { name: "Widok" })).toHaveCount(0);
  const said = await listen(page);
  const entries = await page.evaluate(() => history.length);

  await host(page, { version: "1", showing: { key: "a", view: { tab: "list" } } });
  await expect(rows(screen).first()).toBeVisible();
  await expect.poll(() => said("place")).toEqual([{ type: "place", how: "replaceState", tab: "list" }]);
  await companyOf(screen).selectOption({ label: "Kwarcowa Piekarnia" });
  await invoices(screen).first().getByRole("button").click();
  await expect.poll(() => said("place")).toEqual([
    { type: "place", how: "replaceState", tab: "list" },
    { type: "place", how: "replaceState", tab: "list", company: expect.any(String) },
    { type: "place", how: "pushState", tab: "list", company: expect.any(String), invoice: expect.any(String) },
  ]);
  expect(await page.evaluate(() => history.length)).toBe(entries);

  await host(page, { version: "1", showing: { key: "b", view: { tab: "report" } } });
  await expect(screen.getByRole("region", { name: "Raport miesiąca" })).toBeVisible();
  await host(page, { version: "1", showing: { key: "c", view: { tab: "messages" } } });
  await expect(screen.getByRole("heading", { name: "Wiadomości do firm" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a guest has the app only in the frame of the hub", async ({ request }) => {
  expect((await request.get("/?embed=app", { maxRedirects: 0, headers: { "sec-fetch-dest": "document" } })).status()).toBe(307);
  expect((await request.get("/?embed=other", { maxRedirects: 0, headers: { "sec-fetch-dest": "iframe" } })).status()).toBe(307);
  expect((await request.get("/?embed=app", { maxRedirects: 0, headers: { "sec-fetch-dest": "iframe" } })).status()).toBe(200);
});
