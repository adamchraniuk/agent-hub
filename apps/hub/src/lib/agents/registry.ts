import { config } from "../config";
import type { Acting, AgentAdapter, AgentId, AgentStatus } from "../contract";
import { markdownEvals, pcEvals } from "./evals";
import { northdesk } from "./northdesk";
import { localAgent } from "./protocol";

/** The hub keeps the descriptions, because the router has to know an agent also when it is not running. */
export const agents: AgentAdapter[] = [
  northdesk,
  localAgent({
    id: "pc-builder", url: config.pcBuilder, card: "pcBuilds", selected: (context) => context.pcVariant,
    offers: "dobiera części do komputera pod zastosowanie i budżet, a potem zmienia zestaw na życzenie",
    description: "Chooses parts for a desktop computer from a catalogue, for a purpose and a budget, answers questions about the chosen build and changes it: quieter, cheaper, another card, more memory.",
    examples: ["Komputer do gier w 1440p do 9000 zł", "Cichy komputer do biura, mam już obudowę", "Zamień kartę na cichszą"],
    notFor: ["ordering office supplies, including printers and toner", "repairing a computer"],
    evals: pcEvals,
  }),
  localAgent({
    id: "parcel", url: config.parcel, card: "parcel", selected: (context) => context.parcelVariant,
    offers: "znajduje dowolną działkę w Polsce po adresie, współrzędnych, numerze albo na mapie, analizuje ją i układa na niej dom, mały budynek usługowy albo ogród",
    description: "Finds any plot of land in Poland by address, coordinates, plot number or on a map, and analyses it: shape, dimensions, local zoning plan. A message that is only an address or a place, with nothing to deliver there, is for it. Lays out a house, a small service building or a garden on it and changes the drawing on request.",
    examples: ["Znajdź działkę: Białystok, Słonimska 1", "Działka 137, obręb Bacieczki", "Ułóż na działce dom wolnostojący z tarasem", "Przesuń podjazd na drugą stronę"],
    notFor: ["interior design", "furniture and office supplies"],
    evals: async () => [await markdownEvals("parcel", "Układy działek i odczyt planu", "parcel-analysis/evals/results.md")],
  }),
  localAgent({
    id: "writing", url: config.writing, card: "text",
    offers: "tłumaczy między polskim a angielskim i poprawia błędy, z powodem każdej zmiany",
    description: "Works on a text that the user gives: translates it between Polish and English, or corrects its spelling, punctuation, grammar and style. The text may be about anything, also about paper, computers or plots.",
    examples: ["Przetłumacz na angielski: Spotkanie przełożone na piątek", "Popraw błędy: Wczoraj poszłem do sklepu", "A teraz po angielsku"],
    notFor: ["writing a new text", "languages other than Polish and English"],
    evals: () => Promise.all([
      markdownEvals("writing", "Tłumaczenie", "writing-assistant/evals/results.md"),
      markdownEvals("writing", "Poprawianie tekstu", "writing-assistant/evals/results-correct.md"),
    ]),
  }),
];
export const agentById = (id: AgentId): AgentAdapter => agents.find((a) => a.id === id)!;

const DOWN: AgentStatus = { up: false, modelReady: false, message: "Nie odpowiada." };
export const statusOf = (agent: AgentAdapter, who: Acting): Promise<AgentStatus> => agent.status(who).catch(() => DOWN);
