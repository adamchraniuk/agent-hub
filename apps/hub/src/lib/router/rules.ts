import { say } from "language";
import type { AgentId, HubMessage, RouteDecision, TurnContext } from "../contract";
import { activeAgent, actOf, filesOf, textOf } from "../stream/thread";

export const PARCEL_ID = /(?<![\d.])\d{6}_\d\.\d{4}\.(?:AR_\d+\.)?\d+(?:\/\d+)?/;
/** A latitude and a longitude in Poland, in any order. */
const COORDINATES = /(?<![\d.,])(?:49|5[0-4])[.,]\d{3,}\s*°?\s*N?[\s,;]+(?:1[4-9]|2[0-4])[.,]\d{3,}|(?<![\d.,])(?:1[4-9]|2[0-4])[.,]\d{3,}\s*°?\s*E?[\s,;]+(?:49|5[0-4])[.,]\d{3,}/iu;
const NAMES_PLOT = (text: string) => PARCEL_ID.test(text) || COORDINATES.test(text);

export type Decided = Omit<RouteDecision, "ms">;
export const toAgent = (agentId: AgentId, active: AgentId | null, by: RouteDecision["by"], reason: string): Decided =>
  ({ decision: agentId === active ? "stay" : "handoff", agentId, by, reason });

export const toHub = (by: RouteDecision["by"], reason: string): Decided => ({ decision: "self", agentId: null, by, reason });

/** Cases that need no understanding of the text. Null leaves the decision to the router. */
export function certain(messages: HubMessage[], context: TurnContext): Decided | null {
  const active = activeAgent(messages);
  const [file] = filesOf(messages.at(-1));
  if (file) return toAgent(file.agentId, active, "rule", say("Wiadomość ma pliki, które przyjmuje ten agent.", "The message has files that this agent takes."));
  const act = actOf(messages.at(-1));
  if (act) return toAgent(act.agentId, active, "rule", say("Przycisk na karcie tego agenta.", "A button on the card of this agent."));
  if (context.agentId) return toAgent(context.agentId, active, "rule", say("Agent wybrany ręcznie.", "Agent chosen by hand."));
  const text = textOf(messages.at(-1));
  if (WITH_TEXT.test(text)) return toAgent("writing", active, "rule", say("Wiadomość to polecenie i tekst do tłumaczenia albo poprawy.", "The message is a request and a text to translate or correct."));
  if (TRANSLATE.test(text) && !matters(text)) return toAgent("writing", active, "rule", say("Prośba o tłumaczenie.", "A request to translate."));
  if (NAMES_PLOT(text) && best(text)?.id !== "northdesk" && !matters(text)) return toAgent("parcel", active, "rule", say("Wiadomość wskazuje działkę numerem albo współrzędnymi.", "The message points to a plot by its number or coordinates."));
  if (ABOUT_HUB.test(text) && !scoresOf(text)[0]!.score) return toHub("rule", say("Pytanie do huba o zespół albo jego pracę.", "A question to the hub about the team or its work."));
  if (!active && GREETING.test(text)) return toHub("rule", say("Powitanie.", "A greeting."));
  return null;
}

const GREETING = /^\s*(?:cześć|czesc|hej|hejka|witaj|witam|siema|dzień dobry|dzien dobry|hello|hi|hey|good (?:morning|afternoon|evening))[\s!.,]*$/iu;
const ABOUT_HUB = /jaki(?:e|ch|mi)\s+(?:\S+\s+)?(?:usług|uslug|agent)|co\s+(?:\S+\s+)?(?:umiesz|umiecie|potrafisz|potraficie|oferujesz|oferujecie)(?=[\s?.!]*$)|w czym\s+(?:\S+\s+)?(?:pomóc|pomoc|pomożesz|pomozesz|pomagasz)(?=[\s?.!]*$)|kim\s+jesteś|co\s+się\s+(?:teraz\s+)?dzieje|nad czym\s+(?:\S+\s+)?pracuj|\b(?:what|which)\s+(?:services|agents)\b|what\s+(?:can|do)\s+you\s+(?:do|offer)(?=[\s?.!]*$)|how\s+can\s+you\s+help(?:\s+me)?(?=[\s?.!]*$)|who\s+are\s+you|what\s+(?:are\s+you\s+working\s+on|is\s+in\s+progress)/iu;
const STOP = /^\s*(?:zatrzymaj|przerwij|stop)(?=[\s,.!]|$)/iu;

/** What follows the colon is the text to work on, and it may name anything, also paper or a plot. */
const WITH_TEXT = /^\s*(?:(?:proszę|możesz|please|can you|could you)\s+)?(?:przetłumacz|translate|proofread|(?:correct|fix|check)\s+(?:the\s+|my\s+)?(?:mistakes|errors|text|spelling|punctuation|grammar)|popraw\s+(?:błędy|tekst|ortografię|pisownię|interpunkcję|gramatykę)|sprawdź\s+(?:ortografię|pisownię|interpunkcję|gramatykę)|skróć\s+(?:ten\s+)?tekst|napisz\s+(?:to|ten\s+tekst)\s+(?:krócej|oficjalnie|formalnie)|shorten\s+(?:this|the)\s+text|(?:write|make)\s+(?:it|this)\s+(?:shorter|(?:more\s+)?formal(?:ly)?))[^:\n]{0,60}:/iu;

/** Without a text of its own it is about the last answer, and the model then tends to stay with the agent that wrote it. */
const TRANSLATE = /^\s*(?:(?:proszę|możesz|please|can you|could you)\s+)?(?:przetłumacz(?:yć)?|translate)(?!\p{L})/iu;

/** An invoice that a buyer wants with an order. Any other one is a document in the books. */
const FOR_ORDER = /z fakturą|na fakturę|wystaw\p{L}*(?: \p{L}+)? faktur\p{L}*|faktur\p{L}* (?:na firmę|(?:do|za) (?:\p{L}+ )?zamówieni)|(?:with|issue) an invoice|invoice for (?:my|the) order/giu;
const WORDS: Record<AgentId, RegExp> = {
  northdesk: /papier|\bryz|toner|tusz|segregator|zszywk|długopis|koper|biurow|hurtown|zamówieni|zamawiam|dostaw(?!c)|notes|etykiet|laminat|drukark|niszczark|\bpaper|\breams?\b|\bink\b|binder|staple|envelope|office suppl|wholesale|\border(?:s|ed)?\b(?! to)|deliver|notebook|\blabels?\b|printer|shredder/giu,
  "pc-builder": /komputer|\bpc\b|procesor|kart[aęy] graficzn|do gier|zasilacz|płyt[aęy] główn|\bram\b|\brtx\b|\bssd\b|obudow|chłodzeni|gaming|computer|processor|\b[cg]pu\b|graphics card|power supply|motherboard/giu,
  parcel: /dział(?:k|c|ek)|ogr[oó]d|zabudow|plan miejscow|plan[uy]? zagospodarowania|dom woln|bliźniak|taras|podjazd|warunki zabudowy|geodez|(?<!\p{L})wypis(?:u|em|ie|y|ów)?(?!\p{L})|\bwyrys|\bmap[aęy] (?:do celów|zasadnicz|ewidencyjn)|\bplots?\b|\bgardens?\b|zoning|detached house|\bterrace|driveway|building permit/giu,
  writing: /tłumacz|ortograf|pisowni|interpunkc|literów|korekt|popraw (?:błędy|tekst)|(?:po|na) angielsk|na polski|translat|spelling|punctuation|proofread|\btypos?\b|(?:correct|fix) (?:the |my )?(?:mistakes|errors|text)|(?:in|into) (?:english|polish)\b/giu,
  invoices: /faktur|\bksef\b|księgow|kontrahent|dostawc|niezapłacon|nieopłacon|przeterminowan|po terminie|duplikat|wydatk|koszt(?:y|ów|ach|ami)(?! (?:dostaw|wysyłki|przesyłki|budowy))|(?<!na )sprzedaż|\binvoices?\b|supplier|unpaid|overdue|expenses|\bcosts (?:by|for|in|last|this)\b|bookkeep|accountant|co (?:jest |było )?(?:na)?pisan\p{L}* o\b|(?:w|z) (?:treści )?dokument(?:ach|cie|ów)\b|warunk\p{L}* (?:płatności|reklamacji|gwarancji)|(?:the|our) documents?\b|(?:napisz|przygotuj|zrób|ułóż|write|draft|prepare)\s(?:(?:[\p{L}-]+\s){0,2}?(?:wiadomoś|(?:e-?)?mail|list\b|message|letter)\p{L}*\s)?(?:do|to)\s(?:the\s)?(?:firm|spółk|compan|northdesk|kwarcow|studi)|raport\p{L}* miesi|raport[^.!?:]{1,60} za |month(?:ly)? report|\breport[^.!?:]{1,60} for (?:last month|january|february|march|april|may|june|july|august|september|october|november|december)/giu,
};

/** Things that stand or grow on a plot. They count when the conversation has a plot or no agent yet: a text to translate may name them too. */
const ON_PLOT = /altan|trawnik|żywopłot|krzew|drzew|kwiat|roślin|lawend|\btuj[aeęi]|\btui\b|oczk\p{L}* wodn|warzywnik|piaskownic|huśtawk|ognisk|\bgrill|ścieżk|ogrodzeni|\bpłot|garaż|wiat[aęy]\b|nasadze|\blawns?\b|hedge|gazebo|flower|\btrees?\b|shrub|lavender|\bpond\b|sandbox|sandpit|\bfence|\bgarage|\bplants?\b|\bpatio|pergola/iu;
/** Words that could mean other things, so they count only when the editor of a plot is open. */
const IN_EDITOR = /projek[tc]|wariant|układ|rabat(?:[aęy]|ach|k[aięo])\b|cieni|słoneczn|stół|krzes|ławk|oświetleni|\bdom(?:u|em)?\b|\bdesign\b|variant|layout|shade|sunny|\btable\b|chairs?\b|bench|lighting|\bhouse\b/iu;

const scoresOf = (text: string) => {
  const said = text.replace(FOR_ORDER, " zamówienie ");
  return (Object.keys(WORDS) as AgentId[]).map((id) => ({ id, score: said.match(WORDS[id])?.length ?? 0 })).toSorted((a, b) => b.score - a.score);
};
/** The one agent that the words fit best; null when none does or two fit equally. */
const best = (text: string) => { const [first, second] = scoresOf(text); return first!.score > second!.score ? first! : null; };

/** The agent that the words fit, for the page, which has to know it before a file is sent. */
export const fits = (text: string): AgentId | null => best(text)?.id ?? null;

/** "a" and "i" join clauses in Polish, but in English they are an article and a pronoun. */
const JOINS = { pl: "i|oraz|a|potem|plus", en: "and|then|also|plus" };
const ENGLISH = /(?:^|\s)(?:the|and|for|of|please|need|with|an|is|are|you|want)(?=[\s,.!?]|$)/iu;
/** Naming an agent is not yet a request for it. */
const AGENT_NAMED = /pc-builder|northdesk|parcel-analysis|writing-assistant/giu;
/** Splits a message between agents by its words. Null when all of it belongs to one agent. */
export function matters(text: string): { agentId: AgentId; text: string }[] | null {
  const joins = JOINS[ENGLISH.test(text) ? "en" : "pl"];
  const parts: { agentId: AgentId | null; text: string }[] = [];
  for (const clause of text.split(new RegExp(`(?<=[.!?;,\\n])\\s+|\\s+(?=(?:${joins})\\s)`, "iu"))) {
    const agentId = PARCEL_ID.test(clause) ? "parcel" : (best(clause.replace(AGENT_NAMED, ""))?.id ?? parts.at(-1)?.agentId ?? null);
    const known = parts.find((p) => p.agentId === agentId || p.agentId === null);
    if (known) Object.assign(known, { agentId: known.agentId ?? agentId, text: `${known.text} ${clause}` });
    else parts.push({ agentId, text: clause });
  }
  const clean = (value: string) => value.replace(new RegExp(`^\\s*(?:${joins})\\s+`, "iu"), "").replace(/[\s,;]+$/u, "");
  return parts.length > 1 ? parts.map((p) => ({ agentId: p.agentId!, text: clean(p.text) })) : null;
}

/** Keywords, used without a model and when the model does not answer in time. */
export function byWords(messages: HubMessage[], by: RouteDecision["by"] = "rule", context: TurnContext = {}): Decided {
  const text = textOf(messages.at(-1));
  const active = activeAgent(messages);
  if (STOP.test(text)) return toHub(by, say("Prośba o zatrzymanie pracy.", "A request to stop work."));
  const first = best(text);
  if (first) return toAgent(first.id, active, by, say("Słowa w wiadomości pasują do tego agenta.", "The words in the message fit this agent."));
  const onPlot = context.parcelOpen || !active || messages.some((m) => m.parts.some((p) => p.type === "data-parcel"));
  if (!scoresOf(text)[0]!.score && ((onPlot && ON_PLOT.test(text)) || (context.parcelOpen && IN_EDITOR.test(text)))) return toAgent("parcel", active, by, say("Wiadomość dotyczy zmiany na działce.", "The message is about a change on the plot."));
  if (active) return toAgent(active, active, by, say("Nic nie wskazuje na innego agenta, więc rozmowa trwa dalej.", "Nothing points to another agent, so the conversation goes on."));
  if (scoresOf(text)[0]!.score > 0) return { decision: "clarify", agentId: null, by, reason: say("Wiadomość pasuje do kilku agentów.", "The message fits several agents."), question: say("Kto ma się tym zająć?", "Who should take it?") };
  return { decision: "none", agentId: null, by, reason: say("Wiadomość nie pasuje do żadnego agenta.", "The message fits no agent.") };
}
