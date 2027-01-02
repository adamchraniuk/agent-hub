import type { Minimums, Worth } from "@/lib/skills";
import type { Build, Needs, Part } from "@/lib/types";

const g = (n: number) => ({ gaming: n, creator: n, office: n });

/** A small invented catalogue, so that changes of the real one do not break the tests. */
export const PARTS: Part[] = [
  { id: "cpu", kind: "cpu", name: "Procesor", price: 1000, socket: "AM5", cores: 8, maxPower: 120, graphics: true, ramTypes: ["DDR5"], coolerIncluded: false, grades: g(4) },
  { id: "cpu-cheap", kind: "cpu", name: "Procesor tani", price: 600, socket: "AM5", cores: 6, maxPower: 88, graphics: true, ramTypes: ["DDR5"], coolerIncluded: true, grades: g(3) },
  { id: "cpu-blind", kind: "cpu", name: "Procesor bez grafiki", price: 550, socket: "AM5", cores: 6, maxPower: 88, graphics: false, ramTypes: ["DDR5"], coolerIncluded: true, grades: g(3) },
  { id: "cpu-other", kind: "cpu", name: "Procesor na inne gniazdo", price: 500, socket: "LGA 1851", cores: 10, maxPower: 121, graphics: true, ramTypes: ["DDR5"], coolerIncluded: false, grades: g(3) },
  { id: "board", kind: "motherboard", name: "Płyta", price: 700, socket: "AM5", format: "ATX", ramType: "DDR5", ramSlots: 4, ramMax: 192, m2: 2, sata: 4, wifi: true, cpuPlugs: 2 },
  { id: "board-small", kind: "motherboard", name: "Płyta mała", price: 500, socket: "AM5", format: "Mini-ITX", ramType: "DDR5", ramSlots: 2, ramMax: 96, m2: 1, sata: 0, wifi: false, cpuPlugs: 1 },
  { id: "ram", kind: "ram", name: "Pamięć 32", price: 400, ramType: "DDR5", modules: 2, capacity: 32, speed: 6000 },
  { id: "ram-big", kind: "ram", name: "Pamięć 128", price: 1500, ramType: "DDR5", modules: 4, capacity: 128, speed: 5600 },
  { id: "ram-old", kind: "ram", name: "Pamięć DDR4", price: 200, ramType: "DDR4", modules: 2, capacity: 32, speed: 3200 },
  { id: "gpu", kind: "gpu", name: "Karta", price: 2500, memory: 16, length: 304, power: 220, plugs8: 2, plugs16: 0, quiet: true, grades: g(4) },
  { id: "gpu-long", kind: "gpu", name: "Karta długa", price: 4000, memory: 16, length: 340, power: 360, plugs8: 0, plugs16: 1, quiet: false, grades: g(5) },
  { id: "disk", kind: "storage", name: "Dysk M.2", price: 300, slot: "M.2", capacity: 1000 },
  { id: "disk-sata", kind: "storage", name: "Dysk SATA", price: 250, slot: "SATA", capacity: 2000 },
  { id: "psu", kind: "psu", name: "Zasilacz 750", price: 450, power: 750, format: "ATX", cpuPlugs: 2, plugs8: 4, plugs16: 1, quiet: true },
  { id: "psu-weak", kind: "psu", name: "Zasilacz 450", price: 200, power: 450, format: "ATX", cpuPlugs: 1, plugs8: 1, plugs16: 0, quiet: false },
  { id: "psu-8", kind: "psu", name: "Zasilacz bez 16-pin", price: 400, power: 850, format: "ATX", cpuPlugs: 2, plugs8: 4, plugs16: 0, quiet: true },
  { id: "case", kind: "case", name: "Obudowa", price: 350, boards: ["ATX", "Micro ATX", "Mini-ITX"], psus: ["ATX"], gpuLength: 315, coolerHeight: 165, small: false },
  { id: "case-small", kind: "case", name: "Obudowa mała", price: 450, boards: ["Mini-ITX"], psus: ["SFX"], gpuLength: 200, coolerHeight: 120, small: true },
  { id: "cooler", kind: "cooler", name: "Chłodzenie", price: 200, sockets: ["AM5", "LGA 1851"], height: 158, maxHeat: 220, quiet: true },
  { id: "cooler-low", kind: "cooler", name: "Chłodzenie niskie", price: 100, sockets: ["AM5"], height: 60, maxHeat: 95, quiet: false },
  { id: "cooler-old", kind: "cooler", name: "Chłodzenie stare", price: 80, sockets: ["AM4"], height: 170, maxHeat: 150, quiet: true },
];

const ids = { cpu: "cpu", motherboard: "board", ram: "ram", gpu: "gpu", storage: "disk", psu: "psu", case: "case", cooler: "cooler" };
export const build = (over: Partial<Record<keyof typeof ids, string | null>> = {}): Build =>
  Object.fromEntries(Object.entries({ ...ids, ...over }).flatMap(([kind, id]) => (id ? [[kind, { id, owned: false }]] : [])));

export const needs = (over: Partial<Needs> = {}): Needs => ({
  use: "gaming", budget: 7000, resolution: "1440p", quiet: false, small: false, wifi: false, ramGb: null, storageGb: null, wishes: "", ...over,
});
export const minimums: Minimums = { cpu: 3, gpu: { "1080p": 2, "1440p": 3, "4k": 4 }, ramGb: 16, storageGb: 1000 };
export const worth: Worth = { enough: { cpu: 5, gpu: { "1080p": 4, "1440p": 5, "4k": 5 }, ramGb: 64, storageGb: 2000 }, points: { cpu: 4, gpu: 10, ram: 5, storage: 3 }, cpuUpToCard: true };
