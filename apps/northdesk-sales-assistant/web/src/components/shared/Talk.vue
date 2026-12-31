<script setup lang="ts">
import { inSpoken, say } from "language";
import { computed } from "vue";
import type { ConversationTurn } from "../../../../shared/types.ts";
import { TOOL_LABELS } from "../../../../api/src/scenarios/describe.ts";
import { customerLanguage } from "../../../../api/src/scenarios/text.ts";
import { catalogueOf, inputSummary, notRunOf, toolView } from "../../quality.ts";
import { parseRefusal } from "../../refusal.ts";
import ToolOutput from "../customer/ToolOutput.vue";

/** A recorded conversation. `marked` are the numbers of the turns to point at; `open` shows at once what each tool gave. */
const props = defineProps<{ turns: ConversationTurn[]; marked?: Set<number>; open?: boolean }>();
const catalogue = computed(() => catalogueOf(props.turns));

const SPEAKERS = { customer: say("Klient", "Customer"), assistant: say("Asystent", "Assistant") } as const;
type ToolTurn = Extract<ConversationTurn, { type: "tool" }>;

function outcome(turn: ToolTurn): { name: string; tone: string } | undefined {
  const notRun = notRunOf(turn);
  if (notRun === "app_stopped") return { name: say("zatrzymane przez aplikację", "stopped by the app"), tone: "warn" };
  if (notRun === "customer_declined") return { name: say("odrzucone przez klienta", "declined by the customer"), tone: "warn" };
  if (turn.error) return { name: parseRefusal(turn.error) ? say("odmowa", "refused") : say("błąd", "error"), tone: "bad" };
  return turn.approvedByCustomer ? { name: say("potwierdzone przez klienta", "confirmed by the customer"), tone: "ok" } : undefined;
}
const parts = (turn: ToolTurn) => [
  { id: "input" as const, name: say("Pytanie", "Asked"), view: toolView(turn.tool, turn.input, "input") },
  ...(turn.error ? [] : [{ id: "output" as const, name: say("Odpowiedź", "Answer"), view: toolView(turn.tool, turn.output, "output") }]),
];
</script>

<template>
  <ol class="talk">
    <li v-for="(turn, index) in turns" :key="index" :data-turn="index + 1" :class="[turn.type === 'message' ? turn.speaker : 'tool', { marked: marked?.has(index + 1) }]">
      <template v-if="turn.type === 'message'">
        <small><span class="turn">{{ index + 1 }}</span> {{ SPEAKERS[turn.speaker] }}</small>
        <p :lang="customerLanguage(turn.text)">{{ turn.text }}</p>
      </template>
      <details v-else :open="open || undefined">
        <summary>
          <span class="turn">{{ index + 1 }}</span> {{ inSpoken(TOOL_LABELS[turn.tool] ?? { pl: turn.tool, en: turn.tool }) }}
          <span v-if="outcome(turn)" class="tag" :class="outcome(turn)!.tone">{{ outcome(turn)!.name }}</span>
          <small v-if="turn.input !== undefined">{{ inputSummary(turn.input) }}</small>
        </summary>
        <template v-for="part in parts(turn)" :key="part.id">
          <ToolOutput v-if="part.view.type === 'card'" :tool="turn.tool" :output="turn.output" :input="turn.input" :catalogue="catalogue" />
          <div v-else-if="part.id === 'output' || !open">
            <h4>{{ part.name }}</h4>
            <dl v-if="part.view.type === 'fields'">
              <template v-for="(field, position) in part.view.fields" :key="position"><dt>{{ field.label }}</dt><dd>{{ field.value }}</dd></template>
            </dl>
            <small v-if="part.view.type === 'fields' && part.view.hidden > 0">{{ say(`i jeszcze ${part.view.hidden}`, `and ${part.view.hidden} more`) }}</small>
            <p v-if="part.view.type === 'empty'" class="quiet">{{ say("Nic", "Nothing") }}</p>
          </div>
        </template>
        <p v-if="turn.error" class="refused" :class="{ bad: !notRunOf(turn) }">{{ parseRefusal(turn.error)?.message ?? turn.error }}</p>
      </details>
    </li>
  </ol>
</template>

<style scoped>
.talk { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
.talk > li { overflow-wrap: anywhere; border-radius: var(--r2); scroll-margin: 80px; }
.customer { justify-self: end; max-width: 88%; padding: 7px 13px 9px; background: var(--pick); }
.assistant { max-width: 94%; }
.talk p { white-space: pre-wrap; }
.turn { display: inline-block; min-width: 20px; padding: 0 5px; border-radius: var(--pill); box-shadow: inset 0 0 0 1px var(--line); font-size: var(--t1); font-weight: 400; text-align: center; font-variant-numeric: tabular-nums; color: var(--soft); }
.tool { padding: 7px 12px; border: 1px solid var(--line); }
.tool summary { cursor: pointer; font-size: var(--t2); min-height: 26px; }
.tool summary small { display: block; }
.tool details[open] { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
.tool details[open] > summary { margin-bottom: 8px; }
.tool details > :not(summary) + * { margin-top: 10px; }
h4 { font-size: var(--t2); color: var(--soft); font-weight: 600; }
dl { display: grid; grid-template-columns: minmax(80px, max-content) minmax(0, 1fr); gap: 3px 14px; font-size: var(--t2); }
dt { color: var(--soft); }
.refused { font-size: var(--t2); color: var(--warn); }
.refused.bad { color: var(--bad); }
.marked { outline: 2px solid var(--act); outline-offset: 3px; }
.marked .turn { background: var(--act); color: var(--on-act); }
</style>
