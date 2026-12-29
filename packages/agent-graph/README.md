# agent-graph

Draws how an agent works and replays its runs. The hub, pc-builder and Northdesk use the same drawing, so a graph looks and behaves the same everywhere. Texts in a graph are in English, whatever the language of the app.

```tsx
import { define, hops, problems } from "agent-graph";
import { GraphCanvas } from "agent-graph/react";   // or "agent-graph/vue"
import "agent-graph/style.css";

const graph = define({
  width: 420, height: 200,
  groups: [{ id: "server", label: "Server", x: 222, y: 10, width: 196, height: 180 }],
  nodes: [
    { id: "user", label: "You", kind: "actor", x: 108, y: 100 },
    { id: "api", label: "/api/chat", sub: "the message", kind: "route", x: 320, y: 100, what: "Takes a message.", code: ["src/api.ts"] },
  ],
  edges: [["user", "api", "message"]],
});
<GraphCanvas graph={graph} selected={id} onSelect={setId} walked={hops(["user", "api"])} hopKey="0" />
```

| File | What it does |
|---|---|
| `types.ts` | A graph as plain data: this is also what an agent sends to the hub |
| `define.ts` | Short rows for links, a path as hops, and `problems(graph)` for tests: boxes that overlap or are off the canvas, links to nowhere |
| `geometry.ts` | The curves of the links |
| `view.ts` | What stands out: the chosen box, its neighbours, the way of a replay |
| `GraphCanvas.tsx`, `GraphCanvas.vue` | The same SVG for React and for Vue. All decisions are in `view.ts`; a test compares both |
| `style.css` | The look. The colours are the variables of the app: `--ink`, `--muted`, `--line`, `--surface`, `--card`, `--bg`, `--accent`, `--gap`, `--gap-ink` |

`x` and `y` are the centre of a box, which is 176 by 48.
