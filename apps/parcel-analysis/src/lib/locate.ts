import { type Both, inSpoken } from "language";
import { type FilePlace, type FilePlot, idOf } from "./agent/document";
import type { PlaceQuery } from "./agent/place";
import type { Point } from "./geo/polygon";
import { PARCEL_IN_TEXT } from "./parcelId";
import { type AddressMatch, findAddress, toLngLat } from "./sources/address";
import { type Place, placeAt, placeById, placesByNumber } from "./sources/uldk";

export interface Area<Text = string> {
  label: Text;
  at: Point;
  zoom: number;
}
export interface Located<Text = string> {
  /** More than one when the description fits several plots. */
  places: (Place<Text> & { label: Text })[];
  /** Where to look on the map when the plot itself is not known. */
  area: Area<Text> | null;
  /** What was missing or not found, for the user. */
  problem: Text;
}

const MOST = 6;
const both = (pl: string, en: string): Both => ({ pl, en });
const NONE = both("", "");
const nothing = (problem: Both, area: Area<Both> | null = null): Located<Both> => ({ places: [], area, problem });
export const inScreenLanguage = ({ places, area, problem }: Located<Both>): Located => ({
  places: places.map((p) => ({ ...p, label: inSpoken(p.label), where: inSpoken(p.where) })), area: area && { ...area, label: inSpoken(area.label) }, problem: inSpoken(problem),
});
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
export async function findExact(text: string): Promise<Located<Both> | null> {
  const id = PARCEL_IN_TEXT.exec(text)?.[0];
  if (id) {
    const place = await placeById(id);
    return place ? { places: [{ ...place, label: place.where }], area: null, problem: NONE } : nothing(both(`Rejestr nie ma działki ${id}.`, `The register has no plot ${id}.`));
  }
  const at = coordinates(text);
  if (!at) return null;
  const place = await placeAt(at);
  const label = both(`punkt ${at[1].toFixed(5)}, ${at[0].toFixed(5)}`, `point ${at[1].toFixed(5)}, ${at[0].toFixed(5)}`);
  return place ? { places: [{ ...place, label }], area: null, problem: NONE } : nothing(both("W tym punkcie rejestr nie pokazuje działki.", "The register shows no plot at this point."), { label, at, zoom: 17 });
}

const areaOf = (m: AddressMatch): Area<Both> => ({ label: m.label, at: toLngLat(m.at), zoom: m.kind === "city" ? 14 : 17 });
const same = (a: string, b: string) => a.localeCompare(b, "pl", { sensitivity: "base" }) === 0;

/** `strict` leaves out plots away from the town, also when there is no other. */
async function byPlot({ city, precinct, plot }: PlaceQuery, strict = false): Promise<Located<Both>> {
  const towns = city ? await findAddress(city) : [];
  const area = towns[0] ? areaOf(towns[0]) : null;
  const numbered = precinct && /^\d{1,4}$/.test(precinct);
  let found: Place<Both>[];
  if (numbered) {
    if (!towns.length) return nothing(both("Numer obrębu jest inny w każdej gminie. Dopisz miejscowość.", "The number of a precinct is different in each municipality. Add the town."), area);
    const ids = [...new Set(towns.map((t) => t.teryt))].slice(0, 3).flatMap((teryt) => [1, 2, 4, 5].map((kind) => `${teryt}_${kind}.${precinct.padStart(4, "0")}.${plot}`));
    found = (await Promise.all(ids.map(placeById))).filter((p) => p !== null);
  } else {
    if (!precinct && !city) return nothing(both("Sam numer działki powtarza się w całym kraju. Dopisz miejscowość i obręb.", "The number of a plot alone repeats across the country. Add the town and the precinct."));
    found = await placesByNumber(precinct ?? city!, plot!);
    if (city && (found.length > 1 || strict)) {
      const near = found.filter((p) => towns.some((t) => p.id.startsWith(t.teryt)));
      if (near.length || strict) found = near;
    }
  }
  if (!found.length) return nothing(precinct ? both(`Rejestr nie ma działki ${plot} w obrębie ${precinct}.`, `The register has no plot ${plot} in the precinct ${precinct}.`) : both(`Numer ${plot} powtarza się w wielu obrębach. Dopisz nazwę albo numer obrębu lub podaj adres.`, `The number ${plot} repeats in many precincts. Add the name or number of the precinct, or give an address.`), area);
  if (found.length > MOST) return nothing(both(`Tak oznaczonych działek jest ${found.length}. Dopisz gminę albo miasto.`, `There are ${found.length} plots with this number. Add the municipality or the town.`), area);
  return { places: found.map((p) => ({ ...p, label: both(`działka ${plot}, ${p.where.pl}`, `plot ${plot}, ${p.where.en}`) })), area, problem: NONE };
}

async function byAddress(address: string, wider: string[]): Promise<Located<Both>> {
  const matches = await findAddress(address);
  const exact = matches.filter((m) => m.kind === "address").slice(0, MOST);
  const places = (await Promise.all(exact.map(async (m) => {
    const place = await placeAt(m.at, 2180);
    return place && { ...place, label: m.label };
  }))).filter((p) => p !== null);
  if (places.length) return { places, area: null, problem: NONE };
  if (matches[0]) return nothing(matches[0].kind === "address" ? both("Pod tym adresem rejestr nie pokazuje działki.", "The register shows no plot at this address.") : both("To za mało, żeby wskazać jedną działkę.", "This is not enough to point to one plot."), areaOf(matches[0]));
  for (const next of wider) {
    const [match] = await findAddress(next);
    if (match) return nothing(both(`Rejestr adresów nie ma „${address}”.`, `The address register does not have “${address}”.`), areaOf(match));
  }
  return nothing(both(`Rejestr adresów nie ma „${address}”.`, `The address register does not have “${address}”.`));
}

export async function findQuery(query: PlaceQuery): Promise<Located<Both>> {
  const { city, street, number, plot } = query;
  if (plot) return byPlot(query);
  if (!city && street && number) {
    // In a village the address is its name and a number, which reads like a street.
    const village = await byAddress(`${street} ${number}`, []);
    if (village.places.length) return village;
  }
  if (!city) return nothing(street ? both(`W jakiej miejscowości jest ${street}${number ? ` ${number}` : ""}?`, `In which town is ${street}${number ? ` ${number}` : ""}?`) : NONE);
  const road = street && !same(street, city) ? `${city}, ${street}` : city;
  return byAddress(number ? `${road} ${number}` : road, [...new Set(number ? [road, city] : [city])]);
}

async function findFilePlot(plot: FilePlot, { town, municipality }: FilePlace): Promise<Located<Both>> {
  const { number, precinctNumber, precinctName } = plot;
  const id = idOf(plot);
  const place = id && await placeById(id);
  if (place) return { places: [{ ...place, label: both(`działka ${number}, ${place.where.pl}`, `plot ${number}, ${place.where.en}`) }], area: null, problem: NONE };
  let last: Located<Both> | null = null;
  const tried = new Set<string>();
  // A digit read wrong must not lead to a plot of the same number in another part of the country.
  const cities = town || municipality ? [town, municipality].filter((city) => city !== null) : [null];
  // Cities number the precincts inside a name, as in "Dąbie 114", and there the reader gives the name and the number apart.
  const whole = precinctNumber && precinctName && !/\d$/.test(precinctName) ? `${precinctName} ${Number(precinctNumber)}` : null;
  const precincts = [whole, precinctNumber, precinctName].filter((name) => name !== null);
  for (const city of cities) for (const precinct of precincts.length ? precincts : [null]) {
    if ((!city && precinct !== precinctName) || (!precinct && (precinctNumber || precinctName)) || (!city && !precinct) || tried.has(`${city}|${precinct}`)) continue;
    tried.add(`${city}|${precinct}`);
    const found = await byPlot({ city, precinct, plot: number, street: null, number: null, onlyPlace: true }, true);
    const places = plot.unit ? found.places.filter((one) => one.id.startsWith(plot.unit!.slice(0, 6))) : found.places;
    if (places.length) return { ...found, places };
    last ??= found.places.length ? nothing(both(`Rejestr nie ma działki ${number} w tej gminie.`, `The register has no plot ${number} in this municipality.`), found.area) : found;
  }
  return last ?? byPlot({ city: null, precinct: null, plot: number, street: null, number: null, onlyPlace: true });
}

/** The plots that a document is about. Its address counts only when it names no plot, because it may be somebody's home. */
export async function findFromFile(place: FilePlace): Promise<Located<Both> & { missing: string[] }> {
  if (!place.plots.length) return { ...(place.street || place.building ? await findQuery({ city: place.town ?? place.municipality, street: place.street, number: place.building, precinct: null, plot: null, onlyPlace: true }) : nothing(NONE)), missing: [] };
  const found = await Promise.all(place.plots.map((plot) => findFilePlot(plot, place)));
  const places = found.flatMap((one) => one.places);
  return { places: places.filter(({ id }, at) => places.findIndex((other) => other.id === id) === at), area: found.find(({ area }) => area)?.area ?? null, problem: found.find((one) => !one.places.length)?.problem ?? NONE, missing: place.plots.filter((_, at) => !found[at]!.places.length).map(({ number }) => number) };
}

/** People write the street first, and the register wants the town first. */
function addressForms(words: string): string[] {
  const comma = words.split(/\s*,\s*/).filter((w) => w && !/^\d{2}-\d{3}$/.test(w)).map((w) => w.replace(/^\d{2}-\d{3}\s+/, ""));
  if (comma.length === 2) return [comma.join(", "), comma.toReversed().join(", ")];
  const [, road, city] = /^(.*\p{L}.*?\s\d+\p{L}?(?:\/\d+)?)\s+(\p{L}[\p{L}\s-]+)$/u.exec(words) ?? [];
  return road ? [`${city}, ${road}`] : [words];
}

const ENGLISH_START = /^(?:please\s+)?(?:(?:find|show|open)(?:\s+me)?\s+(?:(?:the|a|my)\s+)?(?:(?:plot|parcel|address)(?!\p{L}))?|(?:the\s+)?(?:plot|parcel|address)(?=\s*:|\s+(?:at|on|in)\s))\s*:?\s*(?:(?:at|on|in)\s+)?/iu;
const ENGLISH_PLOT = /^(?:(?:the\s+)?(?:plot|parcel)\s+)?(?:(?:no|number)\.?\s+)?(\d+(?:\/\d+)?)[\s,]+(?:in\s+)?(?:the\s+)?(?:precinct|district)\s+([^,]+?)(?:(?:,\s*|\s+in\s+)(\p{L}[^,]*))?$/iu;
const ENGLISH_PLOT_LAST = /^(?:(\p{L}[^,]*),\s*)?(?:precinct|district)\s+([^,]+?)[\s,]+(?:plot|parcel)\s+(?:(?:no|number)\.?\s+)?(\d+(?:\/\d+)?)$/iu;
/** "Plot 12, district Pogodno 5". The words in the register are Polish, but the words around them need not be. */
export function englishPlot(text: string): Pick<PlaceQuery, "city" | "precinct" | "plot"> | null {
  const words = text.replace(ENGLISH_START, "");
  const first = ENGLISH_PLOT.exec(words);
  if (first) return { city: first[3]?.trim() ?? null, precinct: first[2]!, plot: first[1]! };
  const last = ENGLISH_PLOT_LAST.exec(words);
  return last && { city: last[1]?.trim() ?? null, precinct: last[2]!, plot: last[3]! };
}
/** Leaves the address from an English sentence. "Street" marks which number is the one of the house, because "3 Maja" is a street. "St." before a name is a part of it, as in "St. Wyspiańskiego". */
const englishAddress = (text: string) => text
  .replace(ENGLISH_START, "")
  .replace(/(?<![\p{L}\d])(\d+\p{L}?(?:\/\d+)?)\s+((?:\d+\s+)?\p{L}[^,\d]*?)\s+(?:street|st\.?)(?!\p{L})(?=\s*(?:,|$|in\s))/iu, "$2 $1")
  .replace(/\s+(?:street|st\.)(?=\s*(?:,|\d|$|in\s))/iu, "")
  .replace(/\s+in\s+(?=\p{Lu})/u, ", ");

async function findTyped(text: string): Promise<Located<Both>> {
  const typed = text.trim().replace(/\s+/g, " ");
  const english = englishPlot(typed);
  if (english) return byPlot({ ...english, street: null, number: null, onlyPlace: true });
  const words = englishAddress(typed).replace(/(?<!\p{L})(?:ul|działka|dz)\.?\s+/giu, "");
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

export const locateExact = async (text: string): Promise<Located | null> => { const found = await findExact(text); return found && inScreenLanguage(found); };
export const locateQuery = async (query: PlaceQuery): Promise<Located> => inScreenLanguage(await findQuery(query));
/** What a person types in the search box, tried as an address and as a precinct with a number. */
export const locateTyped = async (text: string): Promise<Located> => inScreenLanguage(await findTyped(text));
