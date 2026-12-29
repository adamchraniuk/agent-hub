<script setup lang="ts">
import { say } from "language";
import { computed } from "vue";
import type { ConversationTurn } from "../../../../shared/types.ts";
import { parseRefusal } from "../../../../api/src/backoffice/refusal.ts";
import { customerLanguage } from "../../../../api/src/scenarios/text.ts";
import { catalogueOf, notRunOf } from "../../quality.ts";
import ToolOutput, { hasToolView } from "../customer/ToolOutput.vue";

const props = defineProps<{ turns: ConversationTurn[] }>();

const catalogue = computed(() => catalogueOf(props.turns));

function inputText(input: unknown): string {
  if (input === null || typeof input !== "object") return String(input ?? "");
  return Object.entries(input as Record<string, unknown>)
    .map(([key, value]) => `${key}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`)
    .join(" · ");
}
</script>

<template>
  <ol class="scenario-transcript">
    <li
      v-for="(turn, index) in turns"
      :key="index"
      :class="turn.type === 'message' ? ['message', turn.speaker] : ['tool-call', { failed: !!turn.error }]"
    >
      <template v-if="turn.type === 'message'">
        <span class="who">{{ turn.speaker === "customer" ? say("Klient", "Customer") : turn.speaker === "assistant" ? say("Asystent", "Assistant") : say("Handlowiec", "Rep") }}</span>
        <p class="text" :lang="customerLanguage(turn.text)">{{ turn.text }}</p>
      </template>
      <template v-else>
        <p class="call">
          <span class="who">{{ say("Narzędzie", "Tool") }}</span>
          <code>{{ turn.tool }}</code>
          <span class="input">{{ inputText(turn.input) }}</span>
          <span v-if="notRunOf(turn) === 'app_stopped'" class="code">{{ say("zatrzymane przez aplikację", "stopped by the app") }}</span>
          <span v-else-if="notRunOf(turn) === 'customer_declined'" class="code">{{ say("odrzucone przez klienta", "declined by the customer") }}</span>
          <span v-if="turn.approvedByCustomer" class="code">{{ say("potwierdzone przez klienta", "confirmed by the customer") }}</span>
        </p>
        <p v-if="turn.error" class="tool-error">
          <span v-if="parseRefusal(turn.error)" class="code">{{ parseRefusal(turn.error)?.code }}</span>
          {{ parseRefusal(turn.error)?.message ?? turn.error }}
        </p>
        <div v-else-if="hasToolView(turn.tool, turn.output)">
          <ToolOutput :tool="turn.tool" :output="turn.output" :input="turn.input" :catalogue="catalogue" />
        </div>
        <pre v-else>{{ JSON.stringify(turn.output, null, 2) }}</pre>
      </template>
    </li>
  </ol>
</template>

<style scoped>
.scenario-transcript {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.5rem;
}

.scenario-transcript > li {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 0.5rem 0.75rem;
  min-width: 0;
}

.message.customer {
  background: var(--bg);
  margin-left: clamp(0rem, 8%, 4rem);
}

.message.assistant {
  margin-right: clamp(0rem, 8%, 4rem);
}

.tool-call {
  border-style: dashed;
}

.tool-call.failed {
  border-color: var(--danger);
}

.who {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--muted);
  margin-right: 0.4rem;
}

.text {
  margin: 0.15rem 0 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.call {
  margin: 0 0 0.4rem;
  font-size: 0.85rem;
  overflow-wrap: anywhere;
}

.call .input {
  color: var(--muted);
  margin-left: 0.4rem;
}

.tool-error {
  margin: 0;
}

.code {
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-size: 0.75rem;
  border: 1px solid currentColor;
  border-radius: 999px;
  padding: 0 0.4rem;
  margin-right: 0.3rem;
}
</style>
