import { cost, isOwned, partsOf } from "./catalog";
import type { Minimums } from "./skills";
import { type Build, type Kind, KIND_NAMES, KINDS, type Needs, type Part } from "./types";

export type Status = "pass" | "fail" | "verify";
export interface Result {
  id: string;
  title: string;
  status: Status;
  detail: string;
  kinds: Kind[];
}

/** Agreed margin: 75 W for everything besides the processor and the card, and 30% on top. */
export const REST_WATTS = 75;
export const POWER_MARGIN = 1.3;

/** The makers do not state the height of a boxed cooler. We assume that it is under 100 mm, so only a lower case needs a check. */
const BOXED_COOLER_MAX = 100;

export const NOT_CHECKED = [
  "wersja BIOS-u potrzebna dla procesora", "zgodność konkretnego zestawu pamięci z płytą", "wysokość pamięci pod chłodzeniem",
  "grubość karty, długość zasilacza i miejsce na kable w obudowie", "przepływ powietrza i rzeczywisty hałas", "liczba klatek i czas renderowania", "dostępność w sklepach",
];

export const zl = (v: number) => `${v.toLocaleString("pl-PL", { maximumFractionDigits: 2 }).replace(/[\u00a0\u202f]/g, " ")} zł`;

export function checkBuild(catalog: Part[], build: Build, needs: Needs, minimums: Minimums): Result[] {
  const { cpu, motherboard: board, ram, gpu, storage, psu, case: box, cooler } = partsOf(catalog, build);
  const results: Result[] = [];
  const add = (id: string, title: string, kinds: Kind[], verdict: boolean | null, detail: string, unknown = "Brakuje danych. Porównaj ze stroną producenta.") =>
    results.push({ id, title, kinds, status: verdict === null ? "verify" : verdict ? "pass" : "fail", detail: verdict === null ? unknown : detail });
  const same = <T,>(a: T | null, b: T | null) => (a === null || b === null ? null : a === b);
  const inside = <T,>(a: T | null, list: T[] | null) => (a === null || list === null ? null : list.includes(a));
  const atMost = (a: number | null, b: number | null) => (a === null || b === null ? null : a <= b);

  const gone = KINDS.filter((kind) => build[kind] && !partsOf(catalog, { [kind]: build[kind] })[kind]);
  if (gone.length) add("known", "Części z katalogu", gone, false, `Nie ma w katalogu: ${gone.map((k) => KIND_NAMES[k]).join(", ")}.`);
  const missing = KINDS.filter((kind) => !build[kind] && kind !== "gpu" && kind !== "cooler");
  add("complete", "Komplet części", missing, !missing.length, missing.length ? `Brakuje: ${missing.map((k) => KIND_NAMES[k].toLowerCase()).join(", ")}.` : "Są wszystkie potrzebne części.");
  if (cpu && !gpu) add("picture", "Obraz na monitorze", ["cpu", "gpu"], cpu.graphics, cpu.graphics ? "Procesor ma układ graficzny." : "Procesor nie ma układu graficznego, więc potrzebna jest karta.");
  if (cpu && !cooler) add("cooling", "Chłodzenie procesora", ["cpu", "cooler"], cpu.coolerIncluded, cpu.coolerIncluded ? "Chłodzenie jest w zestawie z procesorem." : "Procesor nie ma chłodzenia w zestawie. Dodaj je.");

  if (cpu && board) add("socket", "Gniazdo procesora", ["cpu", "motherboard"], same(cpu.socket, board.socket), `Procesor ${cpu.socket}, płyta ${board.socket}.`);
  if (cpu && cooler) {
    add("cooler-socket", "Mocowanie chłodzenia", ["cpu", "cooler"], inside(cpu.socket, cooler.sockets), `Procesor ${cpu.socket}, chłodzenie pasuje do: ${cooler.sockets?.join(", ")}.`);
    add("heat", "Wydajność chłodzenia", ["cpu", "cooler"], atMost(cpu.maxPower, cooler.maxHeat), `Procesor pobiera do ${cpu.maxPower} W, chłodzenie wystarcza do ${cooler.maxHeat} W.`);
  }
  if (cpu && ram) add("cpu-ram", "Pamięć a procesor", ["cpu", "ram"], inside(ram.ramType, cpu.ramTypes), `Pamięć ${ram.ramType}, procesor obsługuje ${cpu.ramTypes?.join(", ")}.`);
  if (board && ram) {
    add("ram-type", "Typ pamięci", ["motherboard", "ram"], same(board.ramType, ram.ramType), `Płyta ${board.ramType}, pamięć ${ram.ramType}.`);
    add("ram-slots", "Miejsca na pamięć", ["motherboard", "ram"], atMost(ram.modules, board.ramSlots), `Modułów: ${ram.modules}, miejsc: ${board.ramSlots}.`);
    add("ram-max", "Największa pojemność pamięci", ["motherboard", "ram"], atMost(ram.capacity, board.ramMax), `Pamięć ${ram.capacity} GB, płyta obsługuje do ${board.ramMax} GB.`);
  }
  if (board && storage) {
    const free = storage.slot === null ? null : storage.slot === "M.2" ? board.m2 : board.sata;
    add("storage", "Złącze dysku", ["motherboard", "storage"], atMost(1, free), `Dysk ${storage.slot}, takich złączy na płycie: ${free}.`);
  }
  if (board && box) add("board-case", "Płyta w obudowie", ["motherboard", "case"], inside(board.format, box.boards), `Płyta ${board.format}, obudowa mieści: ${box.boards?.join(", ")}.`);
  if (gpu && box) add("gpu-case", "Długość karty", ["gpu", "case"], atMost(gpu.length, box.gpuLength), `Karta ${gpu.length} mm, obudowa mieści ${box.gpuLength} mm.`);
  if (cooler && box) add("cooler-case", "Wysokość chłodzenia", ["cooler", "case"], atMost(cooler.height, box.coolerHeight), `Chłodzenie ${cooler.height} mm, obudowa mieści ${box.coolerHeight} mm.`);
  if (cpu?.coolerIncluded && !cooler && box && (box.coolerHeight === null || box.coolerHeight < BOXED_COOLER_MAX))
    add("cooler-case", "Wysokość chłodzenia", ["cpu", "case"], null, "", box.coolerHeight === null ? undefined : `Obudowa mieści ${box.coolerHeight} mm, a wysokości chłodzenia z zestawu procesora nie znamy. Sprawdź ją.`);
  if (psu && box) add("psu-case", "Zasilacz w obudowie", ["psu", "case"], inside(psu.format, box.psus), `Zasilacz ${psu.format}, obudowa mieści: ${box.psus?.join(", ")}.`);

  if (cpu && psu) {
    const draw = gpu ? gpu.power : 0;
    const needed = cpu.maxPower === null || draw === null ? null : Math.ceil((cpu.maxPower + draw + REST_WATTS) * POWER_MARGIN);
    add("power", "Moc zasilacza", ["cpu", "gpu", "psu"], atMost(needed, psu.power), `Potrzeba ${needed} W z zapasem, zasilacz ma ${psu.power} W.`);
  }
  if (gpu && psu) {
    const by8 = atMost(gpu.plugs8, psu.plugs8);
    const by16 = atMost(gpu.plugs16, psu.plugs16);
    const adapter = by16 === false && by8 !== false && (psu.plugs8 === null || psu.plugs8 >= 2);
    const verdict = by8 === false || (by16 === false && !adapter) ? false : by8 === null || by16 === null || adapter ? null : true;
    add("gpu-plugs", "Wtyczki do karty", ["gpu", "psu"], verdict, `Karta potrzebuje: ${gpu.plugs8} × 8-pin, ${gpu.plugs16} × 16-pin. Zasilacz ma: ${psu.plugs8} × 8-pin, ${psu.plugs16} × 16-pin.`,
      adapter ? "Zasilacz nie ma wtyczki 16-pin. Sprawdź, czy karta ma w zestawie przejściówkę." : undefined);
  }
  if (board && psu) {
    const enough = atMost(board.cpuPlugs, psu.cpuPlugs);
    const partly = enough === false && psu.cpuPlugs! > 0;
    add("cpu-plugs", "Wtyczki do procesora", ["motherboard", "psu"], partly ? null : enough, `Gniazda zasilania procesora na płycie: ${board.cpuPlugs}, wtyczki w zasilaczu: ${psu.cpuPlugs}.`,
      partly ? "Zasilacz ma mniej wtyczek, niż płyta ma gniazd. Zwykle wystarcza jedna, ale sprawdź instrukcję płyty." : undefined);
  }

  const least = (id: string, title: string, kind: Kind, have: number | null | undefined, want: number | null | undefined, unit: string) => {
    if (want && have !== undefined) add(id, title, [kind], atMost(want, have), `Jest ${have}${unit}, potrzeba co najmniej ${want}${unit}.`);
  };
  const byResolution = needs.resolution ? minimums.gpu[needs.resolution] : minimums.gpu["1080p"];
  if (byResolution && !gpu) add("gpu-needed", "Karta do tego zastosowania", ["gpu"], false, "To zastosowanie wymaga osobnej karty graficznej.");
  least("cpu-grade", "Klasa procesora", "cpu", cpu && (cpu.grades?.[needs.use] ?? null), minimums.cpu, "/5");
  least("gpu-grade", "Klasa karty", "gpu", gpu && (gpu.grades?.[needs.use] ?? null), byResolution, "/5");
  least("ram-size", "Ilość pamięci", "ram", ram?.capacity, needs.ramGb ?? minimums.ramGb, " GB");
  least("storage-size", "Pojemność dysku", "storage", storage?.capacity, needs.storageGb ?? minimums.storageGb, " GB");
  if (needs.wifi && board) add("wifi", "Wi-Fi", ["motherboard"], board.wifi, board.wifi ? "Płyta ma Wi-Fi." : "Płyta nie ma Wi-Fi.");
  if (needs.small && box) add("small", "Mała obudowa", ["case"], box.small, box.small ? "Obudowa jest mała." : "To nie jest mała obudowa.");
  if (needs.quiet) {
    const parts = { gpu, psu, cooler };
    const own = (Object.keys(parts) as (keyof typeof parts)[]).filter((k) => parts[k] && !isOwned(build[k]));
    const loud = own.filter((k) => parts[k]!.quiet === false);
    const boxed = !cooler && !!cpu && !isOwned(build.cpu) && cpu.coolerIncluded !== false;
    const unsure = own.some((k) => parts[k]!.quiet === null) || boxed;
    if (own.length || boxed) add("quiet", "Cicha praca", loud.length ? loud : own, loud.length ? false : unsure ? null : true,
      loud.length ? `Głośniejsze części: ${loud.map((k) => KIND_NAMES[k].toLowerCase()).join(", ")}.` : "Nowe części są z cichych serii.", boxed ? "Nie wiemy, jak głośne jest chłodzenie z zestawu procesora. Osobne zwykle jest cichsze." : undefined);
  }

  const sum = cost(catalog, build);
  if (KINDS.some((k) => build[k] && !isOwned(build[k])))
    add("budget", "Budżet", KINDS.filter((k) => build[k] && !isOwned(build[k])), sum === null || needs.budget === null ? null : sum <= needs.budget,
      sum === null || needs.budget === null ? "" : sum <= needs.budget ? `Razem ${zl(sum)}, budżet ${zl(needs.budget)}.` : `Razem ${zl(sum)}, budżet ${zl(needs.budget)}, czyli o ${zl(sum - needs.budget)} za dużo.`,
      sum === null ? "Nie wszystkie części mają cenę." : `Razem ${zl(sum)}. Nie podano budżetu.`);
  return results;
}

export const broken = (results: Result[]) => results.filter((r) => r.status === "fail");
