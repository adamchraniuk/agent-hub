import { AGENT_NAMES, isActive, type AgentGraph, type RunRecord, type RunStep } from "../contract";
import { define } from "./define";

const X = [108, 324, 544, 764, 992, 1212] as const;

export const hubGraph: AgentGraph = define({
  width: 1330, height: 590,
  groups: [
    { id: "browser", label: "Przeglądarka", x: 10, y: 14, width: 196, height: 562 },
    { id: "hub", label: "Hub · port 3040", x: 222, y: 14, width: 204, height: 562 },
    { id: "data", label: "Dane", x: 442, y: 14, width: 204, height: 562 },
    { id: "worker", label: "Worker · osobny program", x: 662, y: 14, width: 426, height: 390 },
    { id: "agents", label: "Agenci · osobne usługi", x: 1104, y: 14, width: 216, height: 562 },
  ],
  nodes: [
    { id: "user", label: "Ty", sub: "piszesz po polsku", kind: "actor", x: X[0], y: 80, what: "Piszesz, czego potrzebujesz. Możesz też sam wybrać agenta." },
    { id: "chat", label: "Czat", sub: "Chat · useTalk", kind: "ui", x: X[0], y: 200, what: "Pokazuje odpowiedzi i karty agentów oraz decyzję routera.", code: ["src/components/Chat.tsx", "src/components/useTalk.ts"] },
    { id: "panel", label: "Karty i edytor działki", sub: "dane agentów", kind: "ui", x: X[0], y: 340, what: "Karty rysuje hub z gotowych danych agenta. Panel działki to edytor samego agenta, pokazany w ramce.", code: ["src/components/PcCard.tsx", "src/components/TextCard.tsx", "src/components/ParcelPanel.tsx"] },
    { id: "pages", label: "Podgląd", sub: "przebiegi · oceny · grafy", kind: "ui", x: X[0], y: 500, what: "Strony, na których obserwujesz i oceniasz agentów.", code: ["src/app/runs/page.tsx", "src/app/evals/page.tsx", "src/components/GraphsPage.tsx"] },
    { id: "chatRoute", label: "POST /api/chat", sub: "zlecenie i podgląd", kind: "route", x: X[1], y: 200, what: "Sprawdza, kto pisze i czyja to rozmowa, zapisuje zlecenie i oddaje je do kolejki. Obok działa strumień, który pokazuje stronie całą rozmowę na żywo.", code: ["src/app/api/chat/route.ts", "src/lib/queue/tasks.ts", "src/lib/queue/watch.ts"] },
    { id: "auth", label: "Logowanie", sub: "auth · 3050", kind: "route", x: X[1], y: 80, what: "Osobna usługa z kontami. Hub sprawdza jej podpisany token przy każdym zapytaniu, a worker dostaje od niej token osoby, dla której pracuje.", code: ["src/lib/access.ts", "src/proxy.ts"] },
    { id: "queue", label: "Redis", sub: "kolejka · postęp", kind: "storage", x: X[2], y: 200, what: "Trzyma zadania w kolejce BullMQ i wszystko, co agent już napisał, dlatego strona może wrócić w połowie odpowiedzi.", code: ["src/lib/queue/redis.ts", "src/lib/queue/log.ts"] },
    { id: "worker", label: "Worker", sub: "do 2 zadań naraz", kind: "agent", x: X[3], y: 64, what: "Wybór agenta i odpowiedzi huba mają osobną kolejkę, więc hub odpowiada także wtedy, gdy agenci są zajęci. Wykonuje zadania z kolejki, także po zamknięciu strony. Każde zadanie bierze tylko raz.", code: ["src/worker.ts", "src/lib/queue/work.ts", "src/lib/turn.ts"] },
    { id: "views", label: "/api/runs · evals", sub: "/api/graphs", kind: "route", x: X[1], y: 500, what: "Przebiegi z bazy huba, a oceny i grafy z projektów agentów.", code: ["src/app/api/evals/route.ts"] },
    { id: "rules", label: "Reguły", sub: "bez modelu", kind: "agent", x: X[3], y: 136, what: "Odpowiedź na kartę, ręczny wybór agenta oraz numer albo współrzędne działki nie potrzebują modelu. Reguły są też zapasem, gdy router nie odpowie.", code: ["src/lib/router/rules.ts"] },
    { id: "router", label: "Router", sub: "ROUTER_MODEL", kind: "model", x: X[3], y: 212, what: "Wybiera agenta, dzieli wiadomość na sprawy dla różnych agentów albo dopytuje. Sam nigdy nie odpowiada.", code: ["src/lib/router/index.ts"] },
    { id: "self", label: "Hub jako agent", sub: "HUB_MODEL", kind: "model", x: X[4], y: 374, what: "Odpowiada na pytania o zespół i jego pracę, proponuje, komu zlecić sprawę, i zatrzymuje pracę na prośbę. Zna tylko to, co poda mu program: kto działa, co jest w toku i co już zrobiono.", code: ["src/lib/hub.ts"] },
    { id: "db", label: "hub.sqlite", sub: "rozmowy i zlecenia", kind: "storage", x: X[2], y: 500, what: "Rozmowy, dziennik zleceń i oceny odpowiedzi, każde ze swoim właścicielem. Zlecenie jest tu wpisane, zanim ruszy praca.", code: ["src/lib/store/db.ts"] },
    { id: "to-northdesk", label: "Adapter zamówień", sub: "strumień bez zmian", kind: "agent", x: X[4], y: 80, what: "Przekazuje strumień agenta bez zmian, razem z kartą potwierdzenia.", code: ["src/lib/agents/northdesk.ts"] },
    { id: "to-agents", label: "Wspólny adapter", sub: "jeden protokół", kind: "agent", x: X[4], y: 270, what: "Wysyła wiadomość na POST /api/agent/chat i przekazuje kroki, karty i tekst w chwili, gdy przychodzą.", code: ["src/lib/agents/protocol.ts", "src/lib/agents/registry.ts"] },
    { id: "northdesk", label: "Zamówienia", sub: "northdesk · 3006", kind: "tool", x: X[5], y: 80, what: "Asystent hurtowni. Ma własny czat, narzędzia i back office." },
    { id: "pc-builder", label: "Komputery", sub: "pc-builder · 3030", kind: "tool", x: X[5], y: 200, what: "Dobiera części, a kod sprawdza, czy do siebie pasują." },
    { id: "parcel", label: "Działki", sub: "parcel-analysis · 3020", kind: "tool", x: X[5], y: 340, what: "Analizuje działkę i układa na niej zabudowę albo ogród." },
    { id: "writing", label: "Tłumaczenie i korekta", sub: "writing-assistant · 3010", kind: "tool", x: X[5], y: 500, what: "Tłumaczy i poprawia teksty. Działa też jako wtyczka w przeglądarce." },
  ],
  edges: [
    ["user", "chat", "wiadomość"], ["chat", "chatRoute", "cała rozmowa"], ["chatRoute", "auth", "kto pisze"], ["chatRoute", "db", "zlecenie przed startem"], ["chatRoute", "queue", "zadanie, podgląd postępu"], ["queue", "worker", "zadanie, postęp"], ["worker", "rules", "ostatnia wiadomość"], ["rules", "router", "gdy reguły nie wystarczą"], ["worker", "db", "wynik i stan"],
    ["rules", "to-northdesk", "część rozmowy"], ["rules", "to-agents", "część rozmowy"],
    ["router", "to-northdesk", "część rozmowy"], ["router", "to-agents", "część rozmowy"],
    ["rules", "self", "pytanie do huba"], ["router", "self", "pytanie do huba"], ["self", "db", "stan zadań"], ["self", "queue", "zatrzymanie", "rare"],
    ["to-northdesk", "northdesk", "POST /api/chat"], ["to-agents", "pc-builder", "wiadomość"], ["to-agents", "parcel", "wiadomość"], ["to-agents", "writing", "wiadomość"],
    ["panel", "parcel", "edytor w ramce"],
    ["pages", "views", "odczyt"], ["views", "db", "przebiegi"], ["views", "to-agents", "grafy i oceny", "rare", 420],
  ],
});

const ENDING: Partial<Record<RunRecord["status"], string>> = { ok: "Odpowiedź wraca do czatu", waiting: "Karta czeka na Twoją decyzję", aborted: "Zatrzymane przez Ciebie", interrupted: "Praca przerwana" };

export function hubSteps(run: RunRecord): RunStep[] {
  const agent = run.agentId;
  const adapter = agent === "northdesk" ? "to-northdesk" : "to-agents";
  const start = [{ title: "Zlecenie zapisane", detail: run.request, path: ["user", "chat", "chatRoute", "db"] }, { title: "Zadanie w kolejce", path: ["chatRoute", "queue"] }];
  if (!run.route) return start;
  const byRule = run.route.by === "rule";
  const chooser = byRule ? ["rules"] : ["router", "rules"];
  const back = [...chooser, "worker", "queue", "chatRoute", "chat", "user"];
  const good = run.status === "ok" || run.status === "waiting";
  const known = [
    ...start,
    { title: `Decyzja: ${AGENT_NAMES[agent]}`, detail: run.route.reason, path: ["queue", "worker", "rules", ...(byRule ? [] : ["router"])], ms: run.route.ms },
  ];
  if (isActive(run.status)) return known;
  return [
    ...known,
    ...(agent === "hub" ? [{ title: "Hub odpowiada sam", detail: run.error, ...(good ? {} : { tone: "error" as const }), path: [chooser[0]!, "self"] }, ...run.steps, { title: ENDING[run.status] ?? "Hub zgłosił błąd", path: ["self", ...back] }] : [
      { title: `Pracuje agent: ${AGENT_NAMES[agent]}`, detail: `Kroki u agenta: ${run.steps.length}.`, path: [chooser[0]!, adapter, agent] },
      { title: ENDING[run.status] ?? "Agent zgłosił błąd", detail: run.error, tone: good ? "ok" as const : "error" as const, path: [agent, adapter, ...back] },
    ]),
    { title: "Wynik zapisany", path: ["worker", "db"] },
  ];
}
