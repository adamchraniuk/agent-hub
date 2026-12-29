import { project } from "../geo/projection";
import type { Point } from "../geo/polygon";
import { fetchText, withQuery } from "./http";

const UUG = "https://services.gugik.gov.pl/uug/";
/** Below this the service has matched another street. */
const SURE = 0.6;

export interface AddressMatch {
  kind: "address" | "street" | "city";
  label: string;
  /** Six digits of the municipality. */
  teryt: string;
  /** EPSG:2180, easting first. */
  at: Point;
}
interface Row {
  city: string; street?: string | null; number?: string | null; teryt: string; x: string; y: string; jednostka?: string;
  accuracy?: string; city_accuracy?: string; street_accuracy?: string;
}

/** Asks the national register of addresses. Polish letters matter: "Bialystok" is not found. */
export async function findAddress(address: string): Promise<AddressMatch[]> {
  const data = JSON.parse(await fetchText(withQuery(UUG, { request: "GetAddress", address }))) as { type?: string; results?: Record<string, Row> | null };
  const kind = data.type === "address" || data.type === "street" ? data.type : "city";
  return Object.values(data.results ?? {})
    .filter((r) => [r.accuracy, r.city_accuracy, r.street_accuracy].every((a) => a === undefined || a === null || Number(a) >= SURE))
    .map((r) => {
      const [, , , commune] = (r.jednostka ?? "").replace(/[{}"]/g, "").split(",");
      return {
        kind, teryt: r.teryt, at: [Number(r.x), Number(r.y)],
        label: `${r.city}${r.street ? `, ${r.street}` : ""}${r.number ? ` ${r.number}` : ""}${commune && commune !== r.city ? ` (gmina ${commune})` : ""}`,
      };
    });
}

export const toLngLat = (at: Point): Point => project(at, "EPSG:2180", "EPSG:4326");
