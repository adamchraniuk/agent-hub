import { type AgentGraph, define } from "agent-graph";
import { say } from "language";
import { agentNames, isActive, type RunRecord, type RunStep } from "../contract";

const X = [108, 324, 544, 764, 992, 1212] as const;

export const hubGraph: AgentGraph = define({
  width: 1330, height: 640,
  groups: [
    { id: "browser", label: "Browser", x: 10, y: 14, width: 196, height: 612 },
    { id: "hub", label: "Hub · port 3040", x: 222, y: 14, width: 204, height: 612 },
    { id: "data", label: "Data", x: 442, y: 14, width: 204, height: 612 },
    { id: "worker", label: "Worker · its own program", x: 662, y: 14, width: 426, height: 390 },
    { id: "agents", label: "Agents · own services", x: 1104, y: 14, width: 216, height: 612 },
  ],
  nodes: [
    { id: "user", label: "You", sub: "write a message", kind: "actor", x: X[0], y: 80, what: "You write what you need. You can also choose the agent yourself." },
    { id: "chat", label: "Chat", sub: "Chat · useTalk", kind: "ui", x: X[0], y: 200, what: "Shows the agents' answers and cards, and the router's decision.", code: ["src/components/Chat.tsx", "src/components/useTalk.ts"] },
    { id: "panel", label: "Cards and window", sub: "the agents' data", kind: "ui", x: X[0], y: 340, what: "The hub draws the cards from data that the agent sends. The window that a click on a card opens is the agent's own screen in a frame: the plot editor or the invoices. Computer builds have no such screen, so the hub draws their comparison there from the card, and so it does with a text beside what it was before and with an order of office supplies. A result saved in the window comes from the agent by its key.", code: ["src/components/PcCard.tsx", "src/components/PcCompare.tsx", "src/components/TextCard.tsx", "src/components/TextCompare.tsx", "src/components/TextWindow.tsx", "src/components/MonthReportCard.tsx", "src/components/CompanyMessageCard.tsx", "src/components/NorthdeskCards.tsx", "src/components/NorthdeskOrder.tsx", "src/components/ShopWindow.tsx", "src/lib/northdeskShop.ts", "src/components/ArtifactWindow.tsx"] },
    { id: "pages", label: "Monitoring", sub: "load · runs · evals", kind: "ui", x: X[0], y: 500, what: "The pages where you watch the load, the times, the tokens and the costs, and rate the agents.", code: ["src/app/monitoring/page.tsx", "src/app/runs/page.tsx", "src/app/evals/page.tsx", "src/components/GraphsPage.tsx"] },
    { id: "chatRoute", label: "POST /api/chat", sub: "task and live view", kind: "route", x: X[1], y: 200, what: "Checks who writes and whose conversation it is, saves the task and puts it in the queue. A stream beside it shows the page the whole conversation live.", code: ["src/app/api/chat/route.ts", "src/lib/queue/tasks.ts", "src/lib/queue/watch.ts"] },
    { id: "auth", label: "Login", sub: "auth · 3050", kind: "route", x: X[1], y: 80, what: "A separate service with the accounts. The hub checks its signed token for each session, and the worker gets from it a token of the person it works for.", code: ["src/lib/access.ts", "src/proxy.ts"] },
    { id: "filesRoute", label: "/api/files", sub: "passed on, not kept", kind: "route", x: X[1], y: 412, what: "Says which files the agents take, and passes a file of a message on to its agent while it comes in. The hub keeps only its name and the number that the agent gave it.", code: ["src/app/api/files/route.ts", "src/lib/passFile.ts"] },
    { id: "queue", label: "Redis", sub: "queue · progress", kind: "storage", x: X[2], y: 200, what: "Keeps the tasks in a BullMQ queue, and everything an agent has written so far, so a page can come back in the middle of an answer.", code: ["src/lib/queue/redis.ts", "src/lib/queue/log.ts"] },
    { id: "worker", label: "Worker", sub: "up to 2 tasks at once", kind: "agent", x: X[3], y: 72, what: "Does the tasks from the queue, also after the page is closed, and takes each one only once. Choosing an agent and the hub's own answers have a separate queue, so the hub answers also when the agents are busy.", code: ["src/worker.ts", "src/lib/queue/work.ts", "src/lib/turn.ts"] },
    { id: "views", label: "/api/runs · evals", sub: "/api/graphs", kind: "route", x: X[1], y: 500, what: "Runs, marks, costs and numbers for the monitoring from the database, the places in use from the queue, graphs and eval results from the agents.", code: ["src/app/api/evals/route.ts", "src/app/api/monitoring/route.ts", "src/lib/store/monitoring.ts"] },
    { id: "rules", label: "Rules", sub: "no model", kind: "agent", x: X[3], y: 146, what: "An answer to a card, an agent chosen by hand, and a plot's number or coordinates need no model. The rules also take over when the router does not answer.", code: ["src/lib/router/rules.ts"] },
    { id: "router", label: "Router", sub: "ROUTER_MODEL", kind: "model", x: X[3], y: 222, what: "Chooses the agent, splits a message into matters for different agents, or asks back. It never answers by itself.", code: ["src/lib/router/index.ts"] },
    { id: "self", label: "The hub as an agent", sub: "HUB_MODEL", kind: "model", x: X[4], y: 374, what: "Answers questions about the team and its work, suggests who could do a task, and stops work on request. It knows only what the program tells it: who is up, what is in progress and what was done.", code: ["src/lib/hub.ts"] },
    { id: "db", label: "Postgres", sub: "schema hub", kind: "storage", x: X[2], y: 500, what: "Conversations, the log of tasks with the marks of answers, artifacts with their versions, and skills, each with its owner. A task is written here before any work starts. The accounts, the plots, the orders and the invoices are in the same database, each app in a schema of its own. The schema usage has one row for each model call.", code: ["src/lib/store/db.ts", "src/lib/store/artifacts.ts"] },
    { id: "to-northdesk", label: "Orders adapter", sub: "stream as it is", kind: "agent", x: X[4], y: 80, what: "Passes on the agent's stream unchanged, together with the confirmation card.", code: ["src/lib/agents/northdesk.ts"] },
    { id: "to-agents", label: "Shared adapter", sub: "one protocol", kind: "agent", x: X[4], y: 270, what: "Sends the message to POST /api/agent/chat and passes on steps, cards and text as they come.", code: ["src/lib/agents/protocol.ts", "src/lib/agents/registry.ts"] },
    { id: "northdesk", label: "Orders", sub: "northdesk · 3006", kind: "tool", x: X[5], y: 80, what: "The assistant of an office supplies wholesaler. It has its own chat, tools and back office." },
    { id: "pc-builder", label: "Computers", sub: "pc-builder · 3030", kind: "tool", x: X[5], y: 190, what: "Chooses parts, and code checks that they fit together." },
    { id: "parcel", label: "Plots", sub: "parcel-analysis · 3020", kind: "tool", x: X[5], y: 300, what: "Analyses a plot and lays out buildings or a garden on it." },
    { id: "writing", label: "Translation", sub: "writing-assistant · 3010", kind: "tool", x: X[5], y: 420, what: "Translates and corrects texts. It also works as a browser extension." },
    { id: "invoices", label: "Invoices", sub: "invoice-assistant · 3060", kind: "tool", x: X[5], y: 540, what: "Answers questions about the invoices of the companies of an accounting office and about what stands in them, prepares month reports and drafts messages to the companies. A person approves invoices and sends messages on its screen." },
  ],
  edges: [
    ["user", "chat", "message"], ["chat", "chatRoute", "message, live view"], ["chatRoute", "auth", "who writes"], ["chatRoute", "db", "task before the start"], ["chatRoute", "queue", "task, live progress"], ["queue", "worker", "task, progress"], ["worker", "rules", "last message"], ["rules", "router", "when rules are not enough"], ["worker", "db", "result and status"],
    ["rules", "to-northdesk", "part of the conversation"], ["rules", "to-agents", "part of the conversation"],
    ["router", "to-northdesk", "part of the conversation"], ["router", "to-agents", "part of the conversation"],
    ["rules", "self", "question to the hub"], ["router", "self", "question to the hub"], ["self", "db", "status of tasks"], ["self", "queue", "stop", "rare"],
    ["to-northdesk", "northdesk", "POST /api/chat"], ["to-agents", "pc-builder", "message"], ["to-agents", "parcel", "message"], ["to-agents", "writing", "message"], ["to-agents", "invoices", "message"],
    ["chat", "filesRoute", "files"], ["filesRoute", "invoices", "bytes of a file", "rare", 440], ["filesRoute", "parcel", "bytes of a file", "rare"], ["panel", "parcel", "editor in a frame"], ["panel", "invoices", "screen in a frame"],
    ["pages", "views", "read"], ["views", "db", "runs"], ["views", "to-agents", "graphs and evals", "rare", 420],
  ],
});

const endings = (): Partial<Record<RunRecord["status"], string>> => ({ ok: say("Odpowiedź wraca do czatu", "The answer goes back to the chat"), waiting: say("Karta czeka na Twoją decyzję", "A card waits for your decision"), aborted: say("Zatrzymane przez Ciebie", "Stopped by you"), interrupted: say("Praca przerwana", "Work interrupted") });

export function hubSteps(run: RunRecord): RunStep[] {
  const agent = run.agentId;
  const names = agentNames(say);
  const ending = endings()[run.status];
  const adapter = agent === "northdesk" ? "to-northdesk" : "to-agents";
  const start = [{ title: say("Zlecenie zapisane", "Task saved"), detail: run.request, path: ["user", "chat", "chatRoute", "db"] }, { title: say("Zadanie w kolejce", "Task in the queue"), path: ["chatRoute", "queue"] }];
  if (!run.route) return start;
  const byRule = run.route.by === "rule";
  const chooser = byRule ? ["rules"] : ["router", "rules"];
  const back = [...chooser, "worker", "queue", "chatRoute", "chat", "user"];
  const good = run.status === "ok" || run.status === "waiting";
  const known = [
    ...start,
    { title: say(`Decyzja: ${names[agent]}`, `Decision: ${names[agent]}`), detail: run.route.reason, path: ["queue", "worker", "rules", ...(byRule ? [] : ["router"])], ms: run.route.ms },
  ];
  if (isActive(run.status)) return known;
  return [
    ...known,
    ...(agent === "hub" ? [{ title: say("Hub odpowiada sam", "The hub answers by itself"), detail: run.error, ...(good ? {} : { tone: "error" as const }), path: [chooser[0]!, "self"] }, ...run.steps, { title: ending ?? say("Hub zgłosił błąd", "The hub reported an error"), path: ["self", ...back] }] : [
      { title: say(`Pracuje agent: ${names[agent]}`, `Agent at work: ${names[agent]}`), detail: say(`Kroki u agenta: ${run.steps.length}.`, `Steps at the agent: ${run.steps.length}.`), path: [chooser[0]!, adapter, agent] },
      { title: ending ?? say("Agent zgłosił błąd", "The agent reported an error"), detail: run.error, tone: good ? "ok" as const : "error" as const, path: [agent, adapter, ...back] },
    ]),
    { title: say("Wynik zapisany", "Result saved"), path: ["worker", "db"] },
  ];
}
