import { type Build, type Fixed, type Kind, KINDS, type MyPrices, type Part, type PartOf, type Parts, type Slot } from "./types";

export const isOwned = (slot: Slot | undefined): boolean => !!slot && ("unlisted" in slot || slot.owned);

const UNKNOWN: { [K in Kind]: Omit<PartOf<K>, "id" | "name" | "price"> } = {
  cpu: { kind: "cpu", socket: null, cores: null, maxPower: null, graphics: null, ramTypes: null, coolerIncluded: null, grades: null },
  motherboard: { kind: "motherboard", socket: null, format: null, ramType: null, ramSlots: null, ramMax: null, m2: null, sata: null, wifi: null, cpuPlugs: null },
  ram: { kind: "ram", ramType: null, modules: null, capacity: null, speed: null },
  gpu: { kind: "gpu", memory: null, length: null, power: null, plugs8: null, plugs16: null, quiet: null, grades: null },
  storage: { kind: "storage", slot: null, capacity: null },
  psu: { kind: "psu", power: null, format: null, cpuPlugs: null, plugs8: null, plugs16: null, quiet: null },
  case: { kind: "case", boards: null, psus: null, gpuLength: null, coolerHeight: null, small: null },
  cooler: { kind: "cooler", sockets: null, height: null, maxHeat: null, quiet: null },
};

export const fixedBuild = (fixed: Fixed): Build => Object.fromEntries(Object.entries(fixed).filter(([, slot]) => slot)) as Build;

export function partOf(catalog: Part[], kind: Kind, slot: Slot | undefined): Part | undefined {
  if (!slot) return undefined;
  if ("unlisted" in slot) return { ...UNKNOWN[kind], id: "unlisted", name: slot.unlisted, price: null } as Part;
  return catalog.find((p) => p.id === slot.id && p.kind === kind);
}

export const partsOf = (catalog: Part[], build: Build): Parts =>
  Object.fromEntries(KINDS.flatMap((kind) => {
    const part = partOf(catalog, kind, build[kind]);
    return part ? [[kind, part]] : [];
  })) as Parts;

/** Only what still has to be bought. Null when a price is missing. */
export function cost(catalog: Part[], build: Build): number | null {
  let sum = 0;
  for (const kind of KINDS) {
    const slot = build[kind];
    if (!slot || isOwned(slot)) continue;
    const price = partOf(catalog, kind, slot)?.price;
    if (price == null) return null;
    sum += price;
  }
  return Math.round(sum * 100) / 100;
}

export const withMyPrices = (catalog: Part[], mine: MyPrices): Part[] =>
  catalog.map((p) => (Object.hasOwn(mine, p.id) ? { ...p, price: mine[p.id]! } : p));
