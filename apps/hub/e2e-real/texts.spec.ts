import { spawnSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { AUTH, AUTH_ENV } from "../e2e/login";

test("the real writing agent saves a choice of fixes without a model, from the page of the artifact and from the window", async ({ page }) => {
  const { user } = await (await page.request.get(`${AUTH}/api/auth/get-session`)).json() as { user: { id: string } };
  const made = spawnSync("bun", ["--no-env-file", "e2e-real/correctedText.ts", user.id], { env: { ...process.env, ...AUTH_ENV }, encoding: "utf8" });
  expect(made.status, made.stderr).toBe(0);
  await page.goto(`/artifacts/${made.stdout.trim()}`);
  const first = page.getByRole("region", { name: "Wersja 1" });
  await expect(first).toContainText("Przyjęte poprawki: 3 z 3");
  await first.getByRole("button", { name: /^Poprawka 3:/ }).click();
  await first.getByRole("button", { name: "Zapisz tę wersję" }).click();

  const cards = page.getByRole("region", { name: "Poprawiony tekst" });
  await expect(cards.last()).toContainText("Spotkanie odbędzie się w piątek o 10:00, a ilość miejsc jest ograniczona.");
  await expect(cards.last()).toContainText("Poprawki: 2, Twoje: 1");
  await expect(page.getByText("Zapisane. Przyjęte poprawki: 2, zostaje Twoje: 1.")).toBeVisible();
  await expect(page.getByText(/^Artefakt: .* v2$/)).toBeVisible();

  await cards.last().getByRole("button", { name: "Przejrzyj poprawki" }).click();
  const shown = page.getByRole("dialog", { name: "Okno tekstu" });
  await shown.getByRole("button", { name: /^Poprawka 3:/ }).click();
  await shown.getByRole("button", { name: /^Poprawka 2:/ }).click();
  await shown.getByRole("button", { name: "Zapisz tę wersję" }).click();
  await expect(shown.getByRole("region", { name: "Wersje" }).getByRole("listitem")).toHaveCount(3);
  await expect(cards.last()).toContainText("Spotkanie odbędzie się w piątek o 10:00 a liczba miejsc jest ograniczona.");
  await page.screenshot({ path: "test-results/real-text.png" });
});
