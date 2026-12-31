const SHAPE = String.raw`\d{6}_\d\.\d{4}\.(?:AR_\d+\.)?\d+(?:\/\d+)?`;
export const PARCEL_ID = new RegExp(`^${SHAPE}$`);
export const PARCEL_IN_TEXT = new RegExp(String.raw`(?<![\d.])${SHAPE}`);
const EACH = new RegExp(PARCEL_IN_TEXT, "g");
export const parcelsIn = (text: string): string[] => [...new Set(text.match(EACH))];
const LIST = new RegExp(String.raw`(?<![\d.])${SHAPE}(?:\s*(?:,|\+|&|i|oraz|and)\s*${SHAPE})*`, "g");
export const withoutParcels = (text: string) => text.replace(LIST, "");
/** The unit, the precinct and the sheet, which a bare number of a plot leaves out. */
export const precinctOf = (id: string) => id.slice(0, id.lastIndexOf("."));
/** The only city whose own services give zones, building lines and land use. */
export const inBialystok = (id: string) => id.startsWith("206101_1.");
/** Short numbers, as people say them. With the precinct when the plots are in several. */
export function plotNumbers(ids: string[]): string[] {
  const parts = ids.map((id) => id.split("."));
  const several = new Set(parts.map(([unit, precinct]) => `${unit}.${precinct}`)).size > 1;
  return parts.map((p) => (several ? p.slice(1).join(".") : p.at(-1)!));
}
