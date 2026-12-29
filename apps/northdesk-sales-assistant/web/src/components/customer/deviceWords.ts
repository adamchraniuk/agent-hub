import { type Both, inSpoken, say } from "language";
import type { CatalogueItem, DeviceKind } from "../../../../shared/types.ts";

export type DeviceWords = {
  /** Card title: "Zgodność wkładu". */
  title: string;
  /** The consumable as the subject of "pasuje"/"pasują": "wkład", "zszywki". */
  nominative: string;
  plural: boolean;
  /** After "używa": "wkładu", "zszywek". */
  genitive: string;
  /** Sentence start before "… nie mamy w ofercie", for one code and for several. */
  missingOne: string;
  missingMany: string;
  /** After "Aby dobrać": "wkład", "folię". */
  accusative: string;
  /** After "prosimy o model": "drukarki", "zszywacza". */
  deviceGenitive: string;
  /** What to read off the current consumable, after "albo" / "Proszę podać". */
  askCode: string;
  /** After "prosimy sprawdzić". */
  check: string;
  /** After "pasuje do:", plural device name. */
  devicesPlural: string;
};

const WORDS: Record<DeviceKind, Both<DeviceWords>> = {
  printer: {
    pl: {
      title: "Zgodność wkładu",
      nominative: "wkład",
      plural: false,
      genitive: "wkładu",
      missingOne: "Wkładu",
      missingMany: "Wkładów",
      accusative: "wkład",
      deviceGenitive: "drukarki",
      askCode: "kod z obecnego tonera/tuszu",
      check: "oznaczenie na obecnym wkładzie",
      devicesPlural: "drukarki",
    },
    en: {
      title: "Cartridge compatibility",
      nominative: "cartridge",
      plural: false,
      genitive: "cartridge",
      missingOne: "cartridge",
      missingMany: "cartridges",
      accusative: "cartridge",
      deviceGenitive: "printer",
      askCode: "the code on your toner or ink",
      check: "the code on your cartridge",
      devicesPlural: "printers",
    },
  },
  stapler: {
    pl: {
      title: "Zgodność zszywek",
      nominative: "zszywki",
      plural: true,
      genitive: "zszywek",
      missingOne: "Zszywek",
      missingMany: "Zszywek",
      accusative: "zszywki",
      deviceGenitive: "zszywacza",
      askCode: "rozmiar zszywek, np. 24/6, zwykle podany na zszywaczu",
      check: "rozmiar zszywek podany na zszywaczu lub na opakowaniu obecnych zszywek",
      devicesPlural: "zszywacze",
    },
    en: {
      title: "Staple compatibility",
      nominative: "staples",
      plural: true,
      genitive: "staples",
      missingOne: "staples",
      missingMany: "staples",
      accusative: "staples",
      deviceGenitive: "stapler",
      askCode: "the staple size, for example 24/6, usually shown on the stapler",
      check: "the staple size on the stapler or on the box of your staples",
      devicesPlural: "staplers",
    },
  },
  laminator: {
    pl: {
      title: "Zgodność folii",
      nominative: "folia",
      plural: false,
      genitive: "folii",
      missingOne: "Folii",
      missingMany: "Folii",
      accusative: "folię",
      deviceGenitive: "laminatora",
      askCode: "format i grubość folii",
      check: "format i grubość folii podane na opakowaniu lub w instrukcji laminatora",
      devicesPlural: "laminatory",
    },
    en: {
      title: "Pouch compatibility",
      nominative: "pouches",
      plural: true,
      genitive: "pouches",
      missingOne: "pouches",
      missingMany: "pouches",
      accusative: "pouches",
      deviceGenitive: "laminator",
      askCode: "the size and thickness of the pouches",
      check: "the size and thickness of the pouches on the box or in the laminator manual",
      devicesPlural: "laminators",
    },
  },
  binding_machine: {
    pl: {
      title: "Zgodność grzbietów",
      nominative: "grzbiety",
      plural: true,
      genitive: "grzbietów",
      missingOne: "Grzbietów",
      missingMany: "Grzbietów",
      accusative: "grzbiety",
      deviceGenitive: "bindownicy",
      askCode: "rodzaj i średnicę obecnych grzbietów",
      check: "rodzaj i średnicę obecnych grzbietów",
      devicesPlural: "bindownice",
    },
    en: {
      title: "Comb compatibility",
      nominative: "combs",
      plural: true,
      genitive: "combs",
      missingOne: "combs",
      missingMany: "combs",
      accusative: "combs",
      deviceGenitive: "binding machine",
      askCode: "the type and diameter of your combs",
      check: "the type and diameter of your combs",
      devicesPlural: "binding machines",
    },
  },
  label_printer: {
    pl: {
      title: "Zgodność etykiet",
      nominative: "etykiety",
      plural: true,
      genitive: "etykiet",
      missingOne: "Etykiet",
      missingMany: "Etykiet",
      accusative: "etykiety",
      deviceGenitive: "drukarki etykiet",
      askCode: "kod z opakowania obecnych etykiet",
      check: "oznaczenie na opakowaniu obecnych etykiet",
      devicesPlural: "drukarki etykiet",
    },
    en: {
      title: "Label compatibility",
      nominative: "labels",
      plural: true,
      genitive: "labels",
      missingOne: "labels",
      missingMany: "labels",
      accusative: "labels",
      deviceGenitive: "label printer",
      askCode: "the code on the box of your labels",
      check: "the code on the box of your labels",
      devicesPlural: "label printers",
    },
  },
};

const GENERIC: Both<DeviceWords> = {
  pl: {
    title: "Zgodność z urządzeniem",
    nominative: "produkt",
    plural: false,
    genitive: "produktu",
    missingOne: "Produktu",
    missingMany: "Produktów",
    accusative: "produkt",
    deviceGenitive: "urządzenia",
    askCode: "kod lub rozmiar z obecnego produktu albo jego opakowania",
    check: "oznaczenie na obecnym produkcie lub jego opakowaniu",
    devicesPlural: "urządzenia",
  },
  en: {
    title: "Device compatibility",
    nominative: "product",
    plural: false,
    genitive: "product",
    missingOne: "product",
    missingMany: "products",
    accusative: "product",
    deviceGenitive: "device",
    askCode: "the code or size on your product or its box",
    check: "the code on your product or its box",
    devicesPlural: "devices",
  },
};

export function deviceWords(kind: DeviceKind | undefined): DeviceWords {
  return inSpoken((kind && WORDS[kind]) || GENERIC);
}

/** The one device kind shared by all given products, if there is exactly one. */
export function commonDeviceKind(items: (CatalogueItem | undefined)[]): DeviceKind | undefined {
  const kinds = new Set(items.flatMap((item) => (item?.fitsDevice ? [item.fitsDevice.kind] : [])));
  return kinds.size === 1 ? [...kinds][0] : undefined;
}

/** "pasuje do: zszywacze 24/6"; undefined for cartridges, whose code is already shown as "kod wkładu". */
export function fitsLabel(item: CatalogueItem): string | undefined {
  const fits = item.fitsDevice;
  if (!fits || (fits.kind === "printer" && item.cartridgeCode)) return undefined;
  return `${say("pasuje do:", "fits:")} ${deviceWords(fits.kind).devicesPlural} ${fits.code}`;
}
