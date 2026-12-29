import { say } from "language";
import { ORTHOPHOTO_MARGIN } from "../geo/photo";
import type { bounds } from "../geo/polygon";
import type { SurveyCrs } from "../geo/projection";
import { fetchBytes, withQuery } from "./http";
import { photoFromTiles } from "./photoTiles";

const ORTHOPHOTO_WMS = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/";
type Resolution = "HighResolution" | "StandardResolution";
/** On a normal day the detailed service needs about 15 s. */
const DETAILED_MS = 20_000;

const LONGER = 1400;

export function orthophotoUrl(b: ReturnType<typeof bounds>, crs: SurveyCrs, resolution: Resolution): string {
  const width = b.maxX - b.minX + 2 * ORTHOPHOTO_MARGIN;
  const height = b.maxY - b.minY + 2 * ORTHOPHOTO_MARGIN;
  const scale = LONGER / Math.max(width, height);
  return withQuery(ORTHOPHOTO_WMS + resolution, {
    SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetMap", LAYERS: "Raster", STYLES: "", SRS: crs, FORMAT: "image/jpeg",
    BBOX: [b.minX - ORTHOPHOTO_MARGIN, b.minY - ORTHOPHOTO_MARGIN, b.maxX + ORTHOPHOTO_MARGIN, b.maxY + ORTHOPHOTO_MARGIN].join(","),
    WIDTH: Math.round(width * scale), HEIGHT: Math.round(height * scale),
  });
}

export const isJpeg = (file: Uint8Array) => file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff;

/** Bytes per pixel. A photo has at least 0.1, and the white picture that the service sends when it has a fault about 0.03. */
const BLANK = 0.05;
export function isBlank(file: Uint8Array): boolean {
  for (let i = 2; i + 9 < file.length && file[i] === 0xff; i += 2 + file[i + 2]! * 256 + file[i + 3]!)
    if (file[i + 1]! >= 0xc0 && file[i + 1]! <= 0xc2) return file.length / ((file[i + 5]! * 256 + file[i + 6]!) * (file[i + 7]! * 256 + file[i + 8]!)) < BLANK;
  return false;
}

/** Map tiles first, because they are quick. Then the picture service: the detailed photo, or the standard one when the detailed service does not answer, which happens for hours at a time. */
export async function fetchOrthophoto(b: ReturnType<typeof bounds>, crs: SurveyCrs): Promise<{ image: Uint8Array; detailed: boolean }> {
  const photo = async (resolution: Resolution, attempts: number) => {
    const image = await fetchBytes(orthophotoUrl(b, crs, resolution), attempts, DETAILED_MS);
    if (!isJpeg(image)) throw new Error(say("Geoportal nie zwrócił zdjęcia lotniczego.", "Geoportal did not return an aerial photo."));
    if (isBlank(image)) throw new Error(say("Geoportal zwrócił pusty obraz zamiast zdjęcia lotniczego.", "Geoportal returned an empty picture instead of an aerial photo."));
    return { image, detailed: resolution === "HighResolution" };
  };
  const M = ORTHOPHOTO_MARGIN;
  const tiles = await photoFromTiles("HighResolution", { minX: b.minX - M, minY: b.minY - M, maxX: b.maxX + M, maxY: b.maxY + M }, crs, LONGER).catch(() => null);
  if (tiles) return { image: tiles, detailed: true };
  const [detailed, standard] = [photo("HighResolution", 1), photo("StandardResolution", 2)];
  standard.catch(() => {});
  return detailed.catch(() => standard);
}
