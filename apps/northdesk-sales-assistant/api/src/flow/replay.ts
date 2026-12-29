import { say } from "language";
import type { Conversation, ConversationTurn, FlowHop, FlowReplay, FlowStep } from "../../../shared/types.ts";
import { TOOL_APPROVAL, type ToolName } from "../agent/tools.ts";
import { DECLINED_TOOL_ERROR, STOPPED_TOOL_PREFIX } from "../quality/convert.ts";
import { dependenciesOf, hopsThrough, TOOL_DEPENDENCIES } from "./graph.ts";

const EXCERPT = 160;

function excerpt(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= EXCERPT ? flat : `${flat.slice(0, EXCERPT - 1).trimEnd()}…`;
}

function isTool(name: string): name is ToolName {
  return name in TOOL_DEPENDENCIES;
}

const TO_MODEL = hopsThrough("customer", "salesUi", "chatRoute", "agentLoop", "chatModel");
const TO_CUSTOMER = hopsThrough("chatModel", "agentLoop", "chatRoute", "salesUi", "customer");
const ASK_APPROVAL = hopsThrough("chatModel", "agentLoop", "chatRoute", "salesUi", "customer");
const APPROVAL_BACK = hopsThrough("customer", "salesUi", "chatRoute", "agentLoop");

function toolSteps(turn: Extract<ConversationTurn, { type: "tool" }>, index: number): FlowStep[] {
  const { tool, input, output, error } = turn;
  if (!isTool(tool)) {
    return [{ title: say(`Model wywołuje ${tool}`, `Model calls ${tool}`), detail: say("Obecny agent nie ma tego narzędzia.", "This tool is not in the current agent."), tone: "error", hops: [], turn: index, input, output, error }];
  }
  const steps: FlowStep[] = [];
  const approval = tool in TOOL_APPROVAL;
  if (approval && error?.startsWith(STOPPED_TOOL_PREFIX)) {
    return [
      {
        title: say(`Aplikacja zatrzymuje ${tool}`, `App stops ${tool}`),
        detail: say(
          `Zanim pokazała kartę potwierdzenia, aplikacja sprawdziła wywołanie i je zatrzymała: ${error.slice(STOPPED_TOOL_PREFIX.length)} Klient nic nie zobaczył; powód wraca do modelu.`,
          `Before showing a confirmation card, the app checked the call and stopped it: ${error.slice(STOPPED_TOOL_PREFIX.length)} The customer saw nothing; the reason goes back to the model.`,
        ),
        tone: "denied",
        hops: [{ from: "chatModel", to: "agentLoop" }, { from: "agentLoop", to: "chatModel" }],
        turn: index,
        input,
        error,
      },
    ];
  }
  if (approval) {
    const declined = error === DECLINED_TOOL_ERROR;
    steps.push({
      title: declined ? say("Klient odmawia", "Customer declines") : say("Klient potwierdza", "Customer confirms"),
      detail: declined
        ? say(
            `Model poprosił o ${tool}; czat pokazał kartę potwierdzenia, a klient odmówił, więc narzędzie się nie uruchomiło.`,
            `The model asked for ${tool}; the chat showed the confirmation card and the customer declined, so the tool never ran.`,
          )
        : say(
            `Model poprosił o ${tool}. Pętla staje, czat pokazuje kartę potwierdzenia złożoną z wcześniejszych wyników narzędzi, a zgoda klienta wysyła czat ponownie.`,
            `The model asked for ${tool}. The loop stops, the chat shows a confirmation card built from earlier tool results, and the customer's approval sends the chat again.`,
          ),
      tone: declined ? "denied" : "ok",
      hops: declined ? [...ASK_APPROVAL, ...APPROVAL_BACK, { from: "agentLoop", to: "chatModel" }] : [...ASK_APPROVAL, ...APPROVAL_BACK],
      turn: index,
      input,
    });
    if (declined) return steps;
  }

  const hops: FlowHop[] = approval ? [] : [{ from: "chatModel", to: "agentLoop" }];
  hops.push({ from: "agentLoop", to: tool });
  if (!error) {
    for (const dependency of dependenciesOf(tool, { input: (input ?? {}) as object, output })) {
      hops.push({ from: tool, to: dependency }, { from: dependency, to: tool });
    }
  }
  hops.push({ from: tool, to: "agentLoop" }, { from: "agentLoop", to: "chatModel" });
  steps.push({
    title: error ? say(`${tool} odmawia`, `${tool} refuses`) : say(`${tool} działa`, `${tool} runs`),
    detail: error
      ? say(
          "Odmowa wraca do modelu jako wynik narzędzia, z komunikatem, który można pokazać klientowi.",
          "The refusal goes back to the model as the tool's result, with a message safe to show the customer.",
        )
      : say("Wynik wraca do modelu jako dane do następnego kroku.", "The result goes back to the model as the input of its next step."),
    tone: error ? "error" : "ok",
    hops,
    turn: index,
    input,
    output,
    error,
  });
  return steps;
}

/** Walks a saved conversation through the graph, one step per message and tool call, in the order they happened. */
export function replayConversation(conversation: Conversation): FlowReplay {
  const steps: FlowStep[] = [];
  const { turns } = conversation;
  turns.forEach((turn, index) => {
    if (turn.type === "tool") {
      steps.push(...toolSteps(turn, index));
      return;
    }
    if (turn.speaker === "customer") {
      steps.push({ title: say("Klient pisze", "Customer writes"), detail: excerpt(turn.text), hops: TO_MODEL, turn: index });
      return;
    }
    steps.push({ title: say("Asystent odpowiada", "Assistant answers"), detail: excerpt(turn.text), hops: TO_CUSTOMER, turn: index });
    const next = turns[index + 1];
    const answerEnds = !next || (next.type === "message" && next.speaker === "customer");
    if (answerEnds && conversation.source === "chat") {
      steps.push({
        title: say("Czat zapisany w Jakości", "Chat saved to Quality"),
        detail: say(`Gotowa odpowiedź zastępuje zapisaną kopię ${conversation.id}.`, `The completed answer replaces the stored copy of ${conversation.id}.`),
        hops: hopsThrough("chatRoute", "qualityDb"),
        turn: index,
      });
    }
  });
  const { id, title, source, startedAt } = conversation;
  return { conversation: { id, title, source, startedAt, turns }, steps };
}
