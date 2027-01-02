import { describe, expect, test } from "bun:test";
import { type Point, pointInPolygon, rectangle } from "../geo/polygon";
import { covers, placeDistance, textSpots } from "./distanceLabel";

const line: [Point, Point] = [[0, 0], [0, 1]];
const view = { minX: -20, minY: -20, maxX: 20, maxY: 20 };

describe("the written distance", () => {
  test("never lies under a sign, whichever side the sign is on", () => {
    for (let i = 0; i < 12; i++) {
      const signs = [{ at: [Math.cos(i / 2) * 1.5, 0.5 + Math.sin(i / 2) * 1.5] as Point, radius: 1 }];
      const at = placeDistance("1,06 m", line, 1, { signs, texts: [], view });
      expect(covers(textSpots("1,06 m", at, 1), signs)).toBe(false);
    }
  });
  test("stays inside the seen part, also in a corner of it", () => {
    for (const corner of [{ ...view, maxX: 0.5, maxY: 1.5 }, { ...view, minX: -0.5, maxY: 1.5 }, { ...view, maxX: 0.5, minY: -0.5 }, { ...view, minX: -0.5, minY: -0.5 }]) {
      const signs = [{ at: [0, 1] as Point, radius: 1 }];
      const at = placeDistance("1,06 m", line, 1, { signs, texts: [], view: corner });
      expect(at[0]).toBeGreaterThanOrEqual(corner.minX + 1.74);
      expect(at[0]).toBeLessThanOrEqual(corner.maxX - 1.74);
      expect(covers(textSpots("1,06 m", at, 1), signs)).toBe(false);
    }
  });
  test("leaves the measured element free, also when a sign stands over it", () => {
    const shape = rectangle(0, -1, 2, 2, 0);
    for (const signs of [[], [{ at: [0, 1] as Point, radius: 1 }]])
      expect(textSpots("1,06 m", placeDistance("1,06 m", line, 1, { signs, texts: [], shape, view }), 1).some((s) => pointInPolygon(s.at, [shape]))).toBe(false);
  });
  test("goes round another text when there is room close by", () => {
    const texts = textSpots("11,08 m", [3, 0.5], 1, 60);
    expect(covers(textSpots("1,06 m", placeDistance("1,06 m", line, 1, { signs: [], texts, view }), 1), texts)).toBe(false);
  });
});
