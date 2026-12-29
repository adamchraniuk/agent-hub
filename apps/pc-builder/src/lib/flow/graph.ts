export type BoxType = "view" | "guard" | "code" | "model" | "data" | "outside";
export interface Box {
  id: string;
  label: string;
  sub: string;
  type: BoxType;
  x: number;
  y: number;
  what: string;
  /** Where it is in the repository. */
  file: string | null;
}
export interface Link {
  from: string;
  to: string;
  /** Used only outside a normal run, or only in some cases. */
  rare?: boolean;
  /** The height at which the link crosses a column of boxes, so that it does not run behind them. */
  via?: number;
}

export const BOX = { width: 172, height: 50 };
export const CANVAS = { width: 1110, height: 720 };
export const GROUPS = [
  { label: "Twoja przeglądarka", x: 10, y: 10, width: 196, height: 490 },
  { label: "Serwer na tym komputerze", x: 222, y: 10, width: 646, height: 700 },
  { label: "Pliki w repozytorium", x: 884, y: 10, width: 216, height: 470 },
];
const COLUMN = [22, 236, 456, 684, 906] as const;

export const BOXES: Box[] = [
  { id: "user", label: "Ty", sub: "opis i budżet", type: "view", x: COLUMN[0], y: 50, what: "Piszesz po polsku, do czego ma być komputer i ile możesz wydać.", file: null },
  { id: "screen", label: "Kreator", sub: "formularz i zestawy", type: "view", x: COLUMN[0], y: 170, what: "Pokazuje potrzeby, dwa zestawy i wynik sprawdzenia. Po każdej Twojej zmianie sam liczy reguły i sumę, bez pytania serwera.", file: "src/components/Workspace.tsx" },
  { id: "tab", label: "Pamięć karty", sub: "do zamknięcia karty", type: "data", x: COLUMN[0], y: 310, what: "Opis, zestawy i ostatni przebieg. Znikają po zamknięciu karty. Serwer ich nie zapisuje.", file: "src/components/storage.ts" },
  { id: "my-prices", label: "Moje ceny", sub: "zostają w przeglądarce", type: "data", x: COLUMN[0], y: 430, what: "Twoje ceny z polskich sklepów. Mają pierwszeństwo przed szacunkami i idą z każdym żądaniem.", file: "src/components/storage.ts" },
  { id: "hub", label: "Agent Hub", sub: "wspólny czat agentów", type: "outside", x: COLUMN[0], y: 540, what: "Osobna aplikacja na tym komputerze. Przekazuje wiadomość z czatu, dostaje kroki na żywo i gotowe karty zestawów. Ta aplikacja działa też bez niej.", file: null },
  { id: "guard", label: "Strażnik żądań", sub: "konto i adres", type: "guard", x: COLUMN[1], y: 50, what: "Odrzuca żądania z innych stron i adresów oraz od osób bez konta. Gościa wpuszcza tylko przez hub. Ustawia ścisłą politykę treści.", file: "src/proxy.ts" },
  { id: "api-needs", label: "/api/needs", sub: "odczyt potrzeb", type: "guard", x: COLUMN[1], y: 170, what: "Przyjmuje opis, najwyżej 2000 znaków.", file: "src/app/api/needs/route.ts" },
  { id: "api-builds", label: "/api/builds", sub: "dwa nowe zestawy", type: "guard", x: COLUMN[1], y: 310, what: "Przyjmuje potrzeby, części, które już masz, i Twoje ceny.", file: "src/app/api/builds/route.ts" },
  { id: "api-revise", label: "/api/revise", sub: "dopasowanie zmian", type: "guard", x: COLUMN[1], y: 430, what: "Przyjmuje zestaw po Twoich zmianach. Wybrane przez Ciebie części są zablokowane.", file: "src/app/api/revise/route.ts" },
  { id: "api-agent", label: "/api/agent", sub: "czat dla huba", type: "guard", x: COLUMN[1], y: 540, what: "Przyjmuje wiadomość z huba i odpowiada strumieniem: kroki, karty i tekst.", file: "src/app/api/agent/chat/route.ts" },
  { id: "api-state", label: "/api/state", sub: "dane na start", type: "guard", x: COLUMN[1], y: 640, what: "Wysyła katalog, daty cen, wskazówki, nazwę modelu i wyniki oceny.", file: "src/app/api/state/route.ts" },
  { id: "readNeeds", label: "readNeeds", sub: "opis → pola", type: "code", x: COLUMN[2], y: 170, what: "Pyta model o pola formularza, przycina liczby do rozsądnych granic i szuka Twoich części w katalogu.", file: "src/lib/agent/needs.ts" },
  { id: "propose", label: "proposeBuild", sub: "najwyżej 3 poprawki", type: "code", x: COLUMN[2], y: 310, what: "Pętla agenta: wybór modelu, sprawdzenie w kodzie, błędy z powrotem do modelu. Wygrywa najlepsza próba.", file: "src/lib/agent/build.ts" },
  { id: "readCommand", label: "readCommand", sub: "zmiana, nowy, pytanie", type: "code", x: COLUMN[2], y: 420, what: "Pyta model, czego dotyczy kolejna wiadomość z czatu: zmiany zestawu, nowego komputera czy pytania o gotowy.", file: "src/lib/agent/command.ts" },
  { id: "cheapest", label: "cheapestBuild", sub: "czy budżet starczy", type: "code", x: COLUMN[2], y: 530, what: "Szuka najtańszego zestawu, który spełnia wymagania. Gdy budżet jest za mały, model nie jest pytany.", file: "src/lib/cheapest.ts" },
  { id: "model", label: "Model językowy", sub: "", type: "model", x: COLUMN[3], y: 50, what: "Wybiera części i pisze uzasadnienia. Nie ma narzędzi ani dostępu do plików. Zmienia się go jedną linią w .env.", file: "src/lib/agent/model.ts" },
  { id: "queue", label: "Kolejka modelu", sub: "najwyżej 2 naraz", type: "code", x: COLUMN[3], y: 170, what: "Pilnuje, żeby naraz szły najwyżej dwa pytania. Reszta czeka.", file: "src/lib/server/service.ts" },
  { id: "candidates", label: "candidates", sub: "co pokazać modelowi", type: "code", x: COLUMN[3], y: 290, what: "Usuwa części, które same łamią regułę albo nie pasują do ustalonych.", file: "src/lib/agent/build.ts" },
  { id: "rules", label: "checkBuild", sub: "reguły, suma, budżet", type: "code", x: COLUMN[3], y: 410, what: "Jedyne miejsce, które mówi „pasuje”. Brak danych daje „do sprawdzenia”.", file: "src/lib/rules.ts" },
  { id: "claims", label: "withoutClaims", sub: "czyści teksty modelu", type: "code", x: COLUMN[3], y: 530, what: "Wycina zdania modelu o cenach i dopasowaniu, bo o tym decyduje kod.", file: "src/lib/agent/build.ts" },
  { id: "skills", label: "Wskazówki", sub: "gry, wideo, biuro", type: "data", x: COLUMN[4], y: 230, what: "Na co wydać więcej, na czym oszczędzać i jakie są minima dla danego zastosowania.", file: "skills/gaming/SKILL.md" },
  { id: "catalog", label: "Katalog części", sub: "", type: "data", x: COLUMN[4], y: 300, what: "Prawdziwe części z parametrami i linkiem do źródła.", file: "catalog/parts.json" },
  { id: "price-info", label: "Data i kurs cen", sub: "", type: "data", x: COLUMN[4], y: 410, what: "Tydzień, z którego są ceny, i kurs NBP. Ekran ostrzega, gdy mają ponad dwa tygodnie.", file: "catalog/prices.json" },
  { id: "refresh", label: "bun run prices", sub: "uruchamiasz ręcznie", type: "code", x: COLUMN[4], y: 520, what: "Pobiera nowy tydzień cen i przelicza je na złote z VAT-em.", file: "scripts/prices.ts" },
  { id: "sources", label: "Pricify i NBP", sub: "ceny z USA, kurs", type: "outside", x: COLUMN[4], y: 640, what: "Otwarte dane w internecie. Aplikacja nie łączy się z nimi podczas pracy.", file: "NOTICE.md" },
];

export const LINKS: Link[] = [
  { from: "user", to: "screen" }, { from: "screen", to: "tab" }, { from: "screen", to: "my-prices" }, { from: "screen", to: "guard" },
  { from: "guard", to: "api-needs" }, { from: "guard", to: "api-builds" }, { from: "guard", to: "api-revise" }, { from: "guard", to: "api-state" },
  { from: "hub", to: "guard" }, { from: "guard", to: "api-agent" }, { from: "api-agent", to: "readCommand" }, { from: "api-agent", to: "readNeeds" }, { from: "api-agent", to: "propose" }, { from: "api-agent", to: "cheapest" }, { from: "readCommand", to: "queue" },
  { from: "api-needs", to: "readNeeds" }, { from: "readNeeds", to: "queue" }, { from: "queue", to: "model" },
  { from: "api-builds", to: "propose" }, { from: "api-builds", to: "cheapest" }, { from: "api-revise", to: "propose" }, { from: "api-revise", to: "cheapest" },
  { from: "propose", to: "queue" }, { from: "propose", to: "candidates" }, { from: "propose", to: "rules" }, { from: "propose", to: "claims" }, { from: "propose", to: "skills", via: 255 },
  { from: "candidates", to: "catalog" }, { from: "candidates", to: "rules" }, { from: "cheapest", to: "rules" },
  { from: "api-state", to: "price-info", rare: true, via: 665 }, { from: "refresh", to: "sources", rare: true }, { from: "refresh", to: "price-info", rare: true },
];

export const linkKey = (a: string, b: string) => [a, b].sort().join("|");

/** Steps between the boxes that the data visits, as pairs. */
export const hops = (path: string[]): [string, string][] => path.slice(1).map((to, i) => [path[i]!, to]);

const columnOf = (box: Box) => COLUMN.indexOf(box.x as (typeof COLUMN)[number]);
/** Where a link leaves a box: links on one side are spread, so that they do not run on top of each other. */
function port(box: Box, other: Box): number {
  const side = Math.sign(columnOf(other) - columnOf(box));
  const by = new Map(BOXES.map((b) => [b.id, b]));
  const peers = LINKS.flatMap((l) => (l.from === box.id ? [by.get(l.to)!] : l.to === box.id ? [by.get(l.from)!] : []))
    .filter((b) => Math.sign(columnOf(b) - columnOf(box)) === side).sort((a, b) => a.y - b.y || a.x - b.x);
  const step = Math.min(10, (BOX.height - 14) / Math.max(1, peers.length - 1));
  return box.y + BOX.height / 2 + (peers.findIndex((b) => b.id === other.id) - (peers.length - 1) / 2) * step;
}

export function curve(from: Box, to: Box): string {
  if (from.x === to.x) {
    const down = to.y > from.y;
    const x = from.x + BOX.width / 2;
    const between = BOXES.some((b) => b.x === from.x && b.y > Math.min(from.y, to.y) && b.y < Math.max(from.y, to.y));
    if (!between) return `M${x} ${down ? from.y + BOX.height : from.y} L${x} ${down ? to.y : to.y + BOX.height}`;
    const side = from.x;
    const [y1, y2] = [from.y + BOX.height / 2, to.y + BOX.height / 2];
    return `M${side} ${y1} C${side - 26} ${y1} ${side - 26} ${y2} ${side} ${y2}`;
  }
  const right = to.x > from.x;
  const x1 = right ? from.x + BOX.width : from.x;
  const x2 = right ? to.x : to.x + BOX.width;
  const via = LINKS.find((l) => l.via && linkKey(l.from, l.to) === linkKey(from.id, to.id))?.via;
  if (via) {
    const [y1, y2] = [port(from, to), port(to, from)];
    const [a, b] = right ? [COLUMN[3] - 8, COLUMN[3] + BOX.width + 8] : [COLUMN[3] + BOX.width + 8, COLUMN[3] - 8];
    return `M${x1} ${y1} C${(x1 + a) / 2} ${y1} ${(x1 + a) / 2} ${via} ${a} ${via} L${b} ${via} C${(b + x2) / 2} ${via} ${(b + x2) / 2} ${y2} ${x2} ${y2}`;
  }
  const middle = (x1 + x2) / 2;
  return `M${x1} ${port(from, to)} C${middle} ${port(from, to)} ${middle} ${port(to, from)} ${x2} ${port(to, from)}`;
}
