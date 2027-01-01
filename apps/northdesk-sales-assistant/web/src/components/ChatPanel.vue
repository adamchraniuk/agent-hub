<script setup lang="ts">
import { useChat } from "@ai-sdk/vue";
import {
  DefaultChatTransport,
  generateId,
  lastAssistantMessageIsCompleteWithApprovalResponses,
} from "ai";
import { say } from "language";
import { computed, nextTick, reactive, ref, watch } from "vue";
import { hasConversation } from "../conversation.ts";
import { canRetry, isLost, withRefusal, withResults } from "../cutOff.ts";
import { parseRefusal } from "../refusal.ts";
import { collectKnowledge, type SalesMessage, type SalesPart } from "../salesChat.ts";
import { useUnsaved } from "../unsaved.ts";
import OrderConfirmation from "./customer/OrderConfirmation.vue";
import ToolOutput from "./customer/ToolOutput.vue";
import Icon from "./shared/Icon.vue";

const props = defineProps<{ available: boolean; active: boolean }>();
const emit = defineEmits<{ finished: [] }>();

type OrderToolPart = Extract<SalesPart, { type: "tool-requestOrder" | "tool-amendOrderRequest" }>;

const ASKS_ORDERS = say("Pokaż moje ostatnie zamówienia", "Show my recent orders");
const EXAMPLES = [
  say("Potrzebuję 30 ryz papieru A4", "I need 30 reams of A4 paper"),
  say("Czy macie segregatory A4 75 mm?", "Do you have A4 75 mm lever arch files?"),
  say("Co zwykle kupuje się razem z tonerem?", "What do people usually buy with toner?"),
  ASKS_ORDERS,
];

const TOOL_ERRORS: Record<OrderToolPart["type"], string> = {
  "tool-requestOrder": say("Nie udało się przekazać zamówienia. Prosimy spróbować ponownie za chwilę.", "The order could not be passed on. Please try again in a moment."),
  "tool-amendOrderRequest":
    say("Nie udało się dopisać produktów do zamówienia. Prosimy spróbować ponownie za chwilę.", "The products could not be added to the order. Please try again in a moment."),
};

const transport = new DefaultChatTransport({ api: "/api/chat" });
const chatId = ref(generateId());
const { messages, sendMessage, status, error, addToolApprovalResponse, stop, regenerate } =
  useChat<SalesMessage>(() => ({
    id: chatId.value,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  }));

const draft = ref("");
const input = ref<HTMLTextAreaElement>();
const talk = ref<HTMLElement>();
/** Approvals with a decision on its way, so a double click sends one. */
const decided = reactive(new Set<string>());
let pinnedToBottom = true;

const busy = computed(() => status.value === "submitted" || status.value === "streaming");
const knowledge = computed(() => collectKnowledge(messages.value));

function isOrderTool(part: SalesPart): part is OrderToolPart {
  return part.type === "tool-requestOrder" || part.type === "tool-amendOrderRequest";
}

type AskingPart = Extract<OrderToolPart, { state: "approval-requested" }>;

function awaitsCustomer(part: OrderToolPart): part is AskingPart {
  return part.state === "approval-requested" && !part.approval.isAutomatic;
}

function declined(part: OrderToolPart): boolean {
  return part.state === "output-denied" || (part.state === "approval-responded" && !part.approval.approved);
}

function forwarding(part: OrderToolPart): boolean {
  return part.state === "approval-responded" && part.approval.approved;
}

/** The server can decide an approval itself; a call it turned down never reached the customer, so it leaves no trace. */
function decidedAutomatically(part: OrderToolPart): boolean {
  if (part.state === "approval-requested") return part.approval.isAutomatic === true;
  if (part.state === "approval-responded" || part.state === "output-denied") {
    return part.approval.isAutomatic === true && !part.approval.approved;
  }
  return false;
}

type AmendChange = "lines" | "delivery" | "both";

function amendChange(input: { lines?: unknown[]; delivery?: unknown } | undefined): AmendChange {
  const lines = (input?.lines?.length ?? 0) > 0;
  if (input?.delivery) return lines ? "both" : "delivery";
  return "lines";
}

const AMEND_DECLINED: Record<AmendChange, string> = {
  lines: say("Nic nie zostało dopisane.", "Nothing was added."),
  delivery: say("Adres dostawy się nie zmienił.", "The delivery address did not change."),
  both: say("Nic nie zostało zmienione.", "Nothing was changed."),
};

const declinedWords = (part: OrderToolPart) =>
  part.type === "tool-amendOrderRequest" ? AMEND_DECLINED[amendChange(part.input)] : say("Zamówienie anulowane. Nic nie zostało wysłane.", "Order cancelled. Nothing was sent.");

const withdrawn = (part: SalesPart) => part.type === "tool-cancelOrderRequest" && part.state === "output-available";

/**
 * The customer reads products, prices and availability in the assistant's own words; the chat shows a card only
 * for the order steps they confirm, for what was sent and for what was withdrawn.
 */
function shown(part: SalesPart): boolean {
  if (part.type === "text") return part.text.trim() !== "";
  if (withdrawn(part)) return true;
  return (
    isOrderTool(part) &&
    part.state !== "input-streaming" &&
    part.state !== "input-available" &&
    !decidedAutomatically(part)
  );
}

const pendingApproval = computed(() =>
  messages.value
    .at(-1)
    ?.parts.find((part): part is OrderToolPart => isOrderTool(part) && awaitsCustomer(part)),
);
const lost = computed(() => !busy.value && (messages.value.at(-1)?.parts.some(isLost) ?? false));
const awaitingApproval = computed(() => pendingApproval.value !== undefined);

const working = computed(() => {
  if (!busy.value) return false;
  const last = messages.value.at(-1);
  if (!last || last.role !== "assistant") return true;
  const part = last.parts.filter(shown).at(-1);
  if (!part) return true;
  if (part.type === "text") return part.state !== "streaming";
  return isOrderTool(part) && !forwarding(part) && !awaitsCustomer(part);
});

const canSend = computed(
  () => props.available && !busy.value && !awaitingApproval.value && draft.value.trim() !== "",
);

const placeholder = computed(() => {
  if (!props.available) return say("Asystent jest chwilowo niedostępny", "The assistant is not available at the moment");
  if (awaitingApproval.value) return say("Potwierdź albo anuluj", "Confirm or cancel first");
  return say("Napisz wiadomość…", "Write a message…");
});

/** A refusal carries its own message; anything else gets a generic sentence plus the raw text. */
function failure(part: OrderToolPart & { errorText: string }): { sentence: string; detail?: string } {
  const refusal = parseRefusal(part.errorText);
  if (refusal) return { sentence: refusal.message };
  return { sentence: TOOL_ERRORS[part.type], detail: part.errorText };
}

/** The AI SDK gives the whole body of a refused request as the message. */
function refusalOf({ message }: Error): string | undefined {
  try {
    return (JSON.parse(message) as { error?: string }).error;
  } catch {
    return undefined;
  }
}
const refusal = computed(() => error.value && refusalOf(error.value));
const refusedDecision = ref(false);
watch(refusal, (message) => {
  refusedDecision.value = message !== undefined && lost.value;
  if (message !== undefined && lost.value) messages.value = withRefusal(messages.value, message);
});

function scrollToEnd() {
  if (!props.active) return;
  talk.value?.scrollTo({ top: talk.value.scrollHeight });
  pinnedToBottom = true;
}

function onScroll() {
  const { scrollHeight, scrollTop, clientHeight } = talk.value!;
  if (props.active) pinnedToBottom = scrollTop + clientHeight >= scrollHeight - 160;
}

function resize() {
  const element = input.value;
  if (!element) return;
  element.style.height = "auto";
  element.style.height = `${Math.min(element.scrollHeight, 168)}px`;
}

async function send(text: string) {
  const message = text.trim();
  if (!message || !props.available || busy.value || awaitingApproval.value) return;
  pinnedToBottom = true;
  messages.value = withResults(messages.value);
  await sendMessage({ text: message });
}

function submit() {
  if (!canSend.value) return;
  const text = draft.value;
  draft.value = "";
  void nextTick(resize);
  void send(text);
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    submit();
  }
}

function approve(id: string, approved: boolean) {
  if (decided.has(id)) return;
  decided.add(id);
  pinnedToBottom = true;
  void addToolApprovalResponse({ id, approved });
}

/** What a new conversation would throw away without a trace. */
const atRisk = computed(() => {
  if (awaitingApproval.value) return say("Zamówienie czeka na Twoje potwierdzenie i nie zostanie wysłane.", "An order waits for your confirmation and will not be sent.");
  if (lost.value) return say("Nie wiadomo jeszcze, czy ostatnie zamówienie doszło do Northdesk.", "It is not known yet whether the last order reached Northdesk.");
  if (busy.value && messages.value.at(-1)?.parts.some((part) => isOrderTool(part) && forwarding(part))) return say("Właśnie przekazuję Twoją decyzję.", "Your decision is being passed on right now.");
  if (draft.value.trim()) return say("Wpisana wiadomość zniknie.", "The message you typed will be gone.");
  return undefined;
});

function reset() {
  if (atRisk.value && !confirm(`${atRisk.value} ${say("Zacząć nową rozmowę?", "Start a new chat?")}`)) return;
  if (busy.value) void stop();
  chatId.value = generateId();
  draft.value = "";
  void nextTick(() => {
    resize();
    input.value?.focus();
  });
}

watch(() => messages.value.length > 0, (has) => { hasConversation.value = has; });

watch(status, (value, previous) => {
  if (value === "ready" && previous !== "ready") emit("finished");
});

watch([messages, working], async () => {
  if (!pinnedToBottom) return;
  await nextTick();
  scrollToEnd();
});

watch(
  () => props.active,
  async (active) => {
    if (!active) return;
    await nextTick();
    scrollToEnd();
  },
);

useUnsaved(() => draft.value.trim() !== "" || awaitingApproval.value);
</script>

<template>
  <main class="chat">
    <div ref="talk" class="talk" @scroll.passive="onScroll">
      <div v-if="messages.length === 0" class="welcome">
        <h2>{{ say("Dzień dobry! W czym możemy pomóc?", "Hello! How can we help?") }}</h2>
        <p v-if="!available" class="issue" role="status">
          {{ say("Asystent jest chwilowo niedostępny. Prosimy spróbować ponownie później.", "The assistant is not available at the moment. Please try again later.") }}
        </p>
        <template v-else>
          <p>{{ say("Sprawdzimy dostępność i ceny, podpowiemy zamienniki i przygotujemy zamówienie do potwierdzenia. Ceny podajemy netto.", "We check stock and prices, suggest substitutes and prepare an order for you to confirm. Prices are net.") }}</p>
          <div class="examples" role="group" :aria-label="say('Przykładowe pytania', 'Example questions')">
            <button v-for="example in EXAMPLES" :key="example" type="button" :disabled="busy" @click="send(example)">{{ example }}</button>
          </div>
        </template>
      </div>

      <ol class="messages" role="log" aria-live="polite" aria-relevant="additions" :aria-label="say('Rozmowa', 'Conversation')">
        <template v-for="message in messages" :key="message.id">
          <li v-if="message.role === 'user'" class="user">
            <p class="text">{{ message.parts.map((part) => (part.type === "text" ? part.text : "")).join("").trim() }}</p>
          </li>
          <li v-else-if="message.parts.some(shown)">
            <template v-for="(part, index) in message.parts" :key="index">
              <p v-if="part.type === 'text' && shown(part)" class="text">{{ part.text.trim() }}</p>
              <ToolOutput v-else-if="part.type === 'tool-cancelOrderRequest' && part.state === 'output-available'" tool="cancelOrderRequest" :output="part.output" :catalogue="knowledge.catalogue" />
              <template v-else-if="isOrderTool(part) && shown(part)">
                <OrderConfirmation v-if="awaitsCustomer(part)" :part="part" :knowledge="knowledge" :sending="decided.has(part.approval.id)" @decide="approve(part.approval.id, $event)" />
                <p v-else-if="declined(part)" class="quiet">{{ declinedWords(part) }}</p>
                <p v-else-if="forwarding(part) && busy" class="waits" role="status">{{ say("Przekazuję Twoją decyzję…", "Passing on your decision…") }}</p>
                <div v-else-if="isLost(part)" class="issue">
                  <p>{{ say("Praca została przerwana po Twoim potwierdzeniu. Nie wiadomo, czy zamówienie doszło do Northdesk. Zapytaj o nie asystenta, zanim zamówisz jeszcze raz.", "The work was cut off after your confirmation. It is not known whether the order reached Northdesk. Ask the assistant about it before you order again.") }}</p>
                  <div v-if="lost && message === messages.at(-1)"><button type="button" :disabled="!available" @click="send(ASKS_ORDERS)">{{ say("Zapytaj o ostatnie zamówienia", "Ask about recent orders") }}</button></div>
                </div>
                <ToolOutput v-else-if="part.state === 'output-available'" :tool="part.type.slice(5)" :output="part.output" :catalogue="knowledge.catalogue" />
                <div v-else-if="part.state === 'output-error'" class="issue" :class="{ bad: failure(part).detail }" role="alert">
                  <p>{{ failure(part).sentence }}</p>
                  <small v-if="failure(part).detail">{{ failure(part).detail }}</small>
                </div>
              </template>
            </template>
          </li>
        </template>
        <li v-if="working"><p class="waits" role="status">{{ say("Sprawdzamy…", "Checking…") }}</p></li>
        <li v-if="error && !lost && !refusedDecision">
          <div v-if="!canRetry(messages.at(-1))" class="issue" role="alert">
            <p>{{ say("Odpowiedź urwała się po Twojej decyzji. Napisz wiadomość, żeby rozmawiać dalej.", "The answer was cut off after your decision. Write a message to go on.") }}</p>
          </div>
          <div v-else class="issue bad" role="alert">
            <p><b>{{ say("Nie udało się uzyskać odpowiedzi asystenta.", "The assistant did not answer.") }}</b></p>
            <small>{{ refusal ?? error.message }}</small>
            <div><button type="button" :disabled="busy" @click="regenerate()">{{ say("Ponów", "Try again") }}</button></div>
          </div>
        </li>
      </ol>
    </div>

    <form class="composer" @submit.prevent="submit">
      <button v-if="messages.length > 0" type="button" class="fresh" :aria-label="say('Nowa rozmowa', 'New chat')" @click="reset">
        <Icon name="plus" /><span>{{ say("Nowa rozmowa", "New chat") }}</span>
      </button>
      <div class="box">
        <textarea
          ref="input"
          v-model="draft"
          rows="1"
          :disabled="!available || awaitingApproval"
          :placeholder="placeholder"
          :aria-label="say('Wiadomość do asystenta', 'Message to the assistant')"
          @input="resize"
          @keydown="onKeydown"
        ></textarea>
        <button v-if="busy" type="button" @click="stop()">{{ say("Zatrzymaj", "Stop") }}</button>
        <button v-else type="submit" class="main" :disabled="!canSend">{{ say("Wyślij", "Send") }}</button>
      </div>
    </form>
  </main>
</template>

<style scoped>
.chat { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.talk { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.welcome, .messages, .composer { width: 100%; max-width: 900px; margin: 0 auto; padding-inline: 18px; }
.welcome { display: grid; gap: 14px; justify-items: start; padding-top: 12vh; }
.welcome h2 { font-size: var(--t5); }
.welcome > p { max-width: 60ch; }
.examples { display: flex; flex-wrap: wrap; gap: 8px; }
.messages { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; padding-block: 22px; }
.messages:empty { display: none; }
li { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
.text { white-space: pre-wrap; overflow-wrap: anywhere; }
.user .text { justify-self: end; max-width: min(600px, 85%); padding: 9px 14px; border-radius: 14px 14px 4px 14px; background: var(--pick); }
.issue { overflow-wrap: anywhere; }
.composer { display: flex; align-items: flex-end; gap: 8px; padding-block: 9px 12px; }
.fresh { flex: none; display: inline-flex; align-items: center; gap: 6px; min-height: 50px; }
.box { flex: 1; display: flex; align-items: flex-end; gap: 6px; padding: 4px; border: 1px solid var(--edge); border-radius: var(--r2); background: var(--raise); }
.box:focus-within { border-color: var(--act); }
.box:has(textarea:focus-visible) { outline: var(--ring) solid var(--act); outline-offset: 1px; }
.box:has(textarea:disabled) { background: var(--side); }
.box textarea { flex: 1; min-height: 40px; max-height: 168px; padding: 8px 10px; border: 0; background: none; resize: none; }
.box textarea:focus-visible { outline: none; }
.box button { flex: none; min-height: 40px; border-radius: 7px; }
@media (max-width: 600px) {
  .welcome, .messages, .composer { padding-inline: 12px; }
  .fresh { width: 50px; justify-content: center; padding: 0; }
  .fresh span { display: none; }
  .box { gap: 2px; }
}
</style>
