import { type AgentGraph, define } from "agent-graph";

const X = [108, 324, 544, 772, 992] as const;

export const GRAPH: AgentGraph = define({
  width: 1110, height: 560,
  groups: [
    { id: "screens", label: "Browser and hub", x: 10, y: 14, width: 196, height: 532 },
    { id: "server", label: "Invoice assistant · ports 3060 and 3070", x: 222, y: 14, width: 646, height: 532 },
    { id: "data", label: "Data", x: 884, y: 14, width: 216, height: 532 },
  ],
  nodes: [
    { id: "user", label: "You", sub: "ask and decide", kind: "actor", x: X[0], y: 80, what: "You ask about the invoices of your office. Only you approve, reject, correct and close findings, on the screen." },
    { id: "hub", label: "Agent Hub", sub: "one chat for all agents", kind: "outside", x: X[0], y: 200, what: "A separate app on this computer. It passes on a message from the chat, with its files, and shows the steps and the card. This app also works without it." },
    { id: "screen", label: "Invoices", sub: "list, findings, decisions", kind: "ui", x: X[0], y: 440, what: "The app's own screen. In the hub it stands in a frame beside the chat and shows the company and the month of the answer. Alone it has a field to ask the agent.", code: ["web/src/components/Workspace.tsx", "web/src/components/Ask.tsx"] },
    { id: "guard", label: "Access", sub: "account, address", kind: "route", x: X[1], y: 80, what: "Checks the person with the login service. A guest gets to the agent only through the hub.", code: ["api/src/core/core.module.ts"] },
    { id: "chat", label: "/api/agent/chat", sub: "one answer", kind: "route", x: X[1], y: 200, what: "Reads the question, lets the program find the facts, and lets the model put them into words. When the message has files, it first waits until they are read, and code says what became of each. It decides about no invoice and sends nothing. It keeps the draft of a message to a company and, the first time that somebody asks about the contents of earlier invoices, their passages.", code: ["api/src/agent/agent.service.ts"] },
    { id: "files", label: "/api/agent/files", sub: "a file of a message", kind: "route", x: X[1], y: 320, what: "Takes a file from the chat. It becomes the same import as one from the dialog on the screen: a worker reads it, with the model when it is a PDF or a picture, and the invoice then waits for a person.", code: ["api/src/agent/agent.controller.ts", "api/src/imports/imports.service.ts"] },
    { id: "api", label: "Routes of the screen", sub: "invoices, findings, messages", kind: "route", x: X[1], y: 440, what: "What a person does by clicking: import, add a company, approve, reject, close a finding, edit and send a message. The agent cannot reach them. From a chat only a file can come in, and it waits for a person like any other.", code: ["api/src/invoices/invoices.controller.ts", "api/src/messages/messages.controller.ts"] },
    { id: "readQuestion", label: "readQuestion", sub: "message → filter", kind: "agent", x: X[2], y: 80, what: "Asks the model to turn the message into a fixed form: what is wanted, the company, the month, the grouping. Every field of it is only a filter.", code: ["api/src/agent/question.ts"] },
    { id: "answers", label: "answers", sub: "code finds and counts", kind: "agent", x: X[2], y: 200, what: "One function for each thing that a person may want. It gives the facts in words of its own and the card. A month report and a message to a company are cards that the hub keeps as artifacts. Requests for a decision or for tax advice end here with a fixed answer.", code: ["api/src/agent/answers.ts"] },
    { id: "writeAnswer", label: "writeAnswer", sub: "facts → words", kind: "agent", x: X[2], y: 320, what: "Gives the model only the facts or the passages that were found, the message and the user's skills, and asks for a short answer in the language of the message. A letter to a company is written the same way, from the matters that it is about, and a shorter one from the saved draft with the edits of the person.", code: ["api/src/agent/write.ts", "api/src/messages/letter.ts", "api/src/messages/compose.ts"] },
    { id: "books", label: "Invoices and findings", sub: "the same as on the screen", kind: "agent", x: X[2], y: 440, what: "Reads the invoices, counts the findings and makes the month report with the same code as the screen. It also saves the draft of a message; an invoice is never changed from here.", code: ["api/src/invoices/invoices.service.ts", "api/src/findings/find.ts", "api/src/reports/report.ts", "api/src/messages/messages.service.ts"] },
    { id: "model", label: "Language model", kind: "model", x: X[3], y: 80, what: "Understands the question and writes the answer, from ready facts or from at most eight passages of the documents. During an import it reads a whole PDF or picture. It has no tools and counts nothing.", code: ["api/src/core/model.ts"] },
    { id: "search", label: "search", sub: "passages of documents", kind: "agent", x: X[3], y: 200, what: "For a question about what stands in the documents. Finds the lines and the texts of invoices that have the words of the question in any of their Polish forms, puts the best first and passes on at most eight. The model may answer only from them. Without embeddings.", code: ["api/src/contents/contents.service.ts", "api/src/contents/words.ts", "api/src/agent/contents.ts"] },
    { id: "check", label: "strangeNumber", sub: "each number and claim", kind: "agent", x: X[3], y: 320, what: "Compares every amount, date, count and invoice number in the answer with the facts. One that is not there, a claim that something was done, advice or a sentence in another language stops the answer, and the program's own words are shown. A letter must also name every matter. One that should be shorter and is not goes back once.", code: ["api/src/agent/guard.ts"] },
    { id: "store", label: "Postgres", sub: "schema invoices", kind: "storage", x: X[4], y: 440, what: "Companies, invoices with lines, passages of their documents, original files, imports, closed findings and messages to companies, separate for each person.", code: ["api/src/core/database.ts"] },
  ],
  edges: [
    ["user", "hub", "message"], ["user", "screen", "decisions", "rare"], ["hub", "guard", "message"], ["hub", "screen", "frame", "rare"], ["hub", "files", "file"], ["screen", "guard", "request", "rare"],
    ["guard", "chat", "message"], ["guard", "api", "click", "rare"], ["chat", "readQuestion", "message"], ["chat", "answers", "question"], ["chat", "writeAnswer", "facts"], ["chat", "books", "whose office"],
    ["readQuestion", "model", "message, names"], ["writeAnswer", "model", "facts, message"], ["answers", "books", "filter"], ["answers", "search", "words"], ["search", "store", "words, own office"], ["writeAnswer", "check", "answer"], ["check", "chat", "answer or refusal"],
    ["books", "store", "read, save a draft"], ["files", "store", "import", "rare", 380], ["api", "store", "changes", "rare", 510],
  ],
});

export const liveGraph = (model: string): AgentGraph => ({ ...GRAPH, nodes: GRAPH.nodes.map((node) => (node.id === "model" ? { ...node, sub: model || "not set" } : node)) });
