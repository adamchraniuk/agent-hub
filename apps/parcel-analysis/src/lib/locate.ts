import type { PlaceQuery } from "./agent/place";
import type { Point } from "./geo/polygon";
import { PARCEL_IN_TEXT } from "./parcelId";
import { type AddressMatch, findAddress, toLngLat } from "./sources/address";
import { type Place, placeAt, placeById, placesByNumber } from "./sources/uldk";

export interface Area {
  label: string;
  at: Point;
  zoom: number;
}
export interface Located {
  /** More than one when the description fits several plots. */
  places: (Place & { label: string })[];
  /** Where to look on the map when the plot itself is not known. */
  area: Area | null;
  /** What was missing or not found, for the user. */
  problem: string;
}

const MOST = 6;
const nothing = (problem: string, area: Area | null = null): Located => ({ places: [], area, problem });
const inPoland = ([lng, lat]: Point) => lng > 14 && lng < 24.3 && lat > 48.9 && lat < 55;

const DECIMAL = /(?<![\d.,])(\d{2}[.,]\d{3,})\s*°?\s*[NSEW]?[\s,;]+(\d{2}[.,]\d{3,})(?!\d)/iu;
const DEGREES = /(\d{2})\s*°\s*(\d{1,2})\s*['′’]\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:"|″|”|''))?\s*[NSEW]?/giu;
/** Longitude and latitude in any order, because in Poland their ranges do not meet. */
export function coordinates(text: string): Point | null {
  const decimal = DECIMAL.exec(text);
  const degrees = [...text.matchAll(DEGREES)].map(([, d, m, s]) => Number(d) + Number(m) / 60 + Number((s ?? "0").replace(",", ".")) / 3600);
  const pair = decimal ? [Number(decimal[1]!.replace(",", ".")), Number(decimal[2]!.replace(",", "."))] : degrees.length === 2 ? degrees : null;
  if (!pair) return null;
  const point: Point = pair[0]! > pair[1]! ? [pair[1]!, pair[0]!] : [pair[0]!, pair[1]!];
  return inPoland(point) ? point : null;
}

/** An id or coordinates, which need no understanding of the text. Null when there are none. */
export async function locateExact(text: string): Promise<Located | null> {
  const id = PARCEL_IN_TEXT.exec(text)?.[0];
  if (id) {
    const place = await placeById(id);
    return place ? { places: [{ ...place, label: place.where }], area: null, problem: "" } : nothing(`Rejestr nie ma działki ${id}.`);
  }
  const at = coordinates(text);
  if (!at) return null;
  const place = await placeAt(at);
  const label = `punkt ${at[1].toFixed(5)}, ${at[0].toFixed(5)}`;
  return place ? { places: [{ ...place, label }], area: null, problem: "" } : nothing("W tym punkcie rejestr nie pokazuje działki.", { label, at, zoom: 17 });
}

const areaOf = (m: AddressMatch): Area => ({ label: m.label, at: toLngLat(m.at), zoom: m.kind === "city" ? 14 : 17 });
const same = (a: string, b: string) => a.localeCompare(b, "pl", { sensitivity: "base" }) === 0;

async function byPlot({ city, precinct, plot }: PlaceQuery): Promise<Located> {
  const towns = city ? await findAddress(city) : [];
  const area = towns[0] ? areaOf(towns[0]) : null;
  const numbered = precinct && /^\d{1,4}$/.test(precinct);
  let found: Place[];
  if (numbered) {
    if (!towns.length) return nothing("Numer obrębu jest inny w każdej gminie. Dopisz miejscowość.", area);
    const ids = [...new Set(towns.map((t) => t.teryt))].slice(0, 3).flatMap((teryt) => [1, 2, 4, 5].map((kind) => `${teryt}_${kind}.${precinct.padStart(4, "0")}.${plot}`));
    found = (await Promise.all(ids.map(placeById))).filter((p) => p !== null);
  } else {
    if (!precinct && !city) return nothing("Sam numer działki powtarza się w całym kraju. Dopisz miejscowość i obręb.");
    found = await placesByNumber(precinct ?? city!, plot!);
    if (city && found.length > 1) {
      const near = found.filter((p) => towns.some((t) => p.id.startsWith(t.teryt)));
      if (near.length) found = near;
    }
  }
  if (!found.length) return nothing(precinct ? `Rejestr nie ma działki ${plot} w obrębie ${precinct}.` : `Numer ${plot} powtarza się w wielu obrębach. Dopisz nazwę albo numer obrębu lub podaj adres.`, area);
  if (found.length > MOST) return nothing(`Tak oznaczonych działek jest ${found.length}. Dopisz gminę albo miasto.`, area);
  return { places: found.map((p) => ({ ...p, label: `działka ${plot}, ${p.where}` })), area, problem: "" };
}

async function byAddress(address: string, wider: string[]): Promise<Located> {
  const matches = await findAddress(address);
  const exact = matches.filter((m) => m.kind === "address").slice(0, MOST);
  const places = (await Promise.all(exact.map(async (m) => {
    const place = await placeAt(m.at, 2180);
    return place && { ...place, label: m.label };
  }))).filter((p) => p !== null);
  if (places.length) return { places, area: null, problem: "" };
  if (matches[0]) return nothing(matches[0].kind === "address" ? "Pod tym adresem rejestr nie pokazuje działki." : "To za mało, żeby wskazać jedną działkę.", areaOf(matches[0]));
  for (const next of wider) {
    const [match] = await findAddress(next);
    if (match) return nothing(`Rejestr adresów nie ma „${address}”.`, areaOf(match));
  }
  return nothing(`Rejestr adresów nie ma „${address}”.`);
}

export async function locateQuery(query: PlaceQuery): Promise<Located> {
  const { city, street, number, plot } = query;
  if (plot) return byPlot(query);
  if (!city && street && number) {
    // In a village the address is its name and a number, which reads like a street.
    const village = await byAddress(`${street} ${number}`, []);
    if (village.places.length) return village;
  }
  if (!city) return nothing(street ? `W jakiej miejscowości jest ${street}${number ? ` ${number}` : ""}?` : "");
  const road = street && !same(street, city) ? `${city}, ${street}` : city;
  return byAddress(number ? `${road} ${number}` : road, [...new Set(number ? [road, city] : [city])]);
}

/** People write the street first, and the register wants the town first. */
function addressForms(words: string): string[] {
  const comma = words.split(/\s*,\s*/).filter((w) => w && !/^\d{2}-\d{3}$/.test(w)).map((w) => w.replace(/^\d{2}-\d{3}\s+/, ""));
  if (comma.length === 2) return [comma.join(", "), comma.toReversed().join(", ")];
  const [, road, city] = /^(.*\p{L}.*?\s\d+\p{L}?(?:\/\d+)?)\s+(\p{L}[\p{L}\s-]+)$/u.exec(words) ?? [];
  return road ? [`${city}, ${road}`] : [words];
}

/** What a person types in the search box, tried as an address and as a precinct with a number. */
export async function locateTyped(text: string): Promise<Located> {
  const words = text.trim().replace(/(?<!\p{L})(?:ul|działka|dz)\.?\s+/giu, "").replace(/\s+/g, " ");
  const found = await Promise.all(addressForms(words).map((form) => byAddress(form, [])));
  const address = found.find((f) => f.places.length) ?? found.find((f) => f.area) ?? found[0]!;
  if (address.places.length || address.area) return address;
  const [, precinct, plot] = /^(.*\p{L}.*?)[\s,]+(\d+(?:\/\d+)?)$/u.exec(words) ?? [];
  if (plot) {
    const numbered = await byPlot({ city: null, precinct: precinct!, plot, street: null, number: null, onlyPlace: true });
    if (numbered.places.length) return numbered;
  }
  const streets = await Promise.all(addressForms(words).map((form) => findAddress(form.replace(/\s+\d+\p{L}?(?:\/\d+)?$/u, ""))));
  const street = streets.flat()[0];
  return street ? nothing(address.problem, areaOf(street)) : address;
}
