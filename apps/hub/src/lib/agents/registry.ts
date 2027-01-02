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
    id: "pc-builder", url: config.pcBuilder, selected: (context) => context.pcVariant,
    offers: { pl: "dobiera części do komputera pod zastosowanie i budżet, a potem zmienia zestaw na życzenie", en: "chooses parts of a computer for a purpose and a budget, and then changes the build on request" },
    description: "Chooses parts for a desktop computer from a catalogue, for a purpose and a budget, answers questions about the chosen build and changes it: quieter, cheaper, another card, more memory.",
    examples: { pl: ["Komputer do gier w 1440p do 9000 zł", "Cichy komputer do biura, mam już obudowę", "Zamień kartę na cichszą"], en: ["A gaming PC for 1440p, up to 9000 zł", "A quiet office PC, I already have a case", "Change the card to a quieter one"] },
    notFor: ["ordering office supplies, including printers and toner", "repairing a computer"],
    evals: pcEvals,
  }),
  localAgent({
    id: "parcel", url: config.parcel, selected: (context) => context.parcelVariant, open: (context) => context.plot,
    offers: {
      pl: "znajduje dowolną działkę w Polsce po adresie, współrzędnych, numerze, na mapie albo z dodanego pliku, takiego jak wypis i wyrys, analizuje ją i układa na niej dom, mały budynek usługowy albo ogród",
      en: "finds any plot in Poland by address, coordinates, number, on a map or from an added file, such as an extract from the land register, analyses it and lays out a house, a small service building or a garden on it",
    },
    description: "Finds any plot of land in Poland by address, coordinates, plot number, on a map or from a file that the user adds (PDF or picture of an extract from the land register or of a surveyor's map), and analyses it: shape, dimensions, local zoning plan. A message that is only an address or a place, with nothing to deliver there, is for it. Lays out a house, a small service building or a garden on it and changes the drawing on request.",
    examples: {
      pl: ["Znajdź działkę: Szczecin, Jagiellońska 1", "Działka 12, obręb Pogodno 5", "Ułóż na działce dom wolnostojący z tarasem", "Przesuń podjazd na drugą stronę", "Usuń altanę i dodaj więcej kwiatów w ogrodzie"],
      en: ["Find the plot: Szczecin, Jagiellońska 1", "Plot 12, district Pogodno 5", "Lay out a detached house with a terrace on the plot", "Move the driveway to the other side", "Remove the gazebo and add more flowers to the garden"],
    },
    notFor: ["interior design", "furniture and office supplies"],
    evals: async () => [await markdownEvals("parcel", say("Układy działek i odczyt planu", "Plot layouts and reading of the plan"), "parcel-analysis/evals/results.md")],
  }),
  localAgent({
    id: "writing", url: config.writing,
    offers: { pl: "tłumaczy między polskim a angielskim, poprawia błędy, z powodem każdej zmiany, i pisze tekst krócej albo oficjalnie", en: "translates between Polish and English, corrects mistakes, with a reason for each change, and writes a text shorter or more formally" },
    description: "Works on a text that the user gives: translates it between Polish and English, corrects its spelling, punctuation, grammar and style, or writes it shorter or more formally. The text may be about anything, also about paper, computers or plots.",
    examples: {
      pl: ["Przetłumacz na angielski: Spotkanie przełożone na piątek", "Popraw błędy: Wczoraj poszłem do sklepu", "A teraz po angielsku", "Napisz to krócej"],
      en: ["Translate into Polish: The meeting has been moved to Friday", "Correct the mistakes: Yesterday I goed to the shop", "And now in Polish", "Write it more formally"],
    },
    notFor: ["writing a new text", "languages other than Polish and English"],
    evals: () => Promise.all([
      markdownEvals("writing", say("Tłumaczenie", "Translation"), "writing-assistant/evals/results.md"),
      markdownEvals("writing", say("Poprawianie tekstu", "Correction of a text"), "writing-assistant/evals/results-correct.md"),
    ]),
  }),
  localAgent({
    id: "invoices", url: config.invoices,
    offers: {
      pl: "czyta faktury z plików dodanych do wiadomości i odpowiada na pytania o faktury firm z biura rachunkowego: czego brakuje, co wymaga wyjaśnienia, jakie są koszty i sprzedaż, co jest napisane w dokumentach; przygotowuje też raport miesiąca i szkic wiadomości do firmy",
      en: "reads invoices from files added to a message and answers questions about the invoices of the companies of an accounting office: what is missing, what has to be looked into, what the costs and sales are, what the documents say; it also prepares a month report and drafts a message to a company",
    },
    description: "Works for an accountant who keeps the books of several companies. Reads invoices from files that the user adds to a message (PDF, picture, XML). Answers questions about their sales and cost invoices, also those from KSeF: which are missing, doubled, wrong or overdue, the costs and sales by category, supplier or month, and what is on one invoice. Searches the contents of the invoices: on which one some goods or a service were, and what the documents say about complaints, returns, a guarantee, delivery, terms of payment or a notice period. Prepares a report of a company's month. Writes a draft of a message to one of these companies about its invoices, for example to ask for a missing one, and changes that draft. Northdesk is also one of these companies, so a question about its invoices, costs or sales is for this agent. It only answers and drafts: the user approves invoices and sends messages on the screen.",
    examples: {
      pl: ["Czego brakuje w Kwarcowej Piekarni w październiku?", "Jakie koszty miało Studio Trzmiel według kategorii?", "Które faktury Northdeska są po terminie?", "Na której fakturze były pudełka na ciasto?", "Co jest napisane o reklamacji?", "Przygotuj raport Kwarcowej Piekarni za zeszły miesiąc", "Napisz do Kwarcowej Piekarni wiadomość o brakujących fakturach"],
      en: ["What is missing for Kwarcowa Piekarnia in October?", "What were the costs of Studio Trzmiel by category?", "Which invoices of Northdesk are overdue?", "On which invoice were the cake boxes?", "What do the documents say about complaints?", "Prepare a report of Kwarcowa Piekarnia for last month", "Write a message to Kwarcowa Piekarnia about the missing invoices"],
    },
    notFor: ["ordering goods, also with an invoice for the order", "a complaint about, a return or the delivery of the user's own order of office supplies", "the price, stock or delivery of office supplies", "translating a text or correcting its mistakes, also one about invoices or a draft of its own", "tax advice"],
    evals: async () => [],
  }),
];
export const agentById = (id: AgentId): AgentAdapter => agents.find((a) => a.id === id)!;

const down = (): AgentStatus => ({ up: false, modelReady: false, message: say("Nie odpowiada.", "Does not answer.") });
export const statusOf = (agent: AgentAdapter, who: Acting): Promise<AgentStatus> => agent.status(who).catch(down);
