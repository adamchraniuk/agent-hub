import { openRing, type Point, type Polygon, type Ring } from "../geo/polygon";

export function parseWktPolygons(wkt: string): Polygon[] {
  const rings = (text: string): Polygon =>
    [...text.matchAll(/\(([^()]+)\)/g)].map((m) =>
      openRing(m[1]!.split(",").map((pair) => pair.trim().split(/\s+/).map(Number).slice(0, 2) as Point)),
    );
  const body = wkt.replace(/^SRID=\d+;/i, "").trim();
  if (/^MULTIPOLYGON/i.test(body)) return [...body.matchAll(/\(\([^()]+\)(?:\s*,\s*\([^()]+\))*\)/g)].map((m) => rings(m[0]));
  if (/^POLYGON/i.test(body)) return [rings(body)];
  throw new Error(`Unexpected geometry: ${body.slice(0, 40)}`);
}

/** `northingFirst` is needed for EGiB, whose EPSG:2180 axes are northing, easting. */
export function parseGmlPolygons(xml: string, northingFirst: boolean): Polygon[] {
  const ring = (block: string): Ring => {
    const text = /<gml:posList[^>]*>([^<]*)<\/gml:posList>/.exec(block)?.[1] ?? "";
    const n = text.trim().split(/\s+/).map(Number);
    const points: Point[] = [];
    for (let i = 0; i + 1 < n.length; i += 2) points.push(northingFirst ? [n[i + 1]!, n[i]!] : [n[i]!, n[i + 1]!]);
    return openRing(points);
  };
  return [...xml.matchAll(/<gml:Polygon\b[\s\S]*?<\/gml:Polygon>/g)]
    .map((m) => {
      const outer = /<gml:exterior>[\s\S]*?<\/gml:exterior>/.exec(m[0])?.[0] ?? "";
      const holes = [...m[0].matchAll(/<gml:interior>[\s\S]*?<\/gml:interior>/g)].map((h) => ring(h[0]));
      return [ring(outer), ...holes].filter((r) => r.length >= 3);
    })
    .filter((p) => p.length > 0);
}

export const parseMembers = (xml: string) => [...xml.matchAll(/<wfs:member>([\s\S]*?)<\/wfs:member>/g)].map((m) => m[1]!);

export function field(xml: string, name: string): string | null {
  const value = new RegExp(`<[\\w-]+:${name}(?:\\s[^>]*)?>([^<]*)<`).exec(xml)?.[1]?.trim();
  return value ? decode(value) : null;
}

export const numberField = (xml: string, name: string) => {
  const value = field(xml, name);
  return value === null || Number.isNaN(Number(value)) ? null : Number(value);
};

const decode = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

interface GeoJsonFeature {
  properties: Record<string, unknown>;
  geometry: { type: string; coordinates: unknown } | null;
}

export function geoJsonPolygons(feature: GeoJsonFeature): Polygon[] {
  const g = feature.geometry;
  if (g?.type === "Polygon") return [(g.coordinates as Point[][]).map(openRing)];
  if (g?.type === "MultiPolygon") return (g.coordinates as Point[][][]).map((p) => p.map(openRing));
  return [];
}

export function geoJsonLines(feature: GeoJsonFeature): Point[][] {
  const g = feature.geometry;
  if (g?.type === "LineString") return [g.coordinates as Point[]];
  if (g?.type === "MultiLineString") return g.coordinates as Point[][];
  return [];
}

export function parseFeatures(text: string): GeoJsonFeature[] {
  const data = JSON.parse(text) as { features?: GeoJsonFeature[]; error?: { message?: string } };
  if (!data.features) throw new Error(data.error?.message ?? "no features in the response");
  return data.features;
}
