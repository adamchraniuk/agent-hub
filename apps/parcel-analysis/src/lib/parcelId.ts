const SHAPE = String.raw`\d{6}_\d\.\d{4}\.(?:AR_\d+\.)?\d+(?:\/\d+)?`;
export const PARCEL_ID = new RegExp(`^${SHAPE}$`);
export const PARCEL_IN_TEXT = new RegExp(String.raw`(?<![\d.])${SHAPE}`);
/** The only city whose own services give zones, building lines and land use. */
export const inBialystok = (id: string) => id.startsWith("206101_1.");
