import { say } from "language";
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
    offers: { pl: "dobiera części do komputera pod zastosowanie i budżet, a potem zmienia zestaw na życzenie", en: "chooses parts of a computer for a purpose and a budget, and then changes the build on request" },
    description: "Chooses parts for a desktop computer from a catalogue, for a purpose and a budget, answers questions about the chosen build and changes it: quieter, cheaper, another card, more memory.",
    examples: { pl: ["Komputer do gier w 1440p do 9000 zł", "Cichy komputer do biura, mam już obudowę", "Zamień kartę na cichszą"], en: ["A gaming PC for 1440p, up to 9000 zł", "A quiet office PC, I already have a case", "Change the card to a quieter one"] },
    notFor: ["ordering office supplies, including printers and toner", "repairing a computer"],
    evals: pcEvals,
  }),
  localAgent({
    id: "parcel", url: config.parcel, card: "parcel", selected: (context) => context.parcelVariant,
    offers: {
      pl: "znajduje dowolną działkę w Polsce po adresie, współrzędnych, numerze albo na mapie, analizuje ją i układa na niej dom, mały budynek usługowy albo ogród",
      en: "finds any plot in Poland by address, coordinates, number or on a map, analyses it and lays out a house, a small service building or a garden on it",
    },
    description: "Finds any plot of land in Poland by address, coordinates, plot number or on a map, and analyses it: shape, dimensions, local zoning plan. A message that is only an address or a place, with nothing to deliver there, is for it. Lays out a house, a small service building or a garden on it and changes the drawing on request.",
    examples: {
      pl: ["Znajdź działkę: Szczecin, Jagiellońska 1", "Działka 12, obręb Pogodno 5", "Ułóż na działce dom wolnostojący z tarasem", "Przesuń podjazd na drugą stronę", "Usuń altanę i dodaj więcej kwiatów w ogrodzie"],
      en: ["Find the plot: Szczecin, Jagiellońska 1", "Plot 12, district Pogodno 5", "Lay out a detached house with a terrace on the plot", "Move the driveway to the other side", "Remove the gazebo and add more flowers to the garden"],
    },
    notFor: ["interior design", "furniture and office supplies"],
    evals: async () => [await markdownEvals("parcel", say("Układy działek i odczyt planu", "Plot layouts and reading of the plan"), "parcel-analysis/evals/results.md")],
  }),
  localAgent({
    id: "writing", url: config.writing, card: "text",
    offers: { pl: "tłumaczy między polskim a angielskim i poprawia błędy, z powodem każdej zmiany", en: "translates between Polish and English and corrects mistakes, with a reason for each change" },
    description: "Works on a text that the user gives: translates it between Polish and English, or corrects its spelling, punctuation, grammar and style. The text may be about anything, also about paper, computers or plots.",
    examples: {
      pl: ["Przetłumacz na angielski: Spotkanie przełożone na piątek", "Popraw błędy: Wczoraj poszłem do sklepu", "A teraz po angielsku"],
      en: ["Translate into Polish: The meeting has been moved to Friday", "Correct the mistakes: Yesterday I goed to the shop", "And now in Polish"],
    },
    notFor: ["writing a new text", "languages other than Polish and English"],
    evals: () => Promise.all([
      markdownEvals("writing", say("Tłumaczenie", "Translation"), "writing-assistant/evals/results.md"),
      markdownEvals("writing", say("Poprawianie tekstu", "Correction of a text"), "writing-assistant/evals/results-correct.md"),
    ]),
  }),
];
export const agentById = (id: AgentId): AgentAdapter => agents.find((a) => a.id === id)!;

const down = (): AgentStatus => ({ up: false, modelReady: false, message: say("Nie odpowiada.", "Does not answer.") });
export const statusOf = (agent: AgentAdapter, who: Acting): Promise<AgentStatus> => agent.status(who).catch(down);
