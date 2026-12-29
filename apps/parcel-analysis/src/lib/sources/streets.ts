import { area, dist, type Point, type Polygon, pointInPolygon } from "../geo/polygon";
import { fetchText, withQuery } from "./http";

const UUG = "https://services.gugik.gov.pl/uug/";
const LEAST = 5;
const PART = 0.3;

interface Row { city?: string; street?: string | null; geometry_wkt?: string }
const ask = async (query: Record<string, string | number>): Promise<Row[]> =>
  Object.values((JSON.parse(await fetchText(withQuery(UUG, query))) as { results?: Record<string, Row> | null }).results ?? {});

/** Axes of the streets that the nearest addresses belong to. EPSG:2180, easting first. */
export async function streetsNear(points: Point[]): Promise<Point[][]> {
  const addresses = (await Promise.all(points.map(([x, y]) => ask({ request: "GetAddressReverse", location: `POINT(${x} ${y})`, srid: 2180 })))).flat();
  const names = [...new Set(addresses.filter((a) => a.street).map((a) => `${a.city}, ${a.street}`))];
  const found = (await Promise.all(names.map((address) => ask({ request: "GetAddress", address })))).flat();
  return found.flatMap((r) => (/LINESTRING/i.test(r.geometry_wkt ?? "") ? [...r.geometry_wkt!.matchAll(/\(([^()]+)\)/g)] : [])
    .map((line) => line[1]!.split(",").map((pair) => pair.trim().split(/\s+/).map(Number) as Point)));
}

/**
 * Counties that hide the use of land leave no other trace of a road. Measured on 183 plots where the use is known:
 * 14 of the 15 plots picked this way are roads, but only 14 of the 31 roads are picked.
 */
export function carriesStreet(plot: Polygon, streets: Point[][]): boolean {
  const inside = streets.flatMap((s) => s.slice(1).map((b, i) => [s[i]!, b] as const)).reduce((sum, [a, b]) => {
    const n = Math.max(1, Math.ceil(dist(a, b)));
    const hits = Array.from({ length: n }, (_, k): Point => [a[0] + ((b[0] - a[0]) * (k + 0.5)) / n, a[1] + ((b[1] - a[1]) * (k + 0.5)) / n]).filter((p) => pointInPolygon(p, plot)).length;
    return sum + (hits * dist(a, b)) / n;
  }, 0);
  return inside >= LEAST && inside > PART * Math.sqrt(area(plot));
}
