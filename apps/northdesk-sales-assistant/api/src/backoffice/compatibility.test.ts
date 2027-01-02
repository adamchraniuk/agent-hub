import { describe, expect, test } from "bun:test";
import type { DeviceKind } from "../../../shared/types.ts";
import { PRODUCTS, STOCK } from "../data.ts";
import { createCompatibility, type CartridgeHint, type CartridgeKind } from "./compatibility.ts";
import { DEVICES } from "./compatibilityData.ts";
import { codeKey, deviceKey, deviceKindIn, isDeviceWord, sizeCode } from "./devices.ts";
import { createMemoryInventory } from "./memory.ts";

const TODAY = "2026-12-17";
const catalogue = createMemoryInventory(PRODUCTS, STOCK).list();
const compatibility = createCompatibility(DEVICES);

function find(query: Parameters<typeof compatibility.find>[0], hint?: CartridgeHint) {
  return compatibility.find(query, { catalogue, today: TODAY, hint });
}

function scriptedHint(answer: { codes: string[] } | null | Error) {
  const calls: [string, CartridgeKind | undefined][] = [];
  const hint: CartridgeHint = async (device, kind) => {
    calls.push([device, kind]);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { hint, calls };
}

const skus = (result: { products: { sku: string }[] }) => result.products.map((item) => item.sku);

describe("device names", () => {
  test.each([
    ["Brother HL-L2350DW", "hll2350dw"],
    ["HL L2350 DW", "hll2350dw"],
    ["hl-l2350dw", "hll2350dw"],
    ["drukarka Brother HL-L2350DW", "hll2350dw"],
    ["urządzenie wielofunkcyjne brother DCP-L2530DW", "wielofunkcyjnedcpl2530dw"],
    ["HP LaserJet Pro M404dn", "m404dn"],
    ["hp m404dn", "m404dn"],
    ["Canon PIXMA TS3150", "ts3150"],
    ["Kyocera ECOSYS P2040dn", "p2040dn"],
    ["do Epsona L355", "l355"],
    ["brother", undefined],
    ["do brothera", undefined],
    ["drukarka laserowa", undefined],
    ["HP", undefined],
  ])("%p is %p", (text, key) => {
    expect(deviceKey(text)).toBe(key);
  });

  test("codes and device words", () => {
    expect(["TN-2420", "tn 2420", "TN2420"].map(codeKey)).toEqual(["TN2420", "TN2420", "TN2420"]);
    for (const word of ["brother", "brothera", "hp", "epson", "laserjet", "l3250", "m404dn", "mg2550s"]) {
      expect([word, isDeviceWord(word)]).toEqual([word, true]);
    }
    for (const word of ["a4", "c5", "70ml", "80g", "75mm", "toner", "czarny", "2420", "stempli"]) {
      expect([word, isDeviceWord(word)]).toEqual([word, false]);
    }
  });
});

describe("sizes and device kinds", () => {
  test.each([
    ["zszywki 24/6", "24/6"],
    ["24-6", "24/6"],
    ["24 / 6", "24/6"],
    ["zszywki nr 26/6", "26/6"],
    ["folia A4 80", "A4 80 mic"],
    ["folia do laminowania A4 125 mikronów", "A4 125 mic"],
    ["80 mic A4", "A4 80 mic"],
    ["papier A4", undefined],
    ["TN-2420", undefined],
    ["segregator 7,5 cm", undefined],
    ["2026-12-17", undefined],
    ["koperty C5", undefined],
  ])("%p is size %p", (text, size) => {
    expect(sizeCode(text)).toBe(size);
  });

  test.each([
    ["zszywacz", "stapler"],
    ["zszywki do zszywacza", "stapler"],
    ["folia do laminatora", "laminator"],
    ["bindownica", "binding_machine"],
    ["drukarka etykiet", "label_printer"],
    ["etykieciarka Brother", "label_printer"],
    ["drukarka laserowa", "printer"],
    ["Brother HL-L2350DW", "printer"],
    ["Leitz 5502", undefined],
  ] satisfies [string, DeviceKind | undefined][])("%p is about a %p", (text, kind) => {
    expect(deviceKindIn(text)).toBe(kind);
  });
});

describe("devices other than printers", () => {
  test("a stapler without a model is device_unknown, and the model is never asked", async () => {
    const { hint, calls } = scriptedHint({ codes: ["TN-2420"] });
    for (const query of [{ device: "zszywacz", kind: "staples" as const }, { device: "zszywacz Leitz 5502" }, { device: "laminator Fellowes Saturn 3i" }]) {
      const result = await find(query, hint);
      expect([query.device, result.status, result.products]).toEqual([query.device, "device_unknown", []]);
    }
    expect((await find({ device: "zszywacz" })).deviceKind).toBe("stapler");
    expect((await find({ device: "laminator Fellowes Saturn 3i" })).deviceKind).toBe("laminator");
    expect(calls).toEqual([]);
  });

  test("a size matches directly, as a cartridge code does", async () => {
    for (const query of [{ code: "24/6" }, { code: "24-6" }, { device: "zszywki 24/6" }]) {
      expect(await find(query)).toEqual({
        status: "matched",
        deviceKind: "stapler",
        source: "catalogue",
        cartridgeCodes: ["24/6"],
        notCarried: [],
        products: [expect.objectContaining({ sku: "DSK-STA-246", fitsDevice: { kind: "stapler", code: "24/6" } })],
      });
    }
    expect(await find({ code: "26/6" })).toMatchObject({ status: "no_product", deviceKind: "stapler", notCarried: ["26/6"] });
    expect(await find({ code: "folia A4 80" })).toMatchObject({ status: "matched", deviceKind: "laminator", products: [{ sku: "EQP-LMP-A4" }] });
    expect(await find({ code: "A4 125" })).toMatchObject({ status: "no_product", deviceKind: "laminator", notCarried: ["A4 125 mic"] });
  });

  test("Northdesk's own devices are found by SKU or catalogue name, with what they take and what is not carried", async () => {
    for (const device of ["DSK-STP-25", "Zszywacz do 25 kartek", "zszywacz do 25 kartek"]) {
      expect(await find({ device })).toMatchObject({
        status: "matched",
        deviceKind: "stapler",
        device: "Zszywacz do 25 kartek",
        cartridgeCodes: ["24/6", "26/6"],
        notCarried: ["26/6"],
        products: [{ sku: "DSK-STA-246" }],
      });
    }
    expect(await find({ device: "Laminator A4" })).toMatchObject({
      status: "matched",
      deviceKind: "laminator",
      cartridgeCodes: ["A4 80 mic", "A4 100 mic", "A4 125 mic"],
      notCarried: ["A4 100 mic", "A4 125 mic"],
      products: [{ sku: "EQP-LMP-A4" }],
    });
    expect(await find({ device: "EQP-BND-CMB" })).toMatchObject({ status: "no_product", deviceKind: "binding_machine", products: [] });
    expect(await find({ device: "Drukarka etykiet, termiczna" })).toMatchObject({
      status: "no_product",
      deviceKind: "label_printer",
      notCarried: ["etykiety termiczne w rolce"],
    });
  });
});

describe("the table", () => {
  test("has 52 printers of 5 brands and Northdesk's own 4 devices, and every cartridge Northdesk sells fits one of them", () => {
    expect(DEVICES).toHaveLength(56);
    expect(new Set(DEVICES.map((device) => device.brand))).toEqual(new Set(["Brother", "Canon", "Epson", "HP", "Kyocera", "Northdesk"]));
    const tableCodes = new Set(DEVICES.flatMap((device) => Object.values(device.cartridges).flat()).map(codeKey));
    const sold = PRODUCTS.filter((product) => product.cartridgeCode);
    expect(sold.map((product) => product.sku).sort()).toEqual(
      PRODUCTS.filter((product) => product.category === "Toner and ink").map((product) => product.sku).sort(),
    );
    expect(new Set(sold.map((product) => codeKey(product.cartridgeCode ?? ""))).size).toBe(sold.length);
    for (const product of sold) expect([product.sku, tableCodes.has(codeKey(product.cartridgeCode ?? ""))]).toEqual([product.sku, true]);
    const printers = DEVICES.filter((device) => !device.sku);
    expect(new Set(printers.map((device) => deviceKey(device.device))).size).toBe(printers.length);
  });
});

describe("matched from the table", () => {
  test("a device in the table gives its codes and the products that carry them, available first, as catalogue items", async () => {
    const { hint, calls } = scriptedHint({ codes: ["XX-1"] });
    const result = await find({ device: "drukarka brother hl l2350 dw" }, hint);

    expect(result).toMatchObject({
      status: "matched",
      device: "Brother HL-L2350DW",
      cartridgeCodes: ["TN-2410", "TN-2420", "DR-2400"],
      source: "catalogue",
    });
    expect(skus(result)).toEqual(["TON-DR-STD", "TON-LJ-BLK", "TON-LJ-BLX"]);
    expect(result.products[1]).toEqual({
      sku: "TON-LJ-BLK",
      name: "Laser toner cartridge, black, standard yield",
      namePl: "Toner laserowy, czarny, standardowa wydajność",
      category: "Toner and ink",
      unit: "piece",
      unitPl: "szt.",
      cartridgeCode: "TN-2410",
      cartridgeType: "compatible",
      fitsDevice: { kind: "printer", code: "TN-2410" },
      unitPrice: 189,
      unitPriceGross: 232.47,
      available: 10,
    });
    expect(calls).toEqual([]);
  });

  test("kind narrows it, and products that cannot be sold today come last", async () => {
    expect(skus(await find({ device: "Brother HL-L2350DW", kind: "toner" }))).toEqual(["TON-LJ-BLK", "TON-LJ-BLX"]);
    expect(await find({ device: "HL-L2350DW", kind: "drum" })).toMatchObject({ cartridgeCodes: ["DR-2400"], products: [{ sku: "TON-DR-STD" }] });
    const colour = await find({ device: "Brother HL-L3210CW", kind: "toner" });
    expect(colour.status).toBe("matched");
    expect(skus(colour)).toEqual(["TON-LJ-YEL", "TON-LJ-CYN", "TON-LJ-MAG"]);
    expect(colour.products.at(-1)?.available).toBe(0);
  });

  test("a cartridge code matches without a device, however it is written", async () => {
    for (const query of [{ code: "tn-2420" }, { code: "TN2420" }, { device: "TN2420" }, { device: "toner tn 2420" }]) {
      expect(await find(query)).toEqual({
        status: "matched",
        deviceKind: "printer",
        cartridgeCodes: ["TN-2420"],
        notCarried: [],
        source: "catalogue",
        products: [expect.objectContaining({ sku: "TON-LJ-BLX", cartridgeCode: "TN-2420" })],
      });
    }
  });
});

describe("codes the device takes that Northdesk does not sell", () => {
  test("a colour printer's black toner is named in notCarried, not hidden behind the colours", async () => {
    const result = await find({ device: "Brother HL-L3270CDW", kind: "toner" });
    expect(result.status).toBe("matched");
    expect(skus(result)).toEqual(["TON-LJ-YEL", "TON-LJ-CYN", "TON-LJ-MAG"]);
    expect(result.notCarried).toEqual(["TN-243BK", "TN-247BK", "TN-247C", "TN-247M", "TN-247Y"]);
    expect((await find({ device: "Brother HL-L2350DW" })).notCarried).toEqual([]);
    expect((await find({ device: "Brother HL-L3270CDW" })).notCarried).toContain("DR-243CL");
  });
});

describe("table coverage", () => {
  test("the other common models of each family are listed one by one", async () => {
    for (const [device, sku] of [
      ["Brother HL-L2370DN", "TON-LJ-BLX"],
      ["brother hl-l2375dw", "TON-LJ-BLX"],
      ["DCP-L2550DN", "TON-LJ-BLX"],
      ["MFC-L2730DW", "TON-LJ-BLX"],
      ["Brother DCP-L3510CDW", "TON-LJ-CYN"],
      ["Canon PIXMA TS3350", "INK-IJ-COL"],
      ["Canon MG2450", "INK-IJ-BLK"],
      ["Epson L210", "INK-BT-BLK"],
    ] as const) {
      const result = await find({ device });
      expect([device, result.status, skus(result).includes(sku)]).toEqual([device, "matched", true]);
    }
    for (const device of ["HP LaserJet Pro M404dw", "Kyocera ECOSYS M2540dn", "HP M15a"]) {
      expect([device, (await find({ device })).status]).toEqual([device, "no_product"]);
    }
  });

  test("a model of a known family that is not listed still goes to the hint, never to a family rule", async () => {
    const { hint, calls } = scriptedHint(null);
    expect((await find({ device: "Brother HL-L9999DW" }, hint)).status).toBe("device_unknown");
    expect(calls).toEqual([["Brother HL-L9999DW", undefined]]);
  });
});

describe("no_product and device_unknown without a model", () => {
  test("codes the table knows but Northdesk does not sell", async () => {
    expect(await find({ device: "HP LaserJet Pro M404dn" })).toEqual({
      status: "no_product",
      deviceKind: "printer",
      device: "HP LaserJet Pro M404dn",
      cartridgeCodes: ["CF259A", "CF259X"],
      notCarried: ["CF259A", "CF259X"],
      source: "catalogue",
      products: [],
    });
    expect(await find({ code: "cf259a" })).toMatchObject({ status: "no_product", cartridgeCodes: ["CF259A"], products: [] });
    expect(await find({ device: "Brother HL-L3210CW", kind: "drum" })).toMatchObject({ status: "no_product", cartridgeCodes: ["DR-243CL"] });
    expect(await find({ device: "Kyocera ECOSYS P2040dn", kind: "drum" })).toMatchObject({ status: "no_product", cartridgeCodes: [] });
    expect(await find({ code: "ZZ-9" })).toEqual({ status: "no_product", cartridgeCodes: ["ZZ-9"], notCarried: ["ZZ-9"], products: [] });
  });

  test("a brand alone is no device: the model is never asked", async () => {
    const { hint, calls } = scriptedHint({ codes: ["TN-2420"] });
    for (const device of ["brother", "do brothera", "drukarka HP", "drukarka laserowa"]) {
      expect(await find({ device }, hint)).toEqual({ status: "device_unknown",
        deviceKind: "printer", device, cartridgeCodes: [], notCarried: [], products: [] });
    }
    expect(calls).toEqual([]);
  });

  test("an unknown model without a hint is device_unknown", async () => {
    expect(await find({ device: "Brother HL-L9999DW" })).toEqual({
      status: "device_unknown",
        deviceKind: "printer",
      device: "Brother HL-L9999DW",
      cartridgeCodes: [],
      notCarried: [],
      products: [],
    });
  });
});

describe("the model hint, for a device the table does not know", () => {
  test("a code Northdesk sells is suggested, marked as a model hint", async () => {
    const { hint, calls } = scriptedHint({ codes: ["tn2420", "XYZ-1"] });
    expect(await find({ device: "Brother HL-L9999DW", kind: "toner" }, hint)).toEqual({
      status: "suggested",
      deviceKind: "printer",
      device: "Brother HL-L9999DW",
      cartridgeCodes: ["TN-2420"],
      notCarried: ["XYZ-1"],
      source: "model_hint",
      products: [expect.objectContaining({ sku: "TON-LJ-BLX" })],
    });
    expect(calls).toEqual([["Brother HL-L9999DW", "toner"]]);
  });

  test("only products whose code the hint named, of the kind asked for", async () => {
    const { hint } = scriptedHint({ codes: ["DR-2400", "TN-2420"] });
    expect(skus(await find({ device: "Brother MFC-L9998DW" }, hint))).toEqual(["TON-DR-STD", "TON-LJ-BLX"]);
    expect(skus(await find({ device: "Brother MFC-L9998DW", kind: "toner" }, hint))).toEqual(["TON-LJ-BLX"]);
  });

  test("a code Northdesk does not sell is no_product with that code", async () => {
    const { hint } = scriptedHint({ codes: ["TN-3480"] });
    expect(await find({ device: "Brother HL-L5100DN" }, hint)).toEqual({
      status: "no_product",
      deviceKind: "printer",
      device: "Brother HL-L5100DN",
      cartridgeCodes: ["TN-3480"],
      notCarried: ["TN-3480"],
      source: "model_hint",
      products: [],
    });
  });

  test("no answer, an empty answer, junk or a failure is device_unknown", async () => {
    for (const answer of [null, { codes: [] }, { codes: ["", "x", "A".repeat(40)] }, new Error("timeout")]) {
      const { hint, calls } = scriptedHint(answer);
      expect(await find({ device: "Samsung Xpress M2026" }, hint)).toEqual({
        status: "device_unknown",
        deviceKind: "printer",
        device: "Samsung Xpress M2026",
        cartridgeCodes: [],
        notCarried: [],
        products: [],
      });
      expect(calls).toHaveLength(1);
    }
  });
});

test("a code of another device does not hide the printer that was named", async () => {
  const printer = await find({ device: "Brother HL-L2350DW", kind: "toner" });
  expect(printer.products.length).toBeGreaterThan(0);
  const other = await find({ device: "Brother HL-L2350DW", code: "CF259A", kind: "toner" });
  expect(other).toEqual({ ...printer, codeOfAnotherDevice: "CF259A" });

  const right = await find({ device: "Brother HL-L2350DW", code: "TN-2420" });
  expect(right.cartridgeCodes).toEqual(["TN-2420"]);
  expect(right.codeOfAnotherDevice).toBeUndefined();
  expect(await find({ device: "drukarka, której nie znamy XQ9", code: "TN-2420" })).toEqual(await find({ code: "TN-2420" }));
});
