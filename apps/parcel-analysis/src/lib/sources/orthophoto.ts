import { say } from "language";
import type { bounds } from "../geo/polygon";
import type { SurveyCrs } from "../geo/projection";
import { fetchBytes, withQuery } from "./http";

const ORTHOPHOTO_WMS = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/";
type Resolution = "HighResolution" | "StandardResolution";
/** On a normal day the detailed service needs about 15 s. */
const DETAILED_MS = 20_000;
export const ORTHOPHOTO_MARGIN = 25;

export function orthophotoUrl(b: ReturnType<typeof bounds>, crs: SurveyCrs, resolution: Resolution): string {
  const width = b.maxX - b.minX + 2 * ORTHOPHOTO_MARGIN;
  const height = b.maxY - b.minY + 2 * ORTHOPHOTO_MARGIN;
  const scale = 1400 / Math.max(width, height);
  return withQuery(ORTHOPHOTO_WMS + resolution, {
    SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetMap", LAYERS: "Raster", STYLES: "", SRS: crs, FORMAT: "image/jpeg",
    BBOX: [b.minX - ORTHOPHOTO_MARGIN, b.minY - ORTHOPHOTO_MARGIN, b.maxX + ORTHOPHOTO_MARGIN, b.maxY + ORTHOPHOTO_MARGIN].join(","),
    WIDTH: Math.round(width * scale), HEIGHT: Math.round(height * scale),
  });
}

export const isJpeg = (file: Uint8Array) => file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff;

/** The detailed photo, or the standard one when the detailed service does not answer, which happens for hours at a time. */
export async function fetchOrthophoto(b: ReturnType<typeof bounds>, crs: SurveyCrs): Promise<{ image: Uint8Array; detailed: boolean }> {
  const photo = async (resolution: Resolution, attempts: number) => {
    const image = await fetchBytes(orthophotoUrl(b, crs, resolution), attempts, DETAILED_MS);
    if (!isJpeg(image)) throw new Error(say("Geoportal nie zwrócił zdjęcia lotniczego.", "Geoportal did not return an aerial photo."));
    return { image, detailed: resolution === "HighResolution" };
  };
  const [detailed, standard] = [photo("HighResolution", 1), photo("StandardResolution", 2)];
  standard.catch(() => {});
  return detailed.catch(() => standard);
}
