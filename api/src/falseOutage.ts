import type { LanguageModel } from "ai";

type Prompt = Parameters<Extract<LanguageModel, { specificationVersion: "v4" }>["doGenerate"]>[0]["prompt"];

const NOW = "teraz|chwilowo|obecnie|jeszcze|w tej chwili|w tym momencie|dziś|dzisiaj";
const LOOK_UP = "sprawdzić|wysłać|pobrać|zweryfikować|odczytać|przygotować";
const OUTAGE = [
  /(narzędzi|funkcj|system|usług)\p{L}*[^.!?]{0,80}(niedostępn|nie działa|awari)/iu,
  new RegExp(`nie (możemy|mogę|jesteśmy w stanie|jestem w stanie)[^.!?]{0,30}(${NOW})[^.!?]{0,40}(${LOOK_UP})`, "iu"),
  new RegExp(`nie udało[^.!?]{0,40}(${LOOK_UP})`, "iu"),
  /\b(tools?|system|function|service)\b[^.!?]{0,60}\b(unavailable|not working|down)\b/i,
];
/** Taking back an earlier claim is what we want to hear. */
const CORRECTION = /wcześniej|poprzedni|earlier|previous/i;

export const claimsOutage = (text: string): boolean =>
  text.split(/(?<=[.!?;])\s+/).some((sentence) => !CORRECTION.test(sentence) && OUTAGE.some((pattern) => pattern.test(sentence)));

/** Whether a tool failed or was refused since the customer's last message, so the claim may be true. */
export function toolFailed(prompt: Prompt): boolean {
  const lastFromCustomer = prompt.findLastIndex((message) => message.role === "user");
  return prompt.slice(lastFromCustomer + 1).some(
    (message) =>
      message.role === "tool" &&
      message.content.some((part) => part.type === "tool-result" && ["error-text", "error-json", "execution-denied"].includes(part.output.type)),
  );
}
