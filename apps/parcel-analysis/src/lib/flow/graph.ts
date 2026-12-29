const X = [108, 324, 544, 772, 992] as const;
type Kind = "actor" | "ui" | "route" | "agent" | "model" | "state" | "storage" | "outside";
interface Node { id: string; label: string; sub: string; kind: Kind; x: number; y: number; what: string; code?: string[] }
type Edge = [from: string, to: string, label: string, rare?: "rare" | "", via?: number];

const nodes: Node[] = [
  { id: "user", label: "Ty", sub: "opis i zatwierdzenie", kind: "actor", x: X[0], y: 80, what: "Piszesz, o którą działkę chodzi i co ma na niej powstać. Zatwierdzasz parametry planu." },
  { id: "hub", label: "Agent Hub", sub: "wspólny czat agentów", kind: "outside", x: X[0], y: 190, what: "Osobna aplikacja na tym komputerze. Przekazuje wiadomość z czatu i pokazuje kroki na żywo." },
  { id: "editor", label: "Edytor działki", sub: "rysunek i parametry", kind: "ui", x: X[0], y: 440, what: "Rysunek, wymiary, cytaty z planu, przesuwanie elementów i zatwierdzanie. W hubie widać go w ramce obok czatu.", code: ["src/components/Workspace.tsx"] },
  { id: "chat", label: "/api/agent/chat", sub: "czat dla huba", kind: "route", x: X[1], y: 190, what: "Zamienia wiadomość na jedno z poleceń: pokaż, odczytaj plan, ułóż, popraw albo odpowiedz na pytanie.", code: ["src/app/api/agent/chat/route.ts", "src/lib/chat/turn.ts"] },
  { id: "api", label: "Adresy edytora", sub: "zoning, layouts, revise…", kind: "route", x: X[1], y: 440, what: "Każdy przycisk edytora ma swój adres. Prowadzą do tych samych funkcji co czat.", code: ["src/app/api/project/route.ts", "src/app/api/layouts/route.ts"] },
  { id: "loadCard", label: "loadCard", sub: "wymiary liczy kod", kind: "agent", x: X[2], y: 80, what: "Bierze zapisaną działkę albo pobiera ją z rejestrów. Wymiary liczy kod, nie model.", code: ["src/lib/server/service.ts", "src/lib/card.ts"] },
  { id: "locate", label: "locate", sub: "adres → działka", kind: "agent", x: X[3], y: 80, what: "Zamienia adres, współrzędne albo numer z obrębem na identyfikator działki. Model tylko wypisuje miejsce z wiadomości, szukają rejestry. Gdy pasuje kilka działek, pyta; gdy żadna, otwiera mapę.", code: ["src/lib/locate.ts", "src/lib/agent/place.ts"] },
  { id: "readCommand", label: "readCommand", sub: "co zrobić", kind: "agent", x: X[2], y: 170, what: "Pyta model, czego dotyczy wiadomość. Polecenia z przycisków rozpoznaje kod, bez modelu.", code: ["src/lib/agent/command.ts"] },
  { id: "extractZoning", label: "extractZoning", sub: "liczby z cytatami", kind: "agent", x: X[2], y: 260, what: "Pyta model o parametry i sprawdza, czy cytaty naprawdę są w uchwale. Bez planu miejscowego bierze dane z planu ogólnego.", code: ["src/lib/agent/zoning.ts"] },
  { id: "suggestSkill", label: "suggestSkill", sub: "wybór skilla", kind: "agent", x: X[2], y: 350, what: "Wybiera skill i podaje powód.", code: ["src/lib/agent/layout.ts"] },
  { id: "patchProject", label: "patchProject", sub: "zapis zmian", kind: "agent", x: X[2], y: 440, what: "Zapisuje życzenia, wybrany skill, ręczne zmiany i zatwierdzenie parametrów. Nie używa modelu.", code: ["src/lib/server/service.ts"] },
  { id: "runLayout", label: "runLayout", sub: "pętla z poprawkami", kind: "agent", x: X[2], y: 550, what: "Model proponuje układ, kod go sprawdza, a błędy wracają do modelu.", code: ["src/lib/agent/layout.ts"] },
  { id: "model", label: "Model językowy", sub: "MODEL w .env", kind: "model", x: X[3], y: 215, what: "Rozumie polecenia, czyta plan i proponuje układ. Nie mierzy działki i nie decyduje, czy układ jest zgodny z regułami.", code: ["src/lib/agent/model.ts"] },
  { id: "check", label: "checkLayout", sub: "prawo, plan, firma", kind: "agent", x: X[3], y: 590, what: "Sprawdza układ z prawem, planem i standardami firmy.", code: ["src/lib/rules/check.ts"] },
  { id: "sources", label: "Geoportal i miasto", sub: "rejestry w internecie", kind: "outside", x: X[4], y: 60, what: "Granice, budynki, plany i wysokości. Agent pyta je tylko wtedy, gdy działka nie jest jeszcze zapisana.", code: ["src/lib/sources/fetchParcel.ts"] },
  { id: "cache", label: "Zapisane działki", sub: "fixtures, .local/cache", kind: "storage", x: X[4], y: 130, what: "Działki pokazowe i pobrane wcześniej dane." },
  { id: "plan", label: "Uchwała planu", sub: "tekst z PDF", kind: "state", x: X[4], y: 270, what: "Tekst uchwały planu miejscowego. Po pierwszym pobraniu leży na dysku.", code: ["src/lib/sources/resolution.ts"] },
  { id: "store", label: "projects.sqlite", sub: "projekt działki", kind: "storage", x: X[4], y: 440, what: "Życzenia, parametry planu i warianty każdej działki, osobno dla każdej osoby.", code: ["src/lib/server/store.ts"] },
  { id: "skills", label: "Skille", sub: "reguły i priorytety", kind: "state", x: X[4], y: 560, what: "Pliki z regułami dla domu, bliźniaka, usług i ogrodu.", code: ["skills/garden/SKILL.md"] },
];
const edges: Edge[] = [
  ["user", "hub", "wiadomość"], ["user", "editor", "zatwierdzenie", "rare"], ["hub", "chat", "wiadomość"], ["hub", "editor", "ramka", "rare"], ["editor", "api", "zmiana"],
  ["chat", "loadCard", "identyfikator"], ["chat", "locate", "miejsce", "", 125], ["locate", "model", "treść wiadomości"], ["locate", "sources", "adres, punkt, numer"], ["chat", "readCommand", "treść"], ["chat", "extractZoning", "odczytaj plan"], ["chat", "suggestSkill", "dobierz skill"], ["chat", "patchProject", "życzenia"], ["chat", "runLayout", "ułóż, popraw"],
  ["api", "loadCard", "odświeżenie", "rare"], ["api", "extractZoning", "odczytaj plan"], ["api", "suggestSkill", "dobierz skill"], ["api", "patchProject", "parametry, ręczne zmiany"], ["api", "runLayout", "ułóż, popraw"],
  ["readCommand", "model", "wiadomość i stan działki"], ["extractZoning", "model", "tekst planu"], ["suggestSkill", "model", "lista skilli"], ["runLayout", "model", "działka, reguły, błędy"],
  ["loadCard", "sources", "pobranie", "rare"], ["loadCard", "cache", "zapisana działka"], ["extractZoning", "plan", "uchwała", "", 270], ["extractZoning", "store", "parametry", "", 340],
  ["suggestSkill", "skills", "opisy", "", 480], ["suggestSkill", "store", "skill", "", 390], ["patchProject", "store", "zmiany"],
  ["runLayout", "check", "układ"], ["runLayout", "skills", "reguły", "", 540], ["runLayout", "store", "warianty", "", 510],
];

export const GRAPH = {
  width: 1110, height: 640,
  groups: [
    { id: "screen", label: "Przeglądarka i hub", x: 10, y: 14, width: 196, height: 612 },
    { id: "server", label: "Agent działek · port 3020", x: 222, y: 14, width: 646, height: 612 },
    { id: "data", label: "Dane", x: 884, y: 14, width: 216, height: 612 },
  ],
  nodes,
  edges: edges.map(([from, to, label, rare, via]) => ({ from, to, label, secondary: !!rare, via })),
};
