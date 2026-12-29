import { type Both, say } from "language";
import type { Point, Polygon } from "../geo/polygon";
import { fetchText, withQuery } from "./http";
import { parseWktPolygons } from "./parse";

const ULDK = "https://uldk.gugik.gov.pl/";

export class ParcelNotFound extends Error {}

/** A plot as the national register names it, with its outline in longitude and latitude. */
export interface Place<Text = string> {
  id: string;
  where: Text;
  outline: Polygon;
}

async function rows(query: Record<string, string | number>): Promise<string[][]> {
  const text = await fetchText(withQuery(ULDK, query));
  if (/brak wynik/i.test(text)) return [];
  const [status, ...lines] = text.trim().split("\n");
  // The first line is 0, or how many plots were found by a number.
  if (!/^\d+$/.test(status!.trim()) || !lines[0]) throw new Error(`ULDK: ${text.trim().slice(0, 120)}`);
  return lines.map((l) => l.trim().split("|")).filter((r) => r.length > 1);
}

const PLACE = { result: "id,region,commune,geom_wkt", srid: 4326 };
function toPlace([id, region, commune, wkt]: string[]): Place<Both> {
  const rest = `${region}, ${commune!.replace(/ \(miasto\)$/, "")}`;
  return { id: id!, where: { pl: `obręb ${rest}`, en: `precinct ${rest}` }, outline: parseWktPolygons(wkt!)[0]! };
}

export const placeAt = async (at: Point, crs: 4326 | 2180 = 4326): Promise<Place<Both> | null> =>
  (await rows({ request: "GetParcelByXY", xy: `${at[0]},${at[1]},${crs}`, ...PLACE })).map(toPlace)[0] ?? null;
export const placeById = async (id: string): Promise<Place<Both> | null> => (await rows({ request: "GetParcelById", id, ...PLACE })).map(toPlace)[0] ?? null;
/** By the name of a precinct and a number. Many villages share a name. */
export const placesByNumber = async (precinct: string, plot: string): Promise<Place<Both>[]> =>
  (await rows({ request: "GetParcelByIdOrNr", id: `${precinct} ${plot}`, ...PLACE })).map(toPlace);

export async function parcelGeometry(id: string): Promise<{ region: string; commune: string; polygons: Polygon[] }> {
  const row = (await rows({ request: "GetParcelById", id, result: "id,region,commune,geom_wkt", srid: 2180 }))[0];
  if (!row) throw new ParcelNotFound(say("Rejestr nie ma takiej działki.", "The register has no such plot."));
  return { region: row[1]!, commune: row[2]!.replace(/ \(miasto\)$/, ""), polygons: parseWktPolygons(row[3]!) };
}
