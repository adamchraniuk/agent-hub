import { describe, expect, test } from "bun:test";
import { interiorAngles, largestRectangle, measure, narrowestWidth } from "./measure";
import { area, areaOf, capsule, intersect, type Point, type Polygon, polygonDistance, rectangle, subtract, union } from "./polygon";
import { project, projectPolygon } from "./projection";

const square: Polygon = [[[0, 0], [10, 0], [10, 10], [0, 10]]];
const lShape: Polygon = [[[0, 0], [20, 0], [20, 10], [10, 10], [10, 30], [0, 30]]];

describe("shapes with known results", () => {
  test("rectangle 30 x 20", () => {
    const m = measure([[[0, 0], [30, 0], [30, 20], [0, 20]]]);
    expect(m.area).toBe(600);
    expect(m.perimeter).toBe(100);
    expect(m.sides.map((s) => s.length)).toEqual([30, 20, 30, 20]);
    expect(m.angles).toEqual([90, 90, 90, 90]);
    expect(m.narrowestWidth).toBe(20);
    expect(m.largestRectangle.width * m.largestRectangle.depth).toBeGreaterThan(594);
  });

  test("L shape: area, reflex angle and the largest rectangle", () => {
    expect(area(lShape)).toBe(400);
    expect(interiorAngles(lShape[0]!)).toEqual([90, 90, 90, 270, 90, 90]);
    const r = largestRectangle(lShape);
    expect(r.width * r.depth).toBeGreaterThan(294);
    expect(r.width * r.depth).toBeLessThanOrEqual(300.01);
  });

  test("a long narrow plot at an angle keeps nearly all of its width", () => {
    for (const [length, width, turn] of [[200, 6, 30], [150, 4, 47], [300, 12, 12], [90, 5, 80]] as const) {
      const r = largestRectangle([rectangle(0, 0, length, width, turn)]);
      expect(r.width * r.depth).toBeGreaterThan(length * width * 0.9);
      expect(r.width * r.depth).toBeLessThanOrEqual(length * width * 1.001);
    }
  });

  test("angles do not depend on the direction of the ring", () => {
    expect(interiorAngles([...lShape[0]!].reverse()).toSorted((a, b) => a - b)).toEqual([90, 90, 90, 90, 90, 270]);
  });

  test("right triangle 3-4-5: narrowest width is the height on the longest side", () => {
    expect(narrowestWidth([[0, 0], [4, 0], [0, 3]])).toBeCloseTo(2.4, 9);
  });

  test("a rotated rectangle keeps its size and gives its own largest rectangle", () => {
    const ring = rectangle(50, 50, 40, 12, 27);
    const m = measure([ring]);
    expect(m.area).toBeCloseTo(480, 6);
    expect(m.largestRectangle.width * m.largestRectangle.depth).toBeGreaterThan(475);
  });

  test("a hole reduces the area", () => {
    expect(area([...square, [[2, 2], [4, 2], [4, 4], [2, 4]]])).toBe(96);
  });
});

describe("operations", () => {
  const shifted: Polygon = [[[5, 5], [15, 5], [15, 15], [5, 15]]];
  test("intersection, difference and union", () => {
    expect(areaOf(intersect([square], [shifted]))).toBe(25);
    expect(areaOf(subtract([square], [shifted]))).toBe(75);
    expect(areaOf(union([square, shifted]))).toBe(175);
  });
  test("distance between polygons, zero when one contains the other", () => {
    expect(polygonDistance(square, [[[13, 0], [15, 0], [15, 10], [13, 10]]])).toBe(3);
    expect(polygonDistance(square, [[[4, 4], [5, 4], [5, 5]]])).toBe(0);
  });
  test("a capsule covers the whole circle around both ends", () => {
    const shape = capsule([[0, 0], [10, 0]], 4);
    const exact = 80 + Math.PI * 16;
    expect(area(shape)).toBeGreaterThan(exact);
    expect(area(shape)).toBeLessThan(exact * 1.02);
  });
});

describe("projection", () => {
  test("round trip stays within a tenth of a millimetre", () => {
    const p: Point = [204509.2970, 627553.3126];
    const back = project(project(p, "EPSG:2180", "EPSG:2176"), "EPSG:2176", "EPSG:2180");
    expect(Math.hypot(back[0] - p[0], back[1] - p[1])).toBeLessThan(1e-4);
  });
  test("EPSG:2180 overstates areas in Szczecin by about 0.09%", () => {
    const national: Polygon = [rectangle(204509, 627553, 100, 100, 0)];
    const ratio = area(national) / area(projectPolygon(national, "EPSG:2180", "EPSG:2176"));
    expect(ratio).toBeGreaterThan(1.0007);
    expect(ratio).toBeLessThan(1.0011);
  });
});

test("rotated rectangles that share an edge can always be joined", () => {
  for (let step = 0; step < 720; step++) {
    const rotation = step / 4;
    const t = (rotation * Math.PI) / 180;
    const [x, y] = [10 + (step % 37) / 10, 12 + (step % 53) / 10];
    const joined = union([[rectangle(x, y, 4, 12, rotation)], [rectangle(x - 8.5 * Math.sin(t), y + 8.5 * Math.cos(t), 5, 5, rotation)]]);
    expect(areaOf(joined)).toBeCloseTo(4 * 12 + 5 * 5, 1);
  }
});

test("a boundary with many corners is measured at once", () => {
  const wavy = (corners: number, r: number): Polygon => [Array.from({ length: corners }, (_, i): Point => {
    const t = (i / corners) * 2 * Math.PI;
    const k = r * (1 + 0.15 * Math.sin(7 * t));
    return [300 + k * Math.cos(t), 300 + k * Math.sin(t)];
  })];
  for (const [corners, r] of [[150, 100], [300, 200]] as const) {
    const plot = wavy(corners, r);
    const started = process.cpuUsage();
    const { width, depth, x, y, rotation } = measure(plot).largestRectangle;
    expect(process.cpuUsage(started).user / 1000).toBeLessThan(1_000);
    expect(width * depth).toBeGreaterThan(area(plot) * 0.6);
    expect(areaOf(subtract([[rectangle(x, y, width, depth, rotation)]], [plot]))).toBeLessThan(0.01);
  }
});
