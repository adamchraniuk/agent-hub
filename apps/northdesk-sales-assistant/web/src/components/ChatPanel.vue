<script setup lang="ts">
import { useChat } from "@ai-sdk/vue";
import {
  DefaultChatTransport,
  generateId,
  lastAssistantMessageIsCompleteWithApprovalResponses,
} from "ai";
import { say } from "language";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { parseRefusal } from "../refusal.ts";
import {
  collectKnowledge,
  previewAmendment,
  previewOrder,
  previewDelivery,
  previewOrderer,
  salesDocument,
  type SalesMessage,
  type SalesPart,
} from "../salesChat.ts";
import AmendApproval from "./customer/AmendApproval.vue";
import DeliveryDetails from "./customer/DeliveryDetails.vue";
import OrdererDetails from "./customer/OrdererDetails.vue";
import OrderSummary from "./customer/OrderSummary.vue";
import ResultCard from "./customer/ResultCard.vue";
import ToolOutput from "./customer/ToolOutput.vue";

const props = defineProps<{ available: boolean; active: boolean }>();
const emit = defineEmits<{ finished: [] }>();

type OrderToolPart = Extract<SalesPart, { type: "tool-requestOrder" | "tool-amendOrderRequest" }>;

const EXAMPLES = [
  say("Potrzebuję 30 ryz papieru A4", "I need 30 reams of A4 paper"),
  say("Czy macie segregatory A4 75 mm?", "Do you have A4 75 mm lever arch files?"),
  say("Co zwykle kupuje się razem z tonerem?", "What do people usually buy with toner?"),
  say("Pokaż moje ostatnie zamówienia", "Show my recent orders"),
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
let pinnedToBottom = true;

const busy = computed(() => status.value === "submitted" || status.value === "streaming");
const knowledge = computed(() => collectKnowledge(messages.value));

function isOrderTool(part: SalesPart): part is OrderToolPart {
  return part.type === "tool-requestOrder" || part.type === "tool-amendOrderRequest";
}

function awaitsCustomer(part: OrderToolPart): boolean {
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

const AMEND_FORWARDING: Record<AmendChange, string> = {
  lines: say("Dopisujemy do zamówienia…", "Adding to the order…"),
  delivery: say("Zmieniamy adres dostawy…", "Changing the delivery address…"),
  both: say("Zmieniamy zamówienie…", "Changing the order…"),
};

/**
 * The customer reads products, prices and availability in the assistant's own words; the chat shows a card only
 * for the order steps they confirm and for what was sent.
 */
function shown(part: SalesPart): boolean {
  if (part.type === "text") return part.text.trim() !== "";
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
  const pending = pendingApproval.value;
  if (pending?.type === "tool-amendOrderRequest") {
    return amendChange(pending.input) === "lines"
      ? say("Proszę potwierdzić lub odrzucić dopisanie", "Please confirm or decline the added items")
      : say("Proszę potwierdzić lub odrzucić zmianę", "Please confirm or decline the change");
  }
  if (awaitingApproval.value) return say("Proszę potwierdzić lub anulować zamówienie", "Please confirm or cancel the order");
  return say("Proszę wpisać wiadomość…", "Write a message…");
});

/** A refusal carries its own message; anything else gets a generic sentence plus the raw text. */
function failure(part: OrderToolPart & { errorText: string }): { sentence: string; detail?: string } {
  const refusal = parseRefusal(part.errorText);
  if (refusal) return { sentence: refusal.message };
  return { sentence: TOOL_ERRORS[part.type], detail: part.errorText };
}

/** The AI SDK gives the whole body of a refused request as the message. */
function reasonOf({ message }: Error): string {
  try {
    return (JSON.parse(message) as { error?: string }).error ?? message;
  } catch {
    return message;
  }
}

function scrollToEnd() {
  if (!props.active) return;
  window.scrollTo({ top: document.documentElement.scrollHeight });
  pinnedToBottom = true;
}

function onScroll() {
  if (!props.active) return;
  const { scrollHeight } = document.documentElement;
  pinnedToBottom = window.innerHeight + window.scrollY >= scrollHeight - 160;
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
  pinnedToBottom = true;
  void addToolApprovalResponse({ id, approved });
}

function reset() {
  if (busy.value) void stop();
  chatId.value = generateId();
  draft.value = "";
  void nextTick(() => {
    resize();
    window.scrollTo({ top: 0 });
    input.value?.focus();
  });
}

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

onMounted(() => window.addEventListener("scroll", onScroll, { passive: true }));
onUnmounted(() => window.removeEventListener("scroll", onScroll));
</script>

<template>
  <section class="customer-chat" :aria-label="say('Asystent zamówień', 'Order assistant')">
    <header class="chat-head">
      <div class="chat-who">
        <span class="avatar" aria-hidden="true">N</span>
        <div>
          <h2>{{ say("Asystent zamówień", "Order assistant") }}</h2>
          <p>{{ say("Northdesk · hurtownia artykułów biurowych", "Northdesk · office supplies wholesaler") }}</p>
        </div>
      </div>
      <button
        type="button"
        class="ghost"
        :disabled="messages.length === 0 && !busy"
        @click="reset"
      >
        {{ say("Nowa rozmowa", "New chat") }}
      </button>
    </header>

    <div v-if="messages.length === 0" class="welcome">
      <h3>{{ say("Dzień dobry! W czym możemy pomóc?", "Hello! How can we help?") }}</h3>
      <p>
        {{ say("Sprawdzimy dostępność i ceny, podpowiemy zamienniki i przygotujemy zamówienie do potwierdzenia. Ceny podajemy netto.", "We check stock and prices, suggest substitutes and prepare an order for you to confirm. Prices are net.") }}
      </p>
      <p v-if="!available" class="unavailable" role="status">
        {{ say("Asystent jest chwilowo niedostępny. Prosimy spróbować ponownie później.", "The assistant is not available at the moment. Please try again later.") }}
      </p>
      <div v-else class="chips" role="group" :aria-label="say('Przykładowe pytania', 'Example questions')">
        <button
          v-for="example in EXAMPLES"
          :key="example"
          type="button"
          class="chip-button"
          :disabled="busy"
          @click="send(example)"
        >
          {{ example }}
        </button>
      </div>
    </div>

    <ol class="messages" role="log" aria-live="polite" aria-relevant="additions">
      <template v-for="message in messages" :key="message.id">
        <li v-if="message.role === 'user'" class="row user">
          <p class="bubble">
            {{
              message.parts
                .map((part) => (part.type === "text" ? part.text : ""))
                .join("")
                .trim()
            }}
          </p>
        </li>

        <li v-else-if="message.parts.some(shown)" class="row assistant">
          <span class="avatar small" aria-hidden="true">N</span>
          <div class="parts">
            <template v-for="(part, index) in message.parts" :key="index">
              <p v-if="part.type === 'text' && shown(part)" class="bubble">{{ part.text.trim() }}</p>

              <template v-else-if="part.type === 'tool-requestOrder' && shown(part)">
                <ResultCard
                  v-if="part.state === 'approval-requested' && !part.approval.isAutomatic"
                  tone="warn"
                   :title="say('Podsumowanie zamówienia', 'Order summary')"
                   :label="say('Czeka na potwierdzenie', 'Waits for confirmation')"
                  class="order-approval"
                >
                  <OrdererDetails :orderer="previewOrderer(part.input, knowledge)" />
                  <template v-for="preview in [previewDelivery(part.input, knowledge)]" :key="0">
                    <DeliveryDetails
                      v-if="preview"
                      :delivery="preview.delivery"
                      :from-account="preview.fromAccount"
                      :document="salesDocument(part.input)"
                    />
                  </template>
                  <OrderSummary :summary="previewOrder(part.input, knowledge)" />
                  <p v-if="part.input.secondRequest" class="approval-note">
                    {{ say("To druga taka sama prośba: obie trafią do Northdesk osobno.", "This is a second request just like the open one: Northdesk will get both.") }}
                  </p>
                  <p class="approval-note">
                    {{ say("Po potwierdzeniu zamówienie trafi do pracownika Northdesk, który je sprawdzi i potwierdzi.", "After you confirm, a Northdesk employee will check the order and confirm it.") }}
                  </p>
                  <div class="approval-actions">
                    <button
                      type="button"
                      class="primary big"
                      @click="approve(part.approval.id, true)"
                    >
                      {{ say("Potwierdzam zamówienie", "Confirm the order") }}
                    </button>
                    <button type="button" class="ghost" @click="approve(part.approval.id, false)">
                      {{ say("Anuluj", "Cancel") }}
                    </button>
                  </div>
                </ResultCard>
                <p v-else-if="declined(part)" class="note">
                  {{ say("Zamówienie anulowane — nic nie zostało wysłane.", "Order cancelled. Nothing was sent.") }}
                </p>
                <p v-else-if="forwarding(part)" class="pending">{{ say("Przekazujemy zamówienie…", "Passing on the order…") }}</p>
                <ToolOutput
                  v-else-if="part.state === 'output-available'"
                  tool="requestOrder"
                  :output="part.output"
                  :catalogue="knowledge.catalogue"
                />
                <div
                  v-else-if="part.state === 'output-error'"
                  class="tool-failure"
                  :class="{ refusal: !failure(part).detail }"
                  role="alert"
                >
                  <p>{{ failure(part).sentence }}</p>
                  <small v-if="failure(part).detail">{{ failure(part).detail }}</small>
                </div>
              </template>

              <template v-else-if="part.type === 'tool-amendOrderRequest' && shown(part)">
                <AmendApproval
                  v-if="part.state === 'approval-requested' && !part.approval.isAutomatic"
                  :preview="previewAmendment(part.input, knowledge)"
                  @approve="approve(part.approval.id, true)"
                  @deny="approve(part.approval.id, false)"
                />
                <p v-else-if="declined(part)" class="note">{{ AMEND_DECLINED[amendChange(part.input)] }}</p>
                <p v-else-if="forwarding(part)" class="pending">{{ AMEND_FORWARDING[amendChange(part.input)] }}</p>
                <ToolOutput
                  v-else-if="part.state === 'output-available'"
                  tool="amendOrderRequest"
                  :output="part.output"
                  :catalogue="knowledge.catalogue"
                />
                <div
                  v-else-if="part.state === 'output-error'"
                  class="tool-failure"
                  :class="{ refusal: !failure(part).detail }"
                  role="alert"
                >
                  <p>{{ failure(part).sentence }}</p>
                  <small v-if="failure(part).detail">{{ failure(part).detail }}</small>
                </div>
              </template>
            </template>
          </div>
        </li>
      </template>

      <li v-if="working" class="row assistant">
        <span class="avatar small" aria-hidden="true">N</span>
        <p class="bubble typing" role="status">
          <span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>
          {{ say("Sprawdzamy…", "Checking…") }}
        </p>
      </li>
    </ol>

    <div v-if="error" class="chat-error" role="alert">
      <div>
        <p>{{ say("Nie udało się uzyskać odpowiedzi asystenta.", "The assistant did not answer.") }}</p>
        <small>{{ reasonOf(error) }}</small>
      </div>
      <button type="button" class="ghost" :disabled="busy" @click="regenerate()">
        {{ say("Ponów", "Try again") }}
      </button>
    </div>

    <form class="composer-bar" @submit.prevent="submit">
      <div class="composer-box" :class="{ locked: awaitingApproval || !available }">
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
        <button v-if="busy" type="button" class="ghost" @click="stop()">{{ say("Zatrzymaj", "Stop") }}</button>
        <button v-else type="submit" class="primary" :disabled="!canSend">{{ say("Wyślij", "Send") }}</button>
      </div>
      <p class="composer-hint">{{ say("Enter — wysłanie · Shift+Enter — nowa linia", "Enter to send · Shift+Enter for a new line") }}</p>
    </form>
  </section>
</template>

<style scoped>
.customer-chat {
  width: 100%;
  max-width: 50rem;
  margin: 0 auto;
  min-height: calc(100dvh - var(--topbar-height, 3.6rem));
  display: flex;
  flex-direction: column;
  padding: 1.25rem 1.25rem 0;
}

.chat-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--line);
}

.chat-who {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  min-width: 0;
}

.chat-who h2 {
  margin: 0;
  font-size: 1.1rem;
  text-transform: none;
  letter-spacing: 0;
  color: var(--ink);
}

.chat-who p {
  margin: 0;
  font-size: 0.82rem;
  color: var(--muted);
}

.avatar {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 50%;
  background: var(--accent);
  color: var(--accent-ink);
  font-weight: 800;
  letter-spacing: 0.02em;
}

.avatar.small {
  width: 1.75rem;
  height: 1.75rem;
  font-size: 0.8rem;
  margin-top: 0.15rem;
}

button.ghost {
  background: transparent;
  white-space: nowrap;
}

button.ghost:hover:not(:disabled) {
  background: color-mix(in srgb, var(--ink) 6%, transparent);
}

button.primary:hover:not(:disabled) {
  filter: brightness(1.08);
}

.welcome {
  padding: 2.5rem 0 1rem;
  text-align: center;
}

.welcome h3 {
  margin: 0 0 0.4rem;
  font-size: 1.35rem;
}

.welcome p {
  margin: 0 auto;
  max-width: 34rem;
  color: var(--muted);
}

.welcome .unavailable {
  margin-top: 1.25rem;
  color: var(--gap-ink);
  background: var(--gap);
  border-radius: 10px;
  padding: 0.6rem 0.9rem;
  display: inline-block;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
  margin-top: 1.4rem;
}

.chip-button {
  border-radius: 999px;
  padding: 0.45rem 0.95rem;
  background: var(--surface);
  border-color: var(--line);
  transition: border-color 0.15s, color 0.15s;
}

.chip-button:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.messages {
  list-style: none;
  margin: 0;
  padding: 1.25rem 0 1rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  flex: 1;
}

.row {
  display: flex;
  gap: 0.6rem;
  min-width: 0;
}

.row.user {
  justify-content: flex-end;
}

.parts {
  display: grid;
  gap: 0.6rem;
  flex: 1;
  min-width: 0;
}

.bubble {
  margin: 0;
  padding: 0.6rem 0.9rem;
  border-radius: 16px;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-width: 100%;
}

.assistant .bubble {
  background: var(--surface);
  border: 1px solid var(--line);
  border-top-left-radius: 6px;
  justify-self: start;
}

.user .bubble {
  max-width: min(36rem, 85%);
  background: var(--accent);
  color: var(--accent-ink);
  border-bottom-right-radius: 6px;
}

.typing {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--muted);
  font-size: 0.88rem;
  align-self: flex-start;
}

.dots {
  display: inline-flex;
  gap: 3px;
}

.dots i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--muted);
  animation: blink 1.2s infinite ease-in-out;
}

.dots i:nth-child(2) {
  animation-delay: 0.15s;
}

.dots i:nth-child(3) {
  animation-delay: 0.3s;
}

@keyframes blink {
  0%,
  80%,
  100% {
    opacity: 0.25;
  }
  40% {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dots i {
    animation: none;
    opacity: 0.6;
  }
}

.pending {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.88rem;
  color: var(--muted);
  justify-self: start;
}

.pending::before {
  content: "";
  width: 0.85rem;
  height: 0.85rem;
  border-radius: 50%;
  border: 2px solid var(--line);
  border-top-color: var(--accent);
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .pending::before {
    animation: none;
  }
}

.note {
  margin: 0;
  font-size: 0.88rem;
  color: var(--muted);
  justify-self: start;
}

.tool-failure {
  border-radius: 10px;
  padding: 0.55rem 0.8rem;
  background: color-mix(in srgb, var(--danger) 9%, var(--surface));
  border: 1px solid color-mix(in srgb, var(--danger) 35%, var(--line));
}

.tool-failure p {
  margin: 0;
  color: var(--danger);
  font-weight: 600;
}

.tool-failure.refusal {
  background: color-mix(in srgb, var(--gap) 55%, var(--surface));
  border-color: color-mix(in srgb, var(--gap-ink) 30%, var(--line));
}

.tool-failure.refusal p {
  color: var(--ink);
  font-weight: 500;
}

.tool-failure small,
.chat-error small {
  display: block;
  margin-top: 0.15rem;
  font-size: 0.76rem;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.order-approval {
  box-shadow: inset 3px 0 0 #c98a1b, 0 6px 24px -12px color-mix(in srgb, var(--ink) 40%, transparent);
}

.approval-note {
  margin: 0.75rem 0 0;
  font-size: 0.82rem;
  color: var(--muted);
}

.approval-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.75rem;
}

button.big {
  padding: 0.6rem 1.2rem;
  font-weight: 700;
}

.chat-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  margin-bottom: 0.75rem;
  padding: 0.6rem 0.8rem;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--danger) 35%, var(--line));
  background: color-mix(in srgb, var(--danger) 8%, var(--surface));
}

.chat-error p {
  margin: 0;
  color: var(--danger);
  font-weight: 600;
}

.composer-bar {
  position: sticky;
  bottom: 0;
  padding: 0.5rem 0 0.75rem;
  background: linear-gradient(to bottom, transparent, var(--bg) 0.75rem);
}

.composer-box {
  display: flex;
  align-items: flex-end;
  gap: 0.5rem;
  padding: 0.45rem;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  box-shadow: 0 4px 18px -10px color-mix(in srgb, var(--ink) 35%, transparent);
}

.composer-box:has(textarea:focus-visible) {
  border-color: var(--accent);
  outline: 2px solid color-mix(in srgb, var(--accent) 35%, transparent);
}

.composer-box.locked {
  background: color-mix(in srgb, var(--surface) 60%, var(--bg));
}

.composer-box textarea {
  flex: 1;
  min-width: 0;
  resize: none;
  border: none;
  background: transparent;
  padding: 0.45rem 0.5rem;
  line-height: 1.45;
  max-height: 10.5rem;
}

.composer-box textarea:focus-visible {
  outline: none;
}

.composer-box textarea:disabled {
  opacity: 1;
  color: var(--muted);
}

.composer-box button {
  flex: none;
  border-radius: 10px;
  padding: 0.5rem 1rem;
  font-weight: 600;
}

.composer-box button.primary:disabled {
  opacity: 1;
  background: var(--line);
  border-color: var(--line);
  color: var(--muted);
}

.composer-hint {
  margin: 0.3rem 0.2rem 0;
  font-size: 0.72rem;
  color: var(--muted);
}

@media (max-width: 600px) {
  .customer-chat {
    padding: 0.75rem 0.75rem 0;
  }

  .welcome {
    padding-top: 1.5rem;
  }

  .composer-hint {
    display: none;
  }

  .avatar.small {
    display: none;
  }
}
</style>
