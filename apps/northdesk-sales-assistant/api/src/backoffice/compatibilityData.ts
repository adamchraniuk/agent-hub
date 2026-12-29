import compatibilityJson from "../../../data/compatibility.json";
import type { DeviceEntry } from "./devices.ts";

/** Illustrative device-to-cartridge pairs written by scripts/generate-data.ts. */
export const DEVICES = compatibilityJson as DeviceEntry[];
