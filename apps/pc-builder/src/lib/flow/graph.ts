import { type AgentGraph, define } from "agent-graph";

const X = [108, 324, 544, 772, 992] as const;

export const GRAPH: AgentGraph = define({
  width: 1110, height: 820,
  groups: [
    { id: "browser", label: "Your browser", x: 10, y: 10, width: 196, height: 490 },
    { id: "server", label: "Server on this computer", x: 222, y: 10, width: 646, height: 800 },
    { id: "files", label: "Files in the repository", x: 884, y: 10, width: 216, height: 470 },
  ],
  nodes: [
    { id: "user", label: "You", sub: "description and budget", kind: "actor", x: X[0], y: 75, what: "You write what the computer is for and how much you can spend." },
    { id: "screen", label: "Builder", sub: "form and builds", kind: "ui", x: X[0], y: 195, what: "Shows the needs, two builds and the result of the check. After each change you make it computes the rules and the total by itself, without asking the server.", code: ["src/components/Workspace.tsx"] },
    { id: "tab", label: "Tab storage", sub: "until the tab closes", kind: "state", x: X[0], y: 335, what: "The description, the builds and the last run. They are gone when the tab closes. The server does not save them.", code: ["src/components/storage.ts"] },
    { id: "my-prices", label: "My prices", sub: "stay in the browser", kind: "state", x: X[0], y: 455, what: "Your prices from Polish shops. They come before the estimates and go with every request.", code: ["src/components/storage.ts"] },
    { id: "hub", label: "Agent Hub", sub: "one chat for all agents", kind: "outside", x: X[0], y: 565, what: "A separate app on this computer. It passes on a message from the chat and gets live steps and finished cards of builds. This app also works without it." },
    { id: "guard", label: "Request guard", sub: "account and address", kind: "route", x: X[1], y: 75, what: "Refuses requests from other sites and addresses, and from people without an account. A guest gets in only through the hub. It also sets a strict content policy.", code: ["src/proxy.ts"] },
    { id: "api-needs", label: "/api/needs", sub: "reads the needs", kind: "route", x: X[1], y: 195, what: "Takes a description of at most 2000 characters.", code: ["src/app/api/needs/route.ts"] },
    { id: "api-builds", label: "/api/builds", sub: "two new builds", kind: "route", x: X[1], y: 335, what: "Takes the needs, the parts you already have, and your prices.", code: ["src/app/api/builds/route.ts"] },
    { id: "api-revise", label: "/api/revise", sub: "fits your changes", kind: "route", x: X[1], y: 455, what: "Takes a build after your changes. The parts that you chose are locked.", code: ["src/app/api/revise/route.ts"] },
    { id: "api-agent", label: "/api/agent", sub: "chat for the hub", kind: "route", x: X[1], y: 565, what: "Takes a message from the hub and answers with a stream: steps, cards and text.", code: ["src/app/api/agent/chat/route.ts"] },
    { id: "api-budgets", label: "/api/budgets", sub: "what if more or less", kind: "route", x: X[1], y: 665, what: "Takes a build from the screen and gives back one for every amount of the slider. The model is not asked.", code: ["src/app/api/budgets/route.ts"] },
    { id: "api-state", label: "/api/state", sub: "data for the start", kind: "route", x: X[1], y: 765, what: "Sends the catalogue, the dates of the prices, the guides, the model's name and the results of the evaluation.", code: ["src/app/api/state/route.ts"] },
    { id: "readNeeds", label: "readNeeds", sub: "description → fields", kind: "agent", x: X[2], y: 195, what: "Asks the model for the fields of the form, keeps the numbers within reason and looks for your parts in the catalogue.", code: ["src/lib/agent/needs.ts"] },
    { id: "propose", label: "proposeBuild", sub: "up to 3 corrections", kind: "agent", x: X[2], y: 335, what: "The agent loop: the model chooses, code checks, and the errors go back to the model. The best attempt wins.", code: ["src/lib/agent/build.ts"] },
    { id: "readCommand", label: "readCommand", sub: "change, new, question", kind: "agent", x: X[2], y: 445, what: "Asks the model what the next chat message is about: a change of a build, a new computer, or a question about one that is ready.", code: ["src/lib/agent/command.ts"] },
    { id: "cheapest", label: "cheapestBuild", sub: "is the budget enough", kind: "agent", x: X[2], y: 555, what: "Looks for the cheapest build that meets the needs. When the budget is too small, the model is not asked.", code: ["src/lib/cheapest.ts"] },
    { id: "budgets", label: "budgetsOf", sub: "the same for other budgets", kind: "agent", x: X[2], y: 665, what: "Counts a build for every amount of the slider, without the model. It starts from the person's own build and changes as few parts as it can. What is worth paying for comes from the guides.", code: ["src/lib/budgets.ts", "src/lib/trial.ts"] },
    { id: "model", label: "Language model", kind: "model", x: X[3], y: 75, what: "Chooses parts and writes the reasons. It has no tools and no access to files. One line in .env changes it.", code: ["src/lib/agent/model.ts"] },
    { id: "queue", label: "Model queue", sub: "at most 2 at once", kind: "agent", x: X[3], y: 195, what: "Lets at most two questions go at once. The others wait. One person has one piece of work at a time, and at most ten people are served or wait.", code: ["src/lib/server/places.ts"] },
    { id: "candidates", label: "candidates", sub: "what the model sees", kind: "agent", x: X[3], y: 315, what: "Removes parts that break a rule by themselves or do not fit the fixed ones.", code: ["src/lib/agent/build.ts"] },
    { id: "rules", label: "checkBuild", sub: "rules, total, budget", kind: "agent", x: X[3], y: 435, what: "The only place that says \"it fits\". Missing data gives \"to be checked\".", code: ["src/lib/rules.ts"] },
    { id: "claims", label: "withoutClaims", sub: "cleans the model's texts", kind: "agent", x: X[3], y: 555, what: "Cuts out the model's sentences about prices and fit, because code decides about those.", code: ["src/lib/agent/build.ts"] },
    { id: "skills", label: "Guides", sub: "games, video, office", kind: "state", x: X[4], y: 255, what: "What to spend more on, where to save, and the minimum for each use.", code: ["skills/gaming/SKILL.md"] },
    { id: "catalog", label: "Parts catalogue", kind: "state", x: X[4], y: 325, what: "Real parts with their specifications and a link to the source.", code: ["catalog/parts.json"] },
    { id: "price-info", label: "Price date and rate", kind: "state", x: X[4], y: 435, what: "The week of the prices and the exchange rate of the Polish central bank. The page warns when they are over two weeks old.", code: ["catalog/prices.json"] },
    { id: "refresh", label: "bun run prices", sub: "you start it by hand", kind: "agent", x: X[4], y: 545, what: "Gets a new week of prices and turns them into złoty with VAT.", code: ["scripts/prices.ts"] },
    { id: "sources", label: "Pricify and NBP", sub: "US prices, rate", kind: "outside", x: X[4], y: 665, what: "Open data on the internet. The app does not connect to them while it works.", code: ["NOTICE.md"] },
  ],
  edges: [
    ["user", "screen", "description, choices"], ["screen", "tab", "current work"], ["screen", "my-prices", "own prices"], ["screen", "guard", "request"],
    ["guard", "api-needs", "description"], ["guard", "api-builds", "needs"], ["guard", "api-revise", "changed build"], ["guard", "api-state", "start"],
    ["hub", "guard", "message"], ["guard", "api-agent", "message"], ["api-agent", "readCommand", "next message"], ["api-agent", "readNeeds", "description"], ["api-agent", "propose", "needs"], ["api-agent", "cheapest", "needs"], ["readCommand", "queue", "question"],
    ["api-needs", "readNeeds", "description"], ["readNeeds", "queue", "question"], ["queue", "model", "prompt, answer"],
    ["api-builds", "propose", "needs"], ["api-builds", "cheapest", "needs"], ["api-revise", "propose", "locked parts"], ["api-revise", "cheapest", "locked parts"],
    ["propose", "queue", "question"], ["propose", "candidates", "needs"], ["propose", "rules", "build"], ["propose", "claims", "reasons"], ["propose", "skills", "guide", "", 255],
    ["candidates", "catalog", "parts"], ["candidates", "rules", "single parts"], ["cheapest", "rules", "build"], ["guard", "api-budgets", "a build"], ["api-budgets", "budgets", "other budgets"], ["api-agent", "budgets", "other budgets"], ["budgets", "rules", "builds"],
    ["api-state", "price-info", "dates", "rare", 765], ["refresh", "sources", "download", "rare"], ["refresh", "price-info", "new prices", "rare"],
  ],
});

/** The graph with what is true now: the model in use, and the size and dates of the data. */
export function liveGraph(now: { model: string; parts: number; pricesTo: string }): AgentGraph {
  const sub: Record<string, string> = { model: now.model || "not set", catalog: `${now.parts} real parts`, "price-info": `until ${now.pricesTo}` };
  return { ...GRAPH, nodes: GRAPH.nodes.map((n) => (sub[n.id] ? { ...n, sub: sub[n.id] } : n)) };
}
