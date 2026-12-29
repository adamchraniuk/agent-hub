import type { AgentId, HubMessage, RouteDecision, TurnContext } from "../contract";
import { activeAgent, textOf } from "../stream/thread";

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
  if (context.agentId) return toAgent(context.agentId, active, "rule", "Agent wybrany ręcznie.");
  const text = textOf(messages.at(-1));
  if (WITH_TEXT.test(text)) return toAgent("writing", active, "rule", "Wiadomość to polecenie i tekst do tłumaczenia albo poprawy.");
  if (NAMES_PLOT(text) && best(text)?.id !== "northdesk" && !matters(text)) return toAgent("parcel", active, "rule", "Wiadomość wskazuje działkę numerem albo współrzędnymi.");
  if (ABOUT_HUB.test(text) && !scoresOf(text)[0]!.score) return toHub("rule", "Pytanie do huba o zespół albo jego pracę.");
  if (!active && GREETING.test(text)) return toHub("rule", "Powitanie.");
  return null;
}

const GREETING = /^\s*(?:cześć|czesc|hej|hejka|witaj|witam|siema|dzień dobry|dzien dobry)[\s!.,]*$/iu;
const ABOUT_HUB = /jaki(?:e|ch|mi)\s+(?:\S+\s+)?(?:usług|uslug|agent)|co\s+(?:\S+\s+)?(?:umiesz|umiecie|potrafisz|potraficie|oferujesz|oferujecie)(?=[\s?.!]*$)|w czym\s+(?:\S+\s+)?(?:pomóc|pomoc|pomożesz|pomozesz|pomagasz)(?=[\s?.!]*$)|kim\s+jesteś|co\s+się\s+(?:teraz\s+)?dzieje|nad czym\s+(?:\S+\s+)?pracuj/iu;
const STOP = /^\s*(?:zatrzymaj|przerwij)(?=[\s,.!]|$)/iu;

/** What follows the colon is the text to work on, and it may name anything, also paper or a plot. */
const WITH_TEXT = /^\s*(?:(?:proszę|możesz)\s+)?(?:przetłumacz|popraw\s+(?:błędy|tekst|ortografię|pisownię|interpunkcję|gramatykę)|sprawdź\s+(?:ortografię|pisownię|interpunkcję|gramatykę))[^:\n]{0,60}:/iu;

const WORDS: Record<AgentId, RegExp> = {
  northdesk: /papier|\bryz|toner|tusz|segregator|zszywk|długopis|koper|biurow|hurtown|zamówieni|zamawiam|faktur|dostaw|notes|etykiet|laminat|drukark|niszczark/giu,
  "pc-builder": /komputer|\bpc\b|procesor|kart[aęy] graficzn|do gier|zasilacz|płyt[aęy] główn|\bram\b|\brtx\b|\bssd\b|obudow|chłodzeni|gaming/giu,
  parcel: /dział(?:k|c|ek)|ogr[oó]d|zabudow|plan miejscow|plan[uy]? zagospodarowania|dom woln|bliźniak|taras|podjazd|warunki zabudowy|geodez/giu,
  writing: /tłumacz|ortograf|pisowni|interpunkc|literów|korekt|popraw (?:błędy|tekst)|(?:po|na) angielsk|na polski/giu,
};

const scoresOf = (text: string) => (Object.keys(WORDS) as AgentId[]).map((id) => ({ id, score: text.match(WORDS[id])?.length ?? 0 })).toSorted((a, b) => b.score - a.score);
/** The one agent that the words fit best; null when none does or two fit equally. */
const best = (text: string) => { const [first, second] = scoresOf(text); return first!.score > second!.score ? first! : null; };

const CLAUSE = /(?<=[.!?;,\n])\s+|\s+(?=(?:i|oraz|a|potem|plus)\s)/iu;
/** Naming an agent is not yet a request for it. */
const AGENT_NAMED = /pc-builder|northdesk|parcel-analysis|writing-assistant/giu;
/** Splits a message between agents by its words. Null when all of it belongs to one agent. */
export function matters(text: string): { agentId: AgentId; text: string }[] | null {
  const parts: { agentId: AgentId | null; text: string }[] = [];
  for (const clause of text.split(CLAUSE)) {
    const agentId = PARCEL_ID.test(clause) ? "parcel" : (best(clause.replace(AGENT_NAMED, ""))?.id ?? parts.at(-1)?.agentId ?? null);
    const known = parts.find((p) => p.agentId === agentId || p.agentId === null);
    if (known) Object.assign(known, { agentId: known.agentId ?? agentId, text: `${known.text} ${clause}` });
    else parts.push({ agentId, text: clause });
  }
  const clean = (value: string) => value.replace(/^\s*(?:i|oraz|a|potem|plus)\s+/iu, "").replace(/[\s,;]+$/u, "");
  return parts.length > 1 ? parts.map((p) => ({ agentId: p.agentId!, text: clean(p.text) })) : null;
}

/** Keywords, used without a model and when the model does not answer in time. */
export function byWords(messages: HubMessage[], by: RouteDecision["by"] = "rule"): Decided {
  const text = textOf(messages.at(-1));
  const active = activeAgent(messages);
  if (STOP.test(text)) return toHub(by, "Prośba o zatrzymanie pracy.");
  const first = best(text);
  if (first) return toAgent(first.id, active, by, "Słowa w wiadomości pasują do tego agenta.");
  if (active) return toAgent(active, active, by, "Nic nie wskazuje na innego agenta, więc rozmowa trwa dalej.");
  if (scoresOf(text)[0]!.score > 0) return { decision: "clarify", agentId: null, by, reason: "Wiadomość pasuje do kilku agentów.", question: "Kto ma się tym zająć?" };
  return { decision: "none", agentId: null, by, reason: "Wiadomość nie pasuje do żadnego agenta." };
}
