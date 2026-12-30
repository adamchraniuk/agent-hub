import { say } from "language";
import { area, areaOf, bounds, intersect, type Point, type Polygon } from "../geo/polygon";
import { project, projectPolygon, type SurveyCrs, surveyCrs } from "../geo/projection";
import { inBialystok, PARCEL_ID } from "../parcelId";
import type { GeneralPlanZone, ParcelSources, SourceName } from "../types";
import { fetchText, withQuery } from "./http";
import { field, geoJsonLines, geoJsonPolygons, numberField, parseFeatures, parseGmlPolygons, parseMembers } from "./parse";
import type { PlanDrawing } from "./planDrawing";
import { carriesStreet, streetsNear } from "./streets";
import { parcelGeometry, ParcelNotFound } from "./uldk";

const EGIB = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/EGIB/WFS/UslugaZbiorcza";
const CITY = "https://services6.arcgis.com/jN5LJsqeW33UjdlH/arcgis/rest/services";
const REGISTER = "https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe";
const HEIGHT = "https://services.gugik.gov.pl/nmt/";

const SURROUNDINGS = 30;
const MIN_SHARE = 0.005;
const MAX_SHEETS = 10;

type Box = ReturnType<typeof bounds>;

const boxOf = (polygons: Polygon[], margin: number): Box => {
  const b = bounds(polygons.flat(2) as Point[]);
  return { minX: b.minX - margin, minY: b.minY - margin, maxX: b.maxX + margin, maxY: b.maxY + margin };
};

async function egib(type: "dzialki" | "budynki", box: Box): Promise<string[]> {
  const xml = await fetchText(
    withQuery(EGIB, {
      SERVICE: "WFS", VERSION: "2.0.0", REQUEST: "GetFeature", TYPENAMES: `ms:${type}`, COUNT: 1000, SRSNAME: "EPSG:2180",
      BBOX: `${box.minY},${box.minX},${box.maxY},${box.maxX},EPSG:2180`,
    }),
  );
  if (!xml.includes("FeatureCollection")) throw new Error("EGiB: unexpected response");
  return parseMembers(xml);
}

async function city(layer: string, box: Box) {
  return parseFeatures(
    await fetchText(
      withQuery(`${CITY}/${encodeURI(layer)}/query`, {
        where: "1=1", outFields: "*", f: "geojson", geometryType: "esriGeometryEnvelope", spatialRel: "esriSpatialRelIntersects",
        geometry: `${box.minX},${box.minY},${box.maxX},${box.maxY}`, inSR: 2179, outSR: 2179,
      }),
    ),
  );
}

async function register(service: "app-pog" | "app-mpzp", type: string, box: Box): Promise<string[]> {
  const members: string[] = [];
  for (let start = 0; start < 200; start += 10) {
    const xml = await fetchText(
      withQuery(`${REGISTER}/${service}/wfs`, {
        service: "WFS", version: "2.0.0", request: "GetFeature", typeNames: `${service}:${type}`, srsName: "EPSG:2180",
        count: 10, startIndex: start, bbox: `${box.minX},${box.minY},${box.maxX},${box.maxY},EPSG:2180`,
      }),
    );
    if (!xml.includes("FeatureCollection")) throw new Error("Rejestr Urbanistyczny: unexpected response");
    const page = parseMembers(xml);
    members.push(...page);
    if (page.length < 10) break;
  }
  return members;
}

/** False when the municipality has put no local plan at all into the national register. */
async function listsPlans(municipality: string): Promise<boolean> {
  const filter =
    '<fes:Filter xmlns:fes="http://www.opengis.net/fes/2.0"><fes:PropertyIsLike wildCard="*" singleChar="?" escapeChar="!">' +
    `<fes:ValueReference>gml:identifier</fes:ValueReference><fes:Literal>*/${municipality}-MPZP/*</fes:Literal></fes:PropertyIsLike></fes:Filter>`;
  const xml = await fetchText(
    withQuery(`${REGISTER}/app-mpzp/wfs`, { service: "WFS", version: "2.0.0", request: "GetFeature", resultType: "hits", typeNames: "app-mpzp:AktPlanowaniaPrzestrzennego", filter }),
  );
  const count = /numberMatched="(\d+)"/.exec(xml)?.[1];
  if (count === undefined) throw new Error("Rejestr Urbanistyczny: unexpected response");
  return Number(count) > 0;
}

async function documentUrl(act: string): Promise<string | null> {
  const id = /dokumentUchwalajacy xlink:href="[^"]*\/([^/"]+)"/.exec(act)?.[1];
  if (!id) return null;
  const filter =
    '<fes:Filter xmlns:fes="http://www.opengis.net/fes/2.0"><fes:PropertyIsLike wildCard="*" singleChar="?" escapeChar="!">' +
    `<fes:ValueReference>gml:identifier</fes:ValueReference><fes:Literal>*${id}*</fes:Literal></fes:PropertyIsLike></fes:Filter>`;
  const xml = await fetchText(
    withQuery(`${REGISTER}/app-mpzp/wfs`, { service: "WFS", version: "2.0.0", request: "GetFeature", typeNames: "app-mpzp:DokumentFormalny", count: 2, filter }),
  );
  return field(xml, "lacze")?.replace(/^http:/, "https:") ?? null;
}

const survey = (code: string | undefined) => (["2176", "2177", "2178", "2179"].includes(code ?? "") ? (`EPSG:${code}` as SurveyCrs) : null);

/** The sheets of the plan's official drawing. */
async function planDrawings(act: string): Promise<PlanDrawing[]> {
  const ids = [...act.matchAll(/rysunek xlink:href="[^"]*\/RysunekAktuPlanowaniaPrzestrzennego\/([^"]+)"/g)].map((m) => m[1]!).slice(0, MAX_SHEETS);
  if (!ids.length) return [];
  const like = ids.map((id) => `<fes:PropertyIsLike wildCard="*" singleChar="?" escapeChar="!"><fes:ValueReference>gml:identifier</fes:ValueReference><fes:Literal>*/${id}</fes:Literal></fes:PropertyIsLike>`);
  const filter = `<fes:Filter xmlns:fes="http://www.opengis.net/fes/2.0">${like.length > 1 ? `<fes:Or>${like.join("")}</fes:Or>` : like[0]}</fes:Filter>`;
  const xml = await fetchText(
    withQuery(`${REGISTER}/app-mpzp/wfs`, { service: "WFS", version: "2.0.0", request: "GetFeature", typeNames: "app-mpzp:RysunekAktuPlanowaniaPrzestrzennego", count: MAX_SHEETS, filter }),
  );
  return parseMembers(xml).flatMap((m) => {
    const url = field(m, "lacze")?.replace(/^http:/, "https:");
    const crs = survey(/EPSG\/0\/(\d+)/.exec(m)?.[1]);
    return url && crs ? [{ url, crs }] : [];
  });
}

export function heightPoints(polygon: Polygon): Point[] {
  const ring = polygon[0]!;
  const b = bounds(ring);
  const center: Point = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
  const step = Math.max(1, Math.ceil(ring.length / 6));
  return [...ring.filter((_, i) => i % step === 0), center];
}

export async function fetchParcel(id: string): Promise<ParcelSources> {
  if (!PARCEL_ID.test(id)) throw new ParcelNotFound(say("Podaj pełny identyfikator działki, np. 206101_1.0002.506/19.", "Give the full id of the plot, such as 206101_1.0002.506/19."));
  const { region, commune, polygons: national } = await parcelGeometry(id);
  if (national.length !== 1) throw new ParcelNotFound(say("Działka ma więcej niż jedną część. Aplikacja tego nie obsługuje.", "The plot has more than one part. The app does not support that."));
  const parcel2180 = national[0]!;
  const crs = surveyCrs(project(parcel2180[0]![0]!, "EPSG:2180", "EPSG:4326")[0]);
  const parcel = projectPolygon(parcel2180, "EPSG:2180", crs);
  const municipality = id.slice(0, 6);
  const local = inBialystok(id);
  const near2180 = boxOf([parcel2180], SURROUNDINGS);
  const near2179 = boxOf([parcel], SURROUNDINGS);
  const own2180 = boxOf([parcel2180], 0);
  const share = (polygons: Polygon[], own: Polygon) => areaOf(intersect(polygons, [own])) / area(own);
  const toSurvey = (p: Polygon) => projectPolygon(p, "EPSG:2180", crs);

  const failures: ParcelSources["failures"] = [];
  const unavailable: SourceName[] = local ? [] : ["zones", "buildingLines"];
  const plots = egib("dzialki", near2180).then((members) => {
    // Some counties give no plots here, and then an empty answer says nothing about what stands around.
    if (!members.some((m) => field(m, "ID_DZIALKI") === id)) throw new Error("powiat nie udostępnia tu swojej ewidencji");
    return members;
  });
  const attempt = async <T>(source: SourceName, load: () => Promise<T>, empty: T): Promise<T> => {
    try {
      return await load();
    } catch (error) {
      failures.push({ source, message: error instanceof Error ? error.message : String(error) });
      return empty;
    }
  };

  const [registeredArea, neighbours, buildings, landUse, zones, buildingLines, localPlans, generalPlan, heights] = await Promise.all([
    plots.then((members) => numberField(members.find((m) => field(m, "ID_DZIALKI") === id)!, "POLE_EWIDENYJNE"), () => null),
    attempt("neighbours", async () =>
      (await plots)
        .map((m) => ({ id: field(m, "ID_DZIALKI") ?? "", polygons: parseGmlPolygons(m, true) }))
        .filter((n) => n.id !== id)
        .flatMap((n) => n.polygons.map((p) => ({ id: n.id, polygon: toSurvey(p) }))), []),
    attempt("buildings", async () =>
      (await Promise.all([egib("budynki", near2180), plots]))[0].flatMap((m) =>
        parseGmlPolygons(m, true).map((p) => ({
          id: field(m, "ID_BUDYNKU") ?? "", kind: field(m, "RODZAJ") ?? "", storeys: numberField(m, "KONDYGNACJE_NADZIEMNE"), polygon: toSurvey(p),
        })),
      ), []),
    attempt("landUse", async () => {
      if (!local) {
        const members = await plots;
        const uses = members.flatMap((m) => {
          const code = field(m, "KLASOUZYTKI_EGIB") ?? "";
          // Wrocław answers "brak uprawnień" in this field.
          return !code || /^brak/i.test(code) ? [] : parseGmlPolygons(m, true).map((p) => ({ code, polygon: toSurvey(p) }));
        });
        if (uses.length) return uses;
        unavailable.push("landUse");
        const { minX, minY, maxX, maxY } = near2180;
        const streets = await streetsNear([[(minX + maxX) / 2, (minY + maxY) / 2], [minX, minY], [minX, maxY], [maxX, minY], [maxX, maxY]]);
        return members.filter((m) => field(m, "ID_DZIALKI") !== id)
          .flatMap((m) => parseGmlPolygons(m, true)).filter((p) => carriesStreet(p, streets))
          .map((p) => ({ code: "dr", polygon: toSurvey(p) }));
      }
      return (await city("Użytki_gruntowe/FeatureServer/0", near2179)).flatMap((f) =>
        geoJsonPolygons(f).map((polygon) => ({ code: String(f.properties.klas_uz ?? "").trim(), polygon })),
      );
    }, []),
    attempt("zones", async () =>
      !local ? [] : (await city("Plany_zagospodarowania/FeatureServer/4", near2179)).flatMap((f) =>
        geoJsonPolygons(f).map((polygon) => ({
          plan: String(f.properties.numer_plan ?? ""), symbol: String(f.properties.jedn_symbl ?? "").trim(),
          description: String(f.properties.opis_funkc ?? "").trim(), polygon,
        })),
      ), []),
    attempt("buildingLines", async () =>
      !local ? [] : (await city("Plany_zagospodarowania/FeatureServer/2", near2179)).flatMap((f) =>
        geoJsonLines(f).map((points) => ({ plan: String(f.properties.numer ?? ""), kind: String(f.properties.layer ?? ""), points })),
      ), []),
    attempt("localPlans", async () => {
      const acts = (await register("app-mpzp", "AktPlanowaniaPrzestrzennego", own2180))
        .map((act) => ({ act, share: share(parseGmlPolygons(act, false), parcel2180) }))
        .filter((a) => a.share > MIN_SHARE);
      if (!acts.length && !(await listsPlans(municipality))) unavailable.push("localPlans");
      return Promise.all(
        acts.map(async ({ act, share }) => {
          const inForce = /ProcessStepGeneralValue\/legalForce"/.test(act);
          const [url, drawings] = inForce ? await Promise.all([documentUrl(act), planDrawings(act).catch(() => undefined)]) : [null, []];
          return {
            id: field(act, "lokalnyId") ?? "", title: field(act, "tytul") ?? "", inForce, share,
            status: /<app-mpzp:status[^>]*xlink:title="([^"]*)"/.exec(act)?.[1] ?? "",
            documentUrl: url, drawings,
          };
        }),
      );
    }, []),
    attempt("generalPlan", async (): Promise<GeneralPlanZone | null> => {
      const [zoneMembers, infillMembers] = await Promise.all([
        register("app-pog", "StrefaPlanistyczna", own2180),
        register("app-pog", "ObszarUzupelnieniaZabudowy", own2180),
      ]);
      const cover = (members: string[]) =>
        members
          .filter((m) => m.includes(`${municipality}-POG`))
          .map((m) => ({ m, share: share(parseGmlPolygons(m, false), parcel2180) }))
          .filter((x) => x.share > MIN_SHARE)
          .sort((a, b) => b.share - a.share)[0];
      const zone = cover(zoneMembers);
      if (!zone) return null;
      const infill = cover(infillMembers);
      return {
        zone: field(zone.m, "oznaczenie") ?? "", symbol: field(zone.m, "symbol") ?? "", since: field(zone.m, "obowiazujeOd") ?? "",
        share: zone.share, infillArea: infill ? field(infill.m, "oznaczenie") : null,
        maxFloorAreaRatio: numberField(zone.m, "maksNadziemnaIntensywnoscZabudowy"),
        maxCoverage: numberField(zone.m, "maksUdzialPowierzchniZabudowy"),
        maxHeight: numberField(zone.m, "maksWysokoscZabudowy"),
        minGreen: numberField(zone.m, "minUdzialPowierzchniBiologicznieCzynnej"),
      };
    }, null),
    attempt("heights", async () => {
      const points = heightPoints(parcel);
      return Promise.all(
        points.map(async (point) => {
          const [e, n] = project(point, crs, "EPSG:2180");
          const value = Number(await fetchText(withQuery(HEIGHT, { request: "GetHByXY", x: n.toFixed(2), y: e.toFixed(2) })));
          // The service answers 0.0 when it fails.
          if (!value) throw new Error("NMT: no height returned");
          return { point, value };
        }),
      );
    }, []),
  ]);

  return {
    id, fetchedAt: new Date().toISOString(), region, commune, crs, registeredArea: registeredArea === null ? null : Math.round(registeredArea * 10_000), polygon: parcel, neighbours, buildings, landUse, zones, buildingLines, localPlans, generalPlan, heights, failures, unavailable,
  };
}
