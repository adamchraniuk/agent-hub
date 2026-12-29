import proj4 from "proj4";
import type { Point, Polygon } from "./polygon";

const GRS80 = "+ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs";
proj4.defs("EPSG:2180", `+proj=tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 ${GRS80}`);
const SURVEY = { "EPSG:2176": 15, "EPSG:2177": 18, "EPSG:2178": 21, "EPSG:2179": 24 } as const;
/** The zones of PL-2000, the system of Polish survey maps. Each is exact only near its own meridian. */
export type SurveyCrs = keyof typeof SURVEY;
for (const [crs, meridian] of Object.entries(SURVEY))
  proj4.defs(crs, `+proj=tmerc +lat_0=0 +lon_0=${meridian} +k=0.999923 +x_0=${(meridian / 3) * 1_000_000 + 500_000} +y_0=0 ${GRS80}`);

export type Crs = "EPSG:2180" | SurveyCrs | "EPSG:4326";

export const surveyCrs = (longitude: number): SurveyCrs =>
  longitude < 16.5 ? "EPSG:2176" : longitude < 19.5 ? "EPSG:2177" : longitude < 22.5 ? "EPSG:2178" : "EPSG:2179";

/** Points are easting, northing (or longitude, latitude). */
export function project(p: Point, from: Crs, to: Crs): Point {
  const [x, y] = proj4(from, to, [p[0], p[1]]);
  return [x!, y!];
}

export const projectPolygon = (polygon: Polygon, from: Crs, to: Crs): Polygon =>
  polygon.map((ring) => ring.map((p) => project(p, from, to)));

export const translate = (polygon: Polygon, [dx, dy]: Point): Polygon =>
  polygon.map((ring) => ring.map(([x, y]) => [x + dx, y + dy] as Point));
