import example from "../flow/example.json";
import { BOX, BOXES, type BoxType, CANVAS, GROUPS, LINKS } from "../flow/graph";
import { appState } from "../server/service";

const KINDS: Record<BoxType, string> = { view: "ui", guard: "route", code: "agent", model: "model", data: "state", outside: "outside" };

/** What another app on this computer needs to know to talk to this agent and to draw how it works. */
export async function about() {
  const { model } = await appState();
  return {
    protocol: 1, id: "pc-builder", name: "Składanie komputera",
    model: { ready: model.ready, name: model.name, message: model.message },
    skills: true,
    graph: {
      ...CANVAS,
      groups: GROUPS.map((g) => ({ ...g, id: g.label })),
      nodes: BOXES.map((b) => ({ id: b.id, label: b.label, sub: b.sub || undefined, kind: b.id === "user" ? "actor" : KINDS[b.type], x: b.x + BOX.width / 2, y: b.y + BOX.height / 2, what: b.what, code: b.file ? [b.file] : [] })),
      edges: LINKS.map(({ from, to, rare, via }) => ({ from, to, secondary: rare, via })),
    },
    example: { date: example.date, steps: example.steps },
  };
}
