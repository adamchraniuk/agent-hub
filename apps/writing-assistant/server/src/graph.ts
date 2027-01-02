import { type AgentGraph, define } from "agent-graph";

const X = [108, 324, 544, 772] as const;

export const GRAPH: AgentGraph = define({
  width: 890, height: 540,
  groups: [
    { id: "screen", label: "Browser and hub", x: 10, y: 14, width: 196, height: 512 },
    { id: "server", label: "Writing assistant · port 3010", x: 222, y: 14, width: 658, height: 512 },
  ],
  nodes: [
    { id: "user", label: "You", sub: "text and command", kind: "actor", x: X[0], y: 80, what: "You select a text on a page, or paste it into the chat." },
    { id: "hub", label: "Agent Hub", sub: "one chat for all agents", kind: "outside", x: X[0], y: 200, what: "A separate app on this computer. It passes on a message from the chat and shows the result." },
    { id: "extension", label: "Chrome extension", sub: "menu and bubble", kind: "ui", x: X[0], y: 330, what: "Sends the selected text and shows the result in a bubble. It replaces the text on the page only after a click.", code: ["extension/src/background.ts", "extension/src/bubble.ts"] },
    { id: "chat", label: "/api/agent/chat", sub: "chat for the hub", kind: "route", x: X[1], y: 200, what: "Answers only programs on this computer that show a person's token, never websites.", code: ["server/src/chat.ts"] },
    { id: "api", label: "/api/translate, correct", sub: "for the extension only", kind: "route", x: X[1], y: 330, what: "Two routes of the extension, for people with an account. They lead to the same functions as the chat.", code: ["server/src/app.ts"] },
    { id: "readCommand", label: "readCommand", sub: "what to do with a text", kind: "agent", x: X[2], y: 80, what: "The model says which words are the command. Code cuts out the text itself, so not a letter of it changes.", code: ["server/src/harness/command.ts"] },
    { id: "translate", label: "translate", sub: "PL ↔ EN", kind: "agent", x: X[2], y: 200, what: "One question to the model, and one correction when code finds something missing.", code: ["server/src/harness/translate.ts"] },
    { id: "correct", label: "correct", sub: "changes with reasons", kind: "agent", x: X[2], y: 330, what: "The model corrects the text, and code makes the list of changes from the difference between the versions.", code: ["server/src/harness/correct.ts", "server/src/harness/diff.ts"] },
    { id: "rewrite", label: "rewrite", sub: "shorter or formal", kind: "agent", x: X[2], y: 460, what: "The same text in fewer words or in an official tone. One question to the model, and one more when code finds something lost or added.", code: ["server/src/harness/rewrite.ts"] },
    { id: "fixes", label: "fixes", sub: "what the person takes", kind: "agent", x: X[1], y: 460, what: "A person leaves some of the changes. Code counts the text again from the last card, without the model.", code: ["server/src/harness/fixes.ts"] },
    { id: "model", label: "Language model", sub: "TRANSLATE_MODEL", kind: "model", x: X[3], y: 80, what: "Translates, corrects and rewrites. It has no tools.", code: ["server/src/llm.ts"] },
    { id: "checks", label: "checks", sub: "numbers, links, names", kind: "agent", x: X[3], y: 200, what: "Checks that the result has every number, address and name of the original.", code: ["server/src/harness/checks.ts"] },
    { id: "rules", label: "Rules and glossary", sub: "files in rules/", kind: "state", x: X[3], y: 330, what: "The rules of translating, correcting and rewriting, and the names that must not change.", code: ["rules/rules.md", "rules/glossary.json"] },
  ],
  edges: [
    ["user", "hub", "message"], ["user", "extension", "selection"], ["hub", "chat", "message"], ["extension", "api", "selected text"],
    ["chat", "readCommand", "message"], ["chat", "translate", "text"], ["chat", "correct", "text"], ["api", "translate", "text"], ["api", "correct", "text"],
    ["readCommand", "model", "message"], ["translate", "model", "text"], ["correct", "model", "text"], ["translate", "checks", "result"], ["correct", "checks", "each change"], ["translate", "rules", "rules"], ["correct", "rules", "rules"],
    ["chat", "rewrite", "text"], ["rewrite", "model", "text"], ["rewrite", "checks", "result"], ["rewrite", "rules", "rules"], ["chat", "fixes", "choice"], ["fixes", "checks", "result", "", 265],
  ],
});
