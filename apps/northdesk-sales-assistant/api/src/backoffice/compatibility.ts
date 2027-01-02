import type { CompatibilityResult, DeviceKind, StockItem } from "../../../shared/types.ts";
import { fold } from "./catalogueText.ts";
import { toCatalogueItem } from "./catalogue.ts";
import {
  codeKey,
  CONSUMABLE_KINDS,
  DEVICE_OF,
  deviceKey,
  deviceKindIn,
  deviceKindOf,
  sizeCode,
  type CartridgeKind,
  type ConsumableKind,
  type DeviceEntry,
} from "./devices.ts";

export type { CartridgeKind, ConsumableKind, DeviceEntry } from "./devices.ts";

/** Asks a language model which cartridge codes a printer takes; null when it does not know or does not answer. */
export type CartridgeHint = (device: string, kind?: CartridgeKind) => Promise<{ codes: string[] } | null>;

export type CompatibilityQuery = { device?: string; code?: string; kind?: ConsumableKind };

// A model answer is a hint about one device; more codes than this is not an answer about one device.
const MAX_HINT_CODES = 8;
const MAX_CODE_LENGTH = 20;
const CARTRIDGE_KINDS = new Set<ConsumableKind>(["toner", "ink", "drum"]);

export type Compatibility = {
  find(query: CompatibilityQuery, context: { catalogue: StockItem[]; today: string; hint?: CartridgeHint }): Promise<CompatibilityResult>;
  /** The device entry for a device Northdesk sells, by its SKU. */
  ownDevice(sku: string): DeviceEntry | undefined;
  /** The consumable kind a code belongs to in the table, e.g. "staples" for 24/6. */
  kindOfCode(code: string): ConsumableKind | undefined;
};

export function createCompatibility(devices: DeviceEntry[]): Compatibility {
  const byKey = new Map<string, DeviceEntry[]>();
  const own = new Map<string, DeviceEntry>();
  const kindOfCode = new Map<string, ConsumableKind>();
  const displayCode = new Map<string, string>();
  for (const entry of devices) {
    if (entry.sku) {
      for (const name of [entry.sku, entry.device]) own.set(fold(name).trim(), entry);
    } else {
      const key = deviceKey(entry.device);
      if (!key) throw new Error(`No model in device name ${entry.device}`);
      byKey.set(key, [...(byKey.get(key) ?? []), entry]);
    }
    for (const kind of CONSUMABLE_KINDS) {
      for (const code of entry.cartridges[kind] ?? []) {
        kindOfCode.set(codeKey(code), kind);
        displayCode.set(codeKey(code), code);
      }
    }
  }

  function codesOf(entry: DeviceEntry, kind?: ConsumableKind): string[] {
    return (kind ? [kind] : CONSUMABLE_KINDS).flatMap((each) => entry.cartridges[each] ?? []);
  }

  function display(code: string): string {
    return displayCode.get(codeKey(code)) ?? sizeCode(code) ?? code.trim().toUpperCase();
  }

  // Our own devices are found by SKU or by their exact catalogue name ("Laminator A4"), never by a model
  // number: "a laminator A4" from another maker may take other pouches.
  function ownNamed(text: string): DeviceEntry | undefined {
    const folded = fold(text).trim();
    return own.get(folded) ?? [...own.values()].find((entry) => entry.sku && folded.includes(fold(entry.sku)));
  }

  return {
    ownDevice: (sku) => own.get(fold(sku).trim()),
    kindOfCode: (code) => kindOfCode.get(codeKey(code)),
    async find({ device, code: givenCode, kind }, { catalogue, today, hint }) {
      const fitting = catalogue.filter((item) => item.fitsDevice !== undefined);
      const fitsKey = (item: StockItem) => codeKey(item.fitsDevice?.code ?? "");
      const isCode = (text: string) => kindOfCode.has(codeKey(text)) || fitting.some((item) => fitsKey(item) === codeKey(text));

      function productsFor(codes: string[]) {
        const keys = new Set(codes.map(codeKey));
        return fitting
          .filter((item) => keys.has(fitsKey(item)))
          .filter((item) => !kind || kindOfCode.get(fitsKey(item)) === kind)
          .sort((a, b) => Number(b.available > 0) - Number(a.available > 0) || a.sku.localeCompare(b.sku))
          .map((item) => toCatalogueItem(item, today));
      }

      const sold = (code: string) => fitting.some((item) => fitsKey(item) === codeKey(code));
      const notCarried = (codes: string[]) => codes.filter((each) => !sold(each)).map(display);
      const asked = device?.trim() ?? "";
      const askedKind: DeviceKind | undefined = (kind && DEVICE_OF[kind]) ?? deviceKindIn(asked);
      const unknown = (deviceKind = askedKind): CompatibilityResult => ({
        status: "device_unknown",
        ...(deviceKind && { deviceKind }),
        device: asked,
        cartridgeCodes: [],
        notCarried: [],
        products: [],
      });

      function answer(
        codes: string[],
        found: Pick<CompatibilityResult, "device" | "source" | "deviceKind" | "codeOfAnotherDevice">,
        status: "matched" | "suggested",
      ): CompatibilityResult {
        const products = productsFor(codes);
        return {
          status: products.length ? status : "no_product",
          ...found,
          cartridgeCodes: codes.map(display),
          notCarried: notCarried(codes),
          products,
        };
      }

      const key = deviceKey(asked);
      const ownDevice = asked ? ownNamed(asked) : undefined;
      const table = ownDevice ? [ownDevice] : ((key && byKey.get(key)) || []);
      const codeOfAnotherDevice = givenCode && table.length && !table.some((entry) => codesOf(entry).some((each) => codeKey(each) === codeKey(givenCode)))
        ? display(givenCode)
        : undefined;
      const other = codeOfAnotherDevice && { codeOfAnotherDevice };
      const code = codeOfAnotherDevice ? undefined : givenCode ?? [key, asked].find((text) => text && isCode(text)) ?? sizeCode(asked);
      if (code) {
        const codeKind = kindOfCode.get(codeKey(code));
        const deviceKind = (codeKind && DEVICE_OF[codeKind]) ?? askedKind;
        return answer([code], { ...(deviceKind && { deviceKind }), ...(isCode(code) && { source: "catalogue" as const }) }, "matched");
      }

      if (ownDevice) {
        return answer(codesOf(ownDevice, kind), { deviceKind: deviceKindOf(ownDevice), device: ownDevice.device, source: "catalogue", ...other }, "matched");
      }

      if (!key) return unknown();

      if (table.length) {
        const [first] = table;
        const codes = [...new Set(table.flatMap((entry) => codesOf(entry, kind)))];
        return answer(
          codes,
          { deviceKind: first ? deviceKindOf(first) : "printer", device: table.length === 1 && first ? first.device : asked, source: "catalogue", ...other },
          "matched",
        );
      }

      // The model is asked only about printers: a cartridge code is printed on every cartridge and widely
      // listed, while a staple or pouch size is printed on the device or the box, which is the safer source.
      if ((askedKind && askedKind !== "printer") || (kind && !CARTRIDGE_KINDS.has(kind))) return unknown();
      const hinted = hint ? await hint(asked, kind as CartridgeKind | undefined).catch(() => null) : null;
      const codes = [
        ...new Set(
          (hinted?.codes ?? [])
            .filter((each) => typeof each === "string" && codeKey(each).length >= 3 && each.length <= MAX_CODE_LENGTH)
            .map(display),
        ),
      ].slice(0, MAX_HINT_CODES);
      if (!codes.length) return unknown();
      const result = answer(codes, { deviceKind: "printer", device: asked, source: "model_hint" }, "suggested");
      if (result.status === "no_product") return result;
      // Only the codes that found a product are the suggestion; the rest of the model's answer is in notCarried.
      const hits = codes.filter((each) => result.products.some((item) => codeKey(item.fitsDevice?.code ?? "") === codeKey(each)));
      return { ...result, cartridgeCodes: hits };
    },
  };
}
