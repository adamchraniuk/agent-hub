import { expect, test } from "bun:test";
import type { ZoneArea } from "../zoneAreas";
import type { ParcelCard, Zoning } from "../types";
import { brief, goodElements, layoutOf, squareCard, zoning } from "@/testing/cards";
import { withUser } from "../card";
import { checkLayout } from "../rules/check";
import { loadSkills } from "../skills";
import { limitsNow, mainArea, movedLimits, zoningFromGeneralPlan } from "./zoning";

const HOUSE = (await loadSkills()).find((s) => s.id === "detached-house")!.rules;
const zone = (id: string, ...plots: string[]): ZoneArea => ({ id, plan: "1", zone: id, general: null, documentUrl: null, plots, polygons: [] });
const limits = (maxCoverage: number): Zoning => ({ ...zoningFromGeneralPlan(null), values: { ...zoningFromGeneralPlan(null).values, maxCoverage }, confirmed: true, acceptedBy: "agent" });
const [house, service] = [zone("1MN", "a"), zone("2U", "b")] as const;

test("limits stay with their zone when a larger one becomes the main one, and come back with it", () => {
  const joined = movedLimits(limits(20), house.id, [service, house]);
  expect(joined).toMatchObject({ toRead: true, confirmed: false, values: { maxCoverage: null }, others: [{ area: "1MN", zoning: { values: { maxCoverage: 20 } } }] });
  const apart = movedLimits(joined, service.id, [house]);
  expect(apart).toMatchObject({ confirmed: false, values: { maxCoverage: 20 } });
  expect(apart.toRead).toBeUndefined();
  expect(apart.others).toBeUndefined();
});

test("two zones that change places take their limits with them", () => {
  const both = { ...limits(20), others: [{ area: "2U", zoning: limits(50) }] };
  expect(movedLimits(both, house.id, [service, house])).toMatchObject({ values: { maxCoverage: 50 }, others: [{ area: "1MN", zoning: { values: { maxCoverage: 20 } } }] });
});

test("a corrected symbol keeps typed limits on the screen, but they have to be read or confirmed for the new zone", () => {
  const corrected = movedLimits(limits(20), house.id, [zone("3MN", "a"), service]);
  expect(corrected).toMatchObject({ toRead: true, confirmed: false, values: { maxCoverage: 20 } });
  expect(corrected.acceptedBy).toBeUndefined();
});

test("limits typed before the symbol was known stay with the plot", () => {
  const unknown = { ...zone("a|1|", "a"), zone: "" };
  const named = movedLimits(limits(20), unknown.id, [zone("a|1|3MN", "a")]);
  expect(named).toMatchObject({ area: "a|1|3MN", confirmed: false, values: { maxCoverage: 20 } });
  expect(named.toRead).toBeUndefined();
});

test("limits read from the plan do not pass to another zone of the same plot", () => {
  const moved = movedLimits({ ...limits(20), origin: "local-plan" }, house.id, [zone("3MN", "a")]);
  expect(moved).toMatchObject({ toRead: true, confirmed: false, values: { maxCoverage: null }, others: [{ area: "1MN" }] });
});

test("saved limits count only for the plan and the zone that they are of", () => {
  const card = (plan: string, symbol: string, failed: ParcelCard["failed"] = []) => {
    const made = squareCard({ zones: [], localPlans: [{ id: plan, title: "", inForce: true, status: "", share: 1, documentUrl: null }] });
    return withUser({ ...made, failed }, { zoneSymbol: symbol, assumptions: { access: null } });
  };
  const now = card("7", "3MN");
  const saved: Zoning = { ...zoning({ maxCoverage: 30 }), area: mainArea(now) };
  expect(limitsNow(saved, now)).toBe(saved);
  for (const other of [card("7", "5MN"), card("9", "3MN")]) {
    expect(limitsNow(saved, other)).toMatchObject({ toRead: true, confirmed: false, values: { maxCoverage: null } });
    const { results } = checkLayout(other, saved, HOUSE, { access: null }, layoutOf(goodElements()), brief);
    expect(results.find((r) => r.id === "plan-coverage")?.status).toBe("verify");
    expect(results.find((r) => r.id === "plan-unread")?.status).toBe("verify");
  }
  expect(limitsNow(saved, card("7", "", ["zones"]))).toBe(saved);
  const { area: _, ...old } = saved;
  expect(limitsNow(old, card("9", "3MN"))).toBe(old);
});
