import { type AgentGraph, define } from "agent-graph";

const X = [108, 324, 544, 772, 992] as const;

export const GRAPH: AgentGraph = define({
  width: 1110, height: 640,
  groups: [
    { id: "screen", label: "Browser and hub", x: 10, y: 14, width: 196, height: 612 },
    { id: "server", label: "Plot agent · port 3020", x: 222, y: 14, width: 646, height: 612 },
    { id: "data", label: "Data", x: 884, y: 14, width: 216, height: 612 },
  ],
  nodes: [
    { id: "user", label: "You", sub: "describe and approve", kind: "actor", x: X[0], y: 80, what: "You write which plot it is and what to put on it. You approve the parameters of the plan." },
    { id: "hub", label: "Agent Hub", sub: "one chat for all agents", kind: "outside", x: X[0], y: 190, what: "A separate app on this computer. It passes on a message from the chat and shows the steps live." },
    { id: "editor", label: "Plot editor", sub: "drawing and parameters", kind: "ui", x: X[0], y: 440, what: "The drawing, sizes, quotes from the plan, moving things by hand and approving. For a garden also the plant palette, seasons, sun and the 3D walk, all computed in the browser. In the hub it is shown in a frame beside the chat.", code: ["src/components/Workspace.tsx"] },
    { id: "chat", label: "/api/agent/chat", sub: "chat for the hub", kind: "route", x: X[1], y: 190, what: "Turns a message into one of the commands: show, read the plan, lay out, revise, or answer a question.", code: ["src/app/api/agent/chat/route.ts", "src/lib/chat/turn.ts"] },
    { id: "files", label: "/api/agent/files", sub: "a file of a message", kind: "route", x: X[1], y: 80, what: "Takes a PDF or a photo, such as an extract from the land register. It stays in memory until it is read, at most an hour, and is never written down.", code: ["src/app/api/agent/files/route.ts", "src/lib/server/messageFiles.ts"] },
    { id: "readFile", label: "readFile", sub: "document → place", kind: "agent", x: X[3], y: 340, what: "Opens the file in a separate program and asks the model only where the plot lies: its number, precinct and town, never the owners. Code checks the form of each value and searches the registers.", code: ["src/lib/agent/document.ts", "../../packages/documents/src/index.ts"] },
    { id: "api", label: "Editor routes", sub: "zoning, layouts, revise…", kind: "route", x: X[1], y: 440, what: "Each button of the editor has a route. They lead to the same functions as the chat.", code: ["src/app/api/project/route.ts", "src/app/api/layouts/route.ts"] },
    { id: "loadCard", label: "loadCard", sub: "code measures", kind: "agent", x: X[2], y: 80, what: "Takes a saved plot or gets it from the public registers. Code computes the sizes, not the model.", code: ["src/lib/server/service.ts", "src/lib/card.ts"] },
    { id: "locate", label: "locate", sub: "address → plot", kind: "agent", x: X[3], y: 80, what: "Turns an address, coordinates or a number with its district into the plot's id. The model only picks the place out of the message, the registers search. When several plots match it asks; when none does, it opens a map.", code: ["src/lib/locate.ts", "src/lib/agent/place.ts"] },
    { id: "readCommand", label: "readCommand", sub: "what to do", kind: "agent", x: X[2], y: 170, what: "Asks the model what the message is about. Commands from buttons are recognised by code, without a model.", code: ["src/lib/agent/command.ts"] },
    { id: "extractZoning", label: "extractZoning", sub: "figures with quotes", kind: "agent", x: X[2], y: 260, what: "Asks the model for the parameters and checks that the quotes really are in the resolution. When the register gives no zone, a model first reads its symbol and the building lines from the official drawing. Without a local plan it takes the figures of the general plan.", code: ["src/lib/agent/zoning.ts", "src/lib/agent/drawing.ts"] },
    { id: "suggestSkill", label: "suggestSkill", sub: "chooses a skill", kind: "agent", x: X[2], y: 350, what: "Chooses a skill and gives the reason.", code: ["src/lib/agent/layout.ts"] },
    { id: "patchProject", label: "patchProject", sub: "saves changes", kind: "agent", x: X[2], y: 440, what: "Saves the wishes, the chosen skill, changes made by hand and the approval of the parameters. It uses no model.", code: ["src/lib/server/service.ts"] },
    { id: "runLayout", label: "runLayout", sub: "loop with corrections", kind: "agent", x: X[2], y: 550, what: "The model proposes a layout, code checks it, and the errors go back to the model.", code: ["src/lib/agent/layout.ts"] },
    { id: "model", label: "Language model", sub: "MODEL in .env", kind: "model", x: X[3], y: 215, what: "Understands commands, reads the plan and proposes a layout. It does not measure the plot or decide whether a layout follows the rules.", code: ["src/lib/agent/model.ts"] },
    { id: "check", label: "checkLayout", sub: "law, plan, company", kind: "agent", x: X[3], y: 590, what: "Checks a layout against the law, the plan and the company's standards.", code: ["src/lib/rules/check.ts"] },
    { id: "sources", label: "Geoportal and city", sub: "public registers", kind: "outside", x: X[4], y: 74, what: "Borders, buildings, plans and heights. The agent asks them only when the plot is not saved yet.", code: ["src/lib/sources/fetchParcel.ts"] },
    { id: "cache", label: "Saved plots", sub: "fixtures, .local/cache", kind: "storage", x: X[4], y: 144, what: "Demo plots and data fetched earlier." },
    { id: "plan", label: "Local plan", sub: "resolution and drawing", kind: "state", x: X[4], y: 270, what: "The text of the resolution and the part of the official drawing around the plot. After the first download they stay on disk.", code: ["src/lib/sources/resolution.ts", "src/lib/sources/planDrawing.ts"] },
    { id: "store", label: "Postgres", sub: "schema parcel", kind: "storage", x: X[4], y: 440, what: "Wishes, parameters of the plan and variants of each plot, separate for each person. Also the plant species with their looks and care data, the same for everybody. The database is shared by the whole system.", code: ["src/lib/server/store.ts", "src/lib/server/species.ts"] },
    { id: "skills", label: "Skills", sub: "rules and priorities", kind: "state", x: X[4], y: 560, what: "Files with the rules for a house, a semi-detached house, services and a garden.", code: ["skills/garden/SKILL.md"] },
  ],
  edges: [
    ["user", "hub", "message"], ["user", "editor", "approval", "rare"], ["hub", "chat", "message"], ["hub", "editor", "frame", "rare"], ["editor", "api", "change"],
    ["chat", "loadCard", "plot id"], ["chat", "locate", "place", "", 125], ["locate", "model", "the message"], ["locate", "sources", "address, point, number"], ["chat", "readCommand", "text"], ["hub", "files", "file"], ["files", "readFile", "bytes"], ["chat", "readFile", "file number"], ["readFile", "model", "pages"], ["chat", "extractZoning", "read the plan"], ["chat", "suggestSkill", "choose a skill"], ["chat", "patchProject", "wishes"], ["chat", "runLayout", "lay out, revise"],
    ["api", "loadCard", "refresh", "rare"], ["api", "extractZoning", "read the plan"], ["api", "suggestSkill", "choose a skill"], ["api", "patchProject", "parameters, manual changes"], ["api", "runLayout", "lay out, revise"],
    ["readCommand", "model", "message and plot status"], ["extractZoning", "model", "text and drawing of the plan"], ["suggestSkill", "model", "list of skills"], ["runLayout", "model", "plot, rules, errors"],
    ["loadCard", "sources", "download", "rare"], ["loadCard", "cache", "saved plot"], ["extractZoning", "plan", "resolution, drawing", "", 270], ["extractZoning", "store", "parameters", "", 340],
    ["suggestSkill", "skills", "descriptions", "", 480], ["suggestSkill", "store", "skill", "", 390], ["patchProject", "store", "changes"],
    ["runLayout", "check", "layout"], ["runLayout", "skills", "rules", "", 540], ["runLayout", "store", "variants", "", 510],
  ],
});
