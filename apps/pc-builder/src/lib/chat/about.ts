import example from "../flow/example.json";
import { liveGraph } from "../flow/graph";
import { appState } from "../server/service";

/** What another app on this computer needs to know to talk to this agent and to draw how it works. */
export async function about() {
  const { model, catalog, prices } = await appState();
  return {
    protocol: 1, id: "pc-builder", name: "Składanie komputera",
    model: { ready: model.ready, name: model.name, message: model.message },
    skills: true,
    graph: liveGraph({ model: model.name, parts: catalog.length, pricesTo: prices.to }),
    example: { date: example.date, steps: example.steps },
  };
}
