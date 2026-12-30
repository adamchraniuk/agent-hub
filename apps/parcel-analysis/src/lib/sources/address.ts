import type { Both } from "language";
import { project } from "../geo/projection";
import type { Point } from "../geo/polygon";
import { fetchText, withQuery } from "./http";

const UUG = "https://services.gugik.gov.pl/uug/";
/** Below this the service has matched another street. */
const SURE = 0.6;

export interface AddressMatch {
  kind: "address" | "street" | "city";
  label: Both;
  /** Six digits of the municipality. */
  teryt: string;
  /** EPSG:2180, easting first. */
  at: Point;
}
interface Row {
  city: string; street?: string | null; number?: string | null; teryt: string; x: string; y: string; jednostka?: string;
  accuracy?: string; city_accuracy?: string; street_accuracy?: string;
}

/** Asks the national register of addresses. Polish letters matter: a name typed without them is not found. */
export async function findAddress(address: string): Promise<AddressMatch[]> {
  const data = JSON.parse(await fetchText(withQuery(UUG, { request: "GetAddress", address }))) as { type?: string; results?: Record<string, Row> | null };
  const kind = data.type === "address" || data.type === "street" ? data.type : "city";
  return Object.values(data.results ?? {})
    .filter((r) => [r.accuracy, r.city_accuracy, r.street_accuracy].every((a) => a === undefined || a === null || Number(a) >= SURE))
    .map((r) => {
      const [, , , commune] = (r.jednostka ?? "").replace(/[{}"]/g, "").split(",");
      const address = `${r.city}${r.street ? `, ${r.street}` : ""}${r.number ? ` ${r.number}` : ""}`;
      const within = (word: string) => (commune && commune !== r.city ? `${address} (${word} ${commune})` : address);
      return {
        kind, teryt: r.teryt, at: [Number(r.x), Number(r.y)],
        label: { pl: within("gmina"), en: within("municipality") },
      };
    });
}

export const toLngLat = (at: Point): Point => project(at, "EPSG:2180", "EPSG:4326");
