import { expect, test } from "bun:test";
import { toEdge, widened } from "./sheetView";

const view = { minX: 0, minY: 0, maxX: 100, maxY: 60 };
const at = (x: number, y: number) => ({ minX: x - 1, minY: y - 1, maxX: x + 1, maxY: y + 1 });

test("the view grows for what is near, and not for what would make the plot tiny", () => {
  expect(widened(view, [at(120, 30)], 4)).toEqual({ ...view, maxX: 125 });
  expect(widened(view, [at(400, 30)], 4)).toEqual(view);
  expect(widened(view, [at(400, 30), at(50, -10)], 4)).toEqual({ ...view, minY: -15 });
  expect(widened(view, [at(50, 30)], 4)).toEqual(view);
});

test("something outside the view is pointed at from its edge, in its direction", () => {
  expect(toEdge(view, at(50, 30), 5)).toBeNull();
  expect(toEdge(view, at(100, 30), 5)).toBeNull();
  expect(toEdge(view, at(400, 30), 5)).toEqual({ x: 95, y: 30, angle: 0 });
  expect(toEdge(view, at(50, 900), 5)).toEqual({ x: 50, y: 55, angle: 90 });
  const corner = toEdge(view, at(-400, -420), 5)!;
  expect(corner.y).toBeCloseTo(5);
  expect(corner.angle).toBeCloseTo(-135);
});
