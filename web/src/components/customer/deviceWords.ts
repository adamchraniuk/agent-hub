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

const WORDS: Record<DeviceKind, DeviceWords> = {
  printer: {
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
  stapler: {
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
  laminator: {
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
  binding_machine: {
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
  label_printer: {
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
};

const GENERIC: DeviceWords = {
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
};

export function deviceWords(kind: DeviceKind | undefined): DeviceWords {
  return (kind && WORDS[kind]) || GENERIC;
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
  return `pasuje do: ${deviceWords(fits.kind).devicesPlural} ${fits.code}`;
}
