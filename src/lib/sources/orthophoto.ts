import type { bounds } from "../geo/polygon";
import type { SurveyCrs } from "../geo/projection";
import { withQuery } from "./http";

export const ORTHOPHOTO_WMS = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolution";
export const ORTHOPHOTO_MARGIN = 25;

export function orthophotoUrl(b: ReturnType<typeof bounds>, crs: SurveyCrs): string {
  const width = b.maxX - b.minX + 2 * ORTHOPHOTO_MARGIN;
  const height = b.maxY - b.minY + 2 * ORTHOPHOTO_MARGIN;
  const scale = 1400 / Math.max(width, height);
  return withQuery(ORTHOPHOTO_WMS, {
    SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetMap", LAYERS: "Raster", STYLES: "", SRS: crs, FORMAT: "image/jpeg",
    BBOX: [b.minX - ORTHOPHOTO_MARGIN, b.minY - ORTHOPHOTO_MARGIN, b.maxX + ORTHOPHOTO_MARGIN, b.maxY + ORTHOPHOTO_MARGIN].join(","),
    WIDTH: Math.round(width * scale), HEIGHT: Math.round(height * scale),
  });
}
