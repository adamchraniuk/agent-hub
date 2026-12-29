import { fold } from "./catalogueText.ts";

import type { DeviceKind } from "../../../shared/types.ts";

export type CartridgeKind = "toner" | "ink" | "drum";
export type ConsumableKind = CartridgeKind | "staples" | "pouches" | "binding_combs" | "labels";

export const CONSUMABLE_KINDS: ConsumableKind[] = ["toner", "ink", "drum", "staples", "pouches", "binding_combs", "labels"];

export const DEVICE_OF: Record<ConsumableKind, DeviceKind> = {
  toner: "printer",
  ink: "printer",
  drum: "printer",
  staples: "stapler",
  pouches: "laminator",
  binding_combs: "binding_machine",
  labels: "label_printer",
};

/**
 * One device and the consumable codes it takes, per kind. `deviceKind` is "printer" when absent. `sku` marks
 * a device Northdesk sells itself; it is found by that SKU or its catalogue name, not by a model number.
 */
export type DeviceEntry = {
  brand: string;
  device: string;
  deviceKind?: DeviceKind;
  sku?: string;
  cartridges: Partial<Record<ConsumableKind, string[]>>;
};

export function deviceKindOf(entry: DeviceEntry): DeviceKind {
  return entry.deviceKind ?? "printer";
}

const BRANDS = [
  "brother", "canon", "epson", "kyocer", "samsung", "lexmark", "xerox", "ricoh", "konica", "minolt", "sharp",
  "pantum", "panasonic", "olivetti", "utax", "triumph", "toshib",
];
const SHORT_BRANDS = new Set(["hp", "oki", "dell"]);
// Product lines say which family, never which model, so "HP LaserJet Pro M404dn" and "HP M404dn" are one device.
const LINES = [
  "laserjet", "deskjet", "officejet", "envy", "pixma", "ecotank", "ecosys", "workforce", "sensys", "imageclass",
  "taskalfa", "workcentre", "versalink", "phaser", "mfp", "pro", "color", "colour",
];
const SURROUNDING_STEMS = [
  "drukar", "urzadzen", "printer", "model", "kopiark", "copier", "photocop", "maszyn", "laserow", "atrament", "toner", "tusz", "bebe",
  "bebn", "wklad", "kartrid", "cartrid", "zszyw", "stapler", "laminat", "laminark", "foli", "bindown", "grzbiet", "staple", "pouch",
  "etykie",
];

// Words that say which kind of device a request is about when no model is given.
const KIND_WORDS: [DeviceKind, RegExp][] = [
  ["label_printer", /\b(etykieciark\w*|drukark\w* etykiet\w*|label printer)/],
  ["stapler", /\b(zszywacz\w*|zszywk\w*|stapler\w*|staples?)\b/],
  ["laminator", /\b(laminator\w*|laminark\w*|laminowani\w*|laminating)/],
  ["binding_machine", /\b(bindownic\w*|bindowani\w*|grzbiet\w*|binding)/],
  ["printer", /\b(drukark\w*|printer\w*|kopiark\w*|(photo)?copier\w*|toner\w*|tusz\w*|beben\w*|bebn\w*|kartridz\w*|cartridge\w*)/],
];

/** The kind of device a text is about ("zszywacz", "folia do laminatora", "drukarka Brother"), if it says. */
export function deviceKindIn(text: string): DeviceKind | undefined {
  const folded = fold(text);
  const named = KIND_WORDS.find(([, pattern]) => pattern.test(folded))?.[0];
  return named ?? (words(text).some(isBrand) ? "printer" : undefined);
}

const STAPLE_SIZE = /(?<![0-9-])(2[1-6])\s*[/\\-]\s*(\d{1,2})(?![0-9-])/;
const POUCH_SIZE = [
  /(?<![a-z0-9])a([3-6])(?![0-9])[^0-9]{0,12}?(\d{2,3})(?![0-9])/,
  /(?<![0-9])(\d{2,3})\s*(?:mic|mikron\w*|µm|um)(?![a-z])[^0-9]{0,12}?(?<![a-z0-9])a([3-6])(?![0-9])/,
];

/** A staple or pouch size written as customers write it, in the table's form: "24-6" is "24/6", "folia a4 80 mikronów" is "A4 80 mic". */
export function sizeCode(text: string): string | undefined {
  const folded = fold(text);
  const staple = STAPLE_SIZE.exec(folded);
  if (staple) return `${staple[1]}/${staple[2]}`;
  const [forward, backward] = POUCH_SIZE;
  const ahead = forward?.exec(folded);
  if (ahead && Number(ahead[2]) >= 50 && Number(ahead[2]) <= 250) return `A${ahead[1]} ${ahead[2]} mic`;
  const behind = backward?.exec(folded);
  if (behind && Number(behind[1]) >= 50 && Number(behind[1]) <= 250) return `A${behind[2]} ${behind[1]} mic`;
  return undefined;
}
const SURROUNDING_WORDS = new Set(
  "laser inkjet ink drum series seria serii moja moje mojej nasza nasze naszej do dla the for my our we have with this that mam mamy".split(" "),
);

function words(text: string): string[] {
  return fold(text).split(/[^a-z0-9]+/).filter(Boolean);
}

export function isBrand(word: string): boolean {
  return SHORT_BRANDS.has(word) || BRANDS.some((brand) => word.startsWith(brand));
}

/** "l3250", "m404dn", "mg2550s": letters then at least two digits; formats such as "a4" and sizes such as "70ml" are not. */
export function isModelLike(word: string): boolean {
  return /^[a-z]{1,4}\d{2,5}[a-z]{0,4}$/.test(word) && !/^\d+(g|mm|ml|um|m)$/.test(word);
}

/** A word that names a printer maker, line or model, so a search for a consumable with it is about compatibility. */
export function isDeviceWord(word: string): boolean {
  return isBrand(word) || LINES.includes(word) || isModelLike(word);
}

/**
 * The model part of a device name, case, spaces and hyphens removed, without brand, product line and
 * words such as "drukarka": "Brother HL-L2350DW", "drukarka hl l2350 dw" and "HL-L2350DW" are all
 * "hll2350dw". Undefined when nothing with a digit is left, because a brand or a kind of printer alone is no model.
 */
export function deviceKey(text: string): string | undefined {
  const kept = words(text).filter(
    (word) =>
      !isBrand(word) &&
      !LINES.includes(word) &&
      !SURROUNDING_WORDS.has(word) &&
      !SURROUNDING_STEMS.some((stem) => word.startsWith(stem)),
  );
  const key = kept.join("");
  return /\d/.test(key) ? key : undefined;
}

/** "TN-2420", "tn 2420" and "TN2420" are one code; so are "24/6" and "24-6", and "A4 80 mic" and "folia A4 80". */
export function codeKey(code: string): string {
  return (sizeCode(code) ?? code).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** The table brand a query word names, inflected or not ("brothera", "kyocery"); "hp" must be exact. */
export function brandNamed(word: string, brands: string[]): string | undefined {
  return brands.find((brand) => {
    const folded = fold(brand);
    return folded.length > 4 ? word.startsWith(folded.slice(0, -1)) : word === folded;
  });
}

/** Devices whose model appears in the query as one to three neighbouring words ("hl l2350 dw", "hl-l2350dw"). */
export function devicesNamed(text: string, devices: DeviceEntry[]): DeviceEntry[] {
  const parts = words(text);
  const windows = new Set<string>();
  for (let start = 0; start < parts.length; start += 1) {
    for (let end = start + 1; end <= Math.min(parts.length, start + 3); end += 1) windows.add(parts.slice(start, end).join(""));
  }
  return devices.filter((entry) => {
    if (entry.sku) return false;
    const key = deviceKey(entry.device);
    return key !== undefined && windows.has(key);
  });
}
