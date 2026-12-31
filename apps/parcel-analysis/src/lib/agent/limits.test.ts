import { expect, test } from "bun:test";
import type { ZoneArea } from "../zoneAreas";
import type { Zoning } from "../types";
import { movedLimits, zoningFromGeneralPlan } from "./zoning";

const zone = (id: string, ...plots: string[]): ZoneArea => ({ id, plan: "1", zone: id, general: null, documentUrl: null, plots, polygons: [] });
const limits = (maxCoverage: number): Zoning => ({ ...zoningFromGeneralPlan(null), values: { ...zoningFromGeneralPlan(null).values, maxCoverage }, confirmed: true, acceptedBy: "agent" });
const [house, service] = [zone("1MN", "a"), zone("2U", "b")];

test("limits stay with their zone when a larger one becomes the main one, and come back with it", () => {
  const joined = movedLimits(limits(20), [house], [service, house]);
  expect(joined).toMatchObject({ toRead: true, confirmed: false, values: { maxCoverage: null }, others: [{ area: "1MN", zoning: { values: { maxCoverage: 20 } } }] });
  const apart = movedLimits(joined, [service, house], [house]);
  expect(apart).toMatchObject({ confirmed: false, values: { maxCoverage: 20 } });
  expect(apart.toRead).toBeUndefined();
  expect(apart.others).toBeUndefined();
});

test("two zones that change places take their limits with them", () => {
  const both = { ...limits(20), others: [{ area: "2U", zoning: limits(50) }] };
  expect(movedLimits(both, [house, service], [service, house])).toMatchObject({ values: { maxCoverage: 50 }, others: [{ area: "1MN", zoning: { values: { maxCoverage: 20 } } }] });
});

test("a corrected symbol keeps the limits, and they are confirmed again", () => {
  const corrected = movedLimits(limits(20), [house, service], [zone("3MN", "a"), service]);
  expect(corrected).toMatchObject({ confirmed: false, values: { maxCoverage: 20 } });
  expect(corrected.acceptedBy).toBeUndefined();
});
