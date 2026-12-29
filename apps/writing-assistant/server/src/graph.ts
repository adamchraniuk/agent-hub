const X = [108, 324, 544, 772] as const;
type Node = { id: string; label: string; sub: string; kind: "actor" | "ui" | "route" | "agent" | "model" | "state" | "outside"; x: number; y: number; what: string; code?: string[] };

const nodes: Node[] = [
  { id: "user", label: "Ty", sub: "tekst i polecenie", kind: "actor", x: X[0], y: 80, what: "Zaznaczasz tekst na stronie albo wklejasz go w czacie." },
  { id: "hub", label: "Agent Hub", sub: "wspólny czat agentów", kind: "outside", x: X[0], y: 200, what: "Osobna aplikacja na tym komputerze. Przekazuje wiadomość z czatu i pokazuje wynik." },
  { id: "extension", label: "Wtyczka Chrome", sub: "menu i dymek", kind: "ui", x: X[0], y: 330, what: "Wysyła zaznaczony tekst i pokazuje wynik w dymku. Zamienia tekst na stronie dopiero po kliknięciu.", code: ["extension/src/background.ts", "extension/src/bubble.ts"] },
  { id: "chat", label: "/api/agent/chat", sub: "czat dla huba", kind: "route", x: X[1], y: 200, what: "Odpowiada tylko programom z tego komputera, które pokażą token osoby, nigdy stronom internetowym.", code: ["server/src/chat.ts"] },
  { id: "api", label: "/api/translate, correct", sub: "tylko dla wtyczki", kind: "route", x: X[1], y: 330, what: "Dwa adresy wtyczki, dla osób z kontem. Prowadzą do tych samych funkcji co czat.", code: ["server/src/app.ts"] },
  { id: "readCommand", label: "readCommand", sub: "co zrobić z tekstem", kind: "agent", x: X[2], y: 80, what: "Model mówi, które słowa są poleceniem. Sam tekst wycina kod, więc nie zmieni się ani litera.", code: ["server/src/harness/command.ts"] },
  { id: "translate", label: "translate", sub: "PL ↔ EN", kind: "agent", x: X[2], y: 200, what: "Jedno pytanie do modelu, a gdy kod znajdzie brak, jedna poprawka.", code: ["server/src/harness/translate.ts"] },
  { id: "correct", label: "correct", sub: "poprawki z powodami", kind: "agent", x: X[2], y: 330, what: "Model poprawia tekst, a listę zmian liczy kod z różnicy między wersjami.", code: ["server/src/harness/correct.ts", "server/src/harness/diff.ts"] },
  { id: "model", label: "Model językowy", sub: "TRANSLATE_MODEL", kind: "model", x: X[3], y: 80, what: "Tłumaczy i poprawia. Nie ma narzędzi.", code: ["server/src/llm.ts"] },
  { id: "checks", label: "checks", sub: "liczby, adresy, nazwy", kind: "agent", x: X[3], y: 200, what: "Sprawdza, czy wynik ma każdą liczbę, adres i nazwę z oryginału.", code: ["server/src/harness/checks.ts"] },
  { id: "rules", label: "Zasady i słownik", sub: "pliki w rules/", kind: "state", x: X[3], y: 330, what: "Zasady tłumaczenia i poprawiania oraz nazwy, których nie wolno zmienić.", code: ["rules/rules.md", "rules/glossary.json"] },
];
const edges: [from: string, to: string, label: string][] = [
  ["user", "hub", "wiadomość"], ["user", "extension", "zaznaczenie"], ["hub", "chat", "wiadomość"], ["extension", "api", "zaznaczony tekst"],
  ["chat", "readCommand", "wiadomość"], ["chat", "translate", "tekst"], ["chat", "correct", "tekst"], ["api", "translate", "tekst"], ["api", "correct", "tekst"],
  ["readCommand", "model", "wiadomość"], ["translate", "model", "tekst"], ["correct", "model", "tekst"], ["translate", "checks", "wynik"], ["correct", "checks", "każda zmiana"], ["translate", "rules", "zasady"], ["correct", "rules", "zasady"],
];

/** Drawn by Agent Hub. x and y are the centre of a box. */
export const GRAPH = {
  width: 890, height: 410,
  groups: [
    { id: "screen", label: "Przeglądarka i hub", x: 10, y: 14, width: 196, height: 382 },
    { id: "server", label: "Asystent tekstu · port 3010", x: 222, y: 14, width: 658, height: 382 },
  ],
  nodes,
  edges: edges.map(([from, to, label]) => ({ from, to, label })),
};
