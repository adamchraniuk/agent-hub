import { expect, test } from "bun:test";
import { createDeps } from "../agent/fixtures.ts";
import { systemPrompt } from "../agent/prompt.ts";
import { createTools } from "../agent/tools.ts";
import { isoDay } from "../backoffice/availability.ts";
import { createMemoryInventory } from "../backoffice/memory.ts";
import { PRODUCTS, STOCK } from "../agent/fixtures.ts";
import { datePl, day, minute } from "../../../web/src/format.ts";

// Half past midnight in Warsaw, on Friday and on Thursday, while UTC still has the day before.
const WINTER = new Date("2026-01-15T23:30:00Z");
const SUMMER = new Date("2026-07-15T22:30:00Z");

test.each([[WINTER, "2026-01-16", "2026-01-19"], [SUMMER, "2026-07-16", "2026-07-17"]] as const)("at %p it is already %s in Poland", async (now, today, delivery) => {
  expect(isoDay(now)).toBe(today);
  expect(systemPrompt(now)).toContain(`Today is ${today}.`);

  const execute = createTools(createDeps(), undefined, now).checkAvailability.execute as unknown as (input: unknown, options: object) => Promise<unknown>;
  expect(await execute({ product: "PAP-A3-080", quantity: 1 }, { toolCallId: "c", messages: [], context: {} })).toMatchObject({ shipDate: today, deliveryDate: delivery });

  const seed = STOCK.map((record) => ({ ...record, lastCountedAt: "2025-12-01" }));
  const inventory = createMemoryInventory(PRODUCTS, seed, () => now);
  inventory.resolveRequest(inventory.requestUpdate("PAP-A3-080", "?").id, 7);
  expect(inventory.get("PAP-A3-080")?.lastCountedAt).toBe(today);
  expect(createMemoryInventory(PRODUCTS, seed, () => now, inventory.listRequests()).get("PAP-A3-080")?.lastCountedAt).toBe(today);

  const saved = now.toISOString();
  expect([day(saved), minute(saved), datePl(saved)]).toEqual([today, `${today} 00:30`, today.split("-").reverse().join(".")]);
  expect(day(today)).toBe(today);
});
