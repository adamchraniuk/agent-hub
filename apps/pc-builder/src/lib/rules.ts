import { localeOf, say, spoken } from "language";
import { cost, isOwned, partsOf } from "./catalog";
import type { Minimums } from "./skills";
import { type Build, type Kind, kindName, KINDS, type Needs, type Part } from "./types";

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

export const notChecked = () => [
  say("wersja BIOS-u potrzebna dla procesora", "the BIOS version that the processor needs"), say("zgodność konkretnego zestawu pamięci z płytą", "whether this exact memory kit works with the board"),
  say("wysokość pamięci pod chłodzeniem", "the height of the memory under the cooler"), say("grubość karty, długość zasilacza i miejsce na kable w obudowie", "the thickness of the card, the length of the power supply and the space for cables in the case"),
  say("przepływ powietrza i rzeczywisty hałas", "air flow and real noise"), say("liczba klatek i czas renderowania", "frame rates and rendering time"), say("dostępność w sklepach", "whether shops have the parts"),
];

export const zl = (v: number) => `${v.toLocaleString(localeOf(spoken()), { maximumFractionDigits: 2 }).replace(/[\u00a0\u202f]/g, " ")} zł`;

export function checkBuild(catalog: Part[], build: Build, needs: Needs, minimums: Minimums): Result[] {
  const { cpu, motherboard: board, ram, gpu, storage, psu, case: box, cooler } = partsOf(catalog, build);
  const results: Result[] = [];
  const add = (id: string, title: string, kinds: Kind[], verdict: boolean | null, detail: string, unknown = say("Brakuje danych. Porównaj ze stroną producenta.", "Some data is missing. Compare with the maker's page.")) =>
    results.push({ id, title, kinds, status: verdict === null ? "verify" : verdict ? "pass" : "fail", detail: verdict === null ? unknown : detail });
  const same = <T,>(a: T | null, b: T | null) => (a === null || b === null ? null : a === b);
  const inside = <T,>(a: T | null, list: T[] | null) => (a === null || list === null ? null : list.includes(a));
  const atMost = (a: number | null, b: number | null) => (a === null || b === null ? null : a <= b);

  const gone = KINDS.filter((kind) => build[kind] && !partsOf(catalog, { [kind]: build[kind] })[kind]);
  if (gone.length) add("known", say("Części z katalogu", "Parts from the catalogue"), gone, false, say(`Nie ma w katalogu: ${gone.map((k) => kindName(k)).join(", ")}.`, `Not in the catalogue: ${gone.map((k) => kindName(k)).join(", ")}.`));
  const missing = KINDS.filter((kind) => !build[kind] && kind !== "gpu" && kind !== "cooler");
  add("complete", say("Komplet części", "All parts present"), missing, !missing.length, missing.length ? say(`Brakuje: ${missing.map((k) => kindName(k).toLowerCase()).join(", ")}.`, `Missing: ${missing.map((k) => kindName(k).toLowerCase()).join(", ")}.`) : say("Są wszystkie potrzebne części.", "All the parts you need are here."));
  if (cpu && !gpu) add("picture", say("Obraz na monitorze", "Picture on the monitor"), ["cpu", "gpu"], cpu.graphics, cpu.graphics ? say("Procesor ma układ graficzny.", "The processor has built-in graphics.") : say("Procesor nie ma układu graficznego, więc potrzebna jest karta.", "The processor has no built-in graphics, so a graphics card is needed."));
  if (cpu && !cooler) add("cooling", say("Chłodzenie procesora", "Processor cooling"), ["cpu", "cooler"], cpu.coolerIncluded, cpu.coolerIncluded ? say("Chłodzenie jest w zestawie z procesorem.", "A cooler comes with the processor.") : say("Procesor nie ma chłodzenia w zestawie. Dodaj je.", "No cooler comes with the processor. Add one."));

  if (cpu && board) add("socket", say("Gniazdo procesora", "Processor socket"), ["cpu", "motherboard"], same(cpu.socket, board.socket), say(`Procesor ${cpu.socket}, płyta ${board.socket}.`, `Processor ${cpu.socket}, board ${board.socket}.`));
  if (cpu && cooler) {
    add("cooler-socket", say("Mocowanie chłodzenia", "Cooler mounting"), ["cpu", "cooler"], inside(cpu.socket, cooler.sockets), say(`Procesor ${cpu.socket}, chłodzenie pasuje do: ${cooler.sockets?.join(", ")}.`, `Processor ${cpu.socket}, the cooler fits: ${cooler.sockets?.join(", ")}.`));
    add("heat", say("Wydajność chłodzenia", "Cooler strength"), ["cpu", "cooler"], atMost(cpu.maxPower, cooler.maxHeat), say(`Procesor pobiera do ${cpu.maxPower} W, chłodzenie wystarcza do ${cooler.maxHeat} W.`, `The processor uses up to ${cpu.maxPower} W, the cooler handles up to ${cooler.maxHeat} W.`));
  }
  if (cpu && ram) add("cpu-ram", say("Pamięć a procesor", "Memory and processor"), ["cpu", "ram"], inside(ram.ramType, cpu.ramTypes), say(`Pamięć ${ram.ramType}, procesor obsługuje ${cpu.ramTypes?.join(", ")}.`, `Memory ${ram.ramType}, the processor supports ${cpu.ramTypes?.join(", ")}.`));
  if (board && ram) {
    add("ram-type", say("Typ pamięci", "Memory type"), ["motherboard", "ram"], same(board.ramType, ram.ramType), say(`Płyta ${board.ramType}, pamięć ${ram.ramType}.`, `Board ${board.ramType}, memory ${ram.ramType}.`));
    add("ram-slots", say("Miejsca na pamięć", "Memory slots"), ["motherboard", "ram"], atMost(ram.modules, board.ramSlots), say(`Modułów: ${ram.modules}, miejsc: ${board.ramSlots}.`, `Modules: ${ram.modules}, slots: ${board.ramSlots}.`));
    add("ram-max", say("Największa pojemność pamięci", "Largest memory size"), ["motherboard", "ram"], atMost(ram.capacity, board.ramMax), say(`Pamięć ${ram.capacity} GB, płyta obsługuje do ${board.ramMax} GB.`, `Memory ${ram.capacity} GB, the board supports up to ${board.ramMax} GB.`));
  }
  if (board && storage) {
    const free = storage.slot === null ? null : storage.slot === "M.2" ? board.m2 : board.sata;
    add("storage", say("Złącze dysku", "Disk connector"), ["motherboard", "storage"], atMost(1, free), say(`Dysk ${storage.slot}, takich złączy na płycie: ${free}.`, `Disk ${storage.slot}, such connectors on the board: ${free}.`));
  }
  if (board && box) add("board-case", say("Płyta w obudowie", "Board in the case"), ["motherboard", "case"], inside(board.format, box.boards), say(`Płyta ${board.format}, obudowa mieści: ${box.boards?.join(", ")}.`, `Board ${board.format}, the case takes: ${box.boards?.join(", ")}.`));
  if (gpu && box) add("gpu-case", say("Długość karty", "Card length"), ["gpu", "case"], atMost(gpu.length, box.gpuLength), say(`Karta ${gpu.length} mm, obudowa mieści ${box.gpuLength} mm.`, `Card ${gpu.length} mm, the case takes ${box.gpuLength} mm.`));
  if (cooler && box) add("cooler-case", say("Wysokość chłodzenia", "Cooler height"), ["cooler", "case"], atMost(cooler.height, box.coolerHeight), say(`Chłodzenie ${cooler.height} mm, obudowa mieści ${box.coolerHeight} mm.`, `Cooler ${cooler.height} mm, the case takes ${box.coolerHeight} mm.`));
  if (cpu?.coolerIncluded && !cooler && box && (box.coolerHeight === null || box.coolerHeight < BOXED_COOLER_MAX))
    add("cooler-case", say("Wysokość chłodzenia", "Cooler height"), ["cpu", "case"], null, "", box.coolerHeight === null ? undefined : say(`Obudowa mieści ${box.coolerHeight} mm, a wysokości chłodzenia z zestawu procesora nie znamy. Sprawdź ją.`, `The case takes ${box.coolerHeight} mm, and we do not know the height of the cooler that comes with the processor. Check it.`));
  if (psu && box) add("psu-case", say("Zasilacz w obudowie", "Power supply in the case"), ["psu", "case"], inside(psu.format, box.psus), say(`Zasilacz ${psu.format}, obudowa mieści: ${box.psus?.join(", ")}.`, `Power supply ${psu.format}, the case takes: ${box.psus?.join(", ")}.`));

  if (cpu && psu) {
    const draw = gpu ? gpu.power : 0;
    const needed = cpu.maxPower === null || draw === null ? null : Math.ceil((cpu.maxPower + draw + REST_WATTS) * POWER_MARGIN);
    add("power", say("Moc zasilacza", "Power supply watts"), ["cpu", "gpu", "psu"], atMost(needed, psu.power), say(`Potrzeba ${needed} W z zapasem, zasilacz ma ${psu.power} W.`, `${needed} W needed with a margin, the power supply has ${psu.power} W.`));
  }
  if (gpu && psu) {
    const by8 = atMost(gpu.plugs8, psu.plugs8);
    const by16 = atMost(gpu.plugs16, psu.plugs16);
    const adapter = by16 === false && by8 !== false && (psu.plugs8 === null || psu.plugs8 >= 2);
    const verdict = by8 === false || (by16 === false && !adapter) ? false : by8 === null || by16 === null || adapter ? null : true;
    add("gpu-plugs", say("Wtyczki do karty", "Plugs for the card"), ["gpu", "psu"], verdict, say(`Karta potrzebuje: ${gpu.plugs8} × 8-pin, ${gpu.plugs16} × 16-pin. Zasilacz ma: ${psu.plugs8} × 8-pin, ${psu.plugs16} × 16-pin.`, `The card needs: ${gpu.plugs8} × 8-pin, ${gpu.plugs16} × 16-pin. The power supply has: ${psu.plugs8} × 8-pin, ${psu.plugs16} × 16-pin.`),
      adapter ? say("Zasilacz nie ma wtyczki 16-pin. Sprawdź, czy karta ma w zestawie przejściówkę.", "The power supply has no 16-pin plug. Check whether an adapter comes with the card.") : undefined);
  }
  if (board && psu) {
    const enough = atMost(board.cpuPlugs, psu.cpuPlugs);
    const partly = enough === false && psu.cpuPlugs! > 0;
    add("cpu-plugs", say("Wtyczki do procesora", "Plugs for the processor"), ["motherboard", "psu"], partly ? null : enough, say(`Gniazda zasilania procesora na płycie: ${board.cpuPlugs}, wtyczki w zasilaczu: ${psu.cpuPlugs}.`, `Processor power sockets on the board: ${board.cpuPlugs}, plugs on the power supply: ${psu.cpuPlugs}.`),
      partly ? say("Zasilacz ma mniej wtyczek, niż płyta ma gniazd. Zwykle wystarcza jedna, ale sprawdź instrukcję płyty.", "The power supply has fewer plugs than the board has sockets. One is usually enough, but check the board's manual.") : undefined);
  }

  const least = (id: string, title: string, kind: Kind, have: number | null | undefined, want: number | null | undefined, unit: string) => {
    if (want && have !== undefined) add(id, title, [kind], atMost(want, have), say(`Jest ${have}${unit}, potrzeba co najmniej ${want}${unit}.`, `It has ${have}${unit}, at least ${want}${unit} is needed.`));
  };
  const byResolution = needs.resolution ? minimums.gpu[needs.resolution] : minimums.gpu["1080p"];
  if (byResolution && !gpu) add("gpu-needed", say("Karta do tego zastosowania", "Card for this purpose"), ["gpu"], false, say("To zastosowanie wymaga osobnej karty graficznej.", "This purpose needs a separate graphics card."));
  least("cpu-grade", say("Klasa procesora", "Processor grade"), "cpu", cpu && (cpu.grades?.[needs.use] ?? null), minimums.cpu, "/5");
  least("gpu-grade", say("Klasa karty", "Card grade"), "gpu", gpu && (gpu.grades?.[needs.use] ?? null), byResolution, "/5");
  least("ram-size", say("Ilość pamięci", "Amount of memory"), "ram", ram?.capacity, needs.ramGb ?? minimums.ramGb, " GB");
  least("storage-size", say("Pojemność dysku", "Disk size"), "storage", storage?.capacity, needs.storageGb ?? minimums.storageGb, " GB");
  if (needs.wifi && board) add("wifi", "Wi-Fi", ["motherboard"], board.wifi, board.wifi ? say("Płyta ma Wi-Fi.", "The board has Wi-Fi.") : say("Płyta nie ma Wi-Fi.", "The board has no Wi-Fi."));
  if (needs.small && box) add("small", say("Mała obudowa", "Small case"), ["case"], box.small, box.small ? say("Obudowa jest mała.", "The case is small.") : say("To nie jest mała obudowa.", "This is not a small case."));
  if (needs.quiet) {
    const parts = { gpu, psu, cooler };
    const own = (Object.keys(parts) as (keyof typeof parts)[]).filter((k) => parts[k] && !isOwned(build[k]));
    const loud = own.filter((k) => parts[k]!.quiet === false);
    const boxed = !cooler && !!cpu && !isOwned(build.cpu) && cpu.coolerIncluded !== false;
    const unsure = own.some((k) => parts[k]!.quiet === null) || boxed;
    if (own.length || boxed) add("quiet", say("Cicha praca", "Quiet running"), loud.length ? loud : own, loud.length ? false : unsure ? null : true,
      loud.length ? say(`Głośniejsze części: ${loud.map((k) => kindName(k).toLowerCase()).join(", ")}.`, `Louder parts: ${loud.map((k) => kindName(k).toLowerCase()).join(", ")}.`) : say("Nowe części są z cichych serii.", "The new parts are from quiet series."), boxed ? say("Nie wiemy, jak głośne jest chłodzenie z zestawu procesora. Osobne zwykle jest cichsze.", "We do not know how loud the cooler that comes with the processor is. A separate one is usually quieter.") : undefined);
  }

  const sum = cost(catalog, build);
  if (KINDS.some((k) => build[k] && !isOwned(build[k])))
    add("budget", say("Budżet", "Budget"), KINDS.filter((k) => build[k] && !isOwned(build[k])), sum === null || needs.budget === null ? null : sum <= needs.budget,
      sum === null || needs.budget === null ? "" : sum <= needs.budget ? say(`Razem ${zl(sum)}, budżet ${zl(needs.budget)}.`, `Total ${zl(sum)}, budget ${zl(needs.budget)}.`) : say(`Razem ${zl(sum)}, budżet ${zl(needs.budget)}, czyli o ${zl(sum - needs.budget)} za dużo.`, `Total ${zl(sum)}, budget ${zl(needs.budget)}, so ${zl(sum - needs.budget)} too much.`),
      sum === null ? say("Nie wszystkie części mają cenę.", "Not every part has a price.") : say(`Razem ${zl(sum)}. Nie podano budżetu.`, `Total ${zl(sum)}. No budget was given.`));
  return results;
}

export const broken = (results: Result[]) => results.filter((r) => r.status === "fail");
