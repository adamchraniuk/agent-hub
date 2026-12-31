<script setup lang="ts">
import { say } from "language";
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import type { ConversationDetail, ConversationSummary } from "../../../../shared/types.ts";
import { headOf, summarize } from "../../../../api/src/quality/summary.ts";
import { api } from "../../api.ts";
import { dateTime } from "../../localFormat.ts";
import { attempt, quality, showMoreConversations, updateSummary } from "../../quality.ts";
import { useUnsaved } from "../../unsaved.ts";
import Desk from "../shared/Desk.vue";
import Talk from "../shared/Talk.vue";
import QualityVerdicts from "./QualityVerdicts.vue";

const selected = ref<string>();
const isOpen = ref(false);
const detail = ref<ConversationDetail>();
const note = ref("");
const evaluationId = ref<string>();
const evaluatingId = ref<string>();
const marked = ref<number[]>([]);
/** Where there is no room for both, one of them is on the screen. */
const side = ref<"talk" | "verdicts">("talk");
const talk = useTemplateRef("talk");

const markedTurns = computed(() => new Set(marked.value));
const savedNote = computed(() => detail.value?.conversation.mark?.note ?? "");
const { mayLeave } = useUnsaved(() => detail.value !== undefined && note.value.trim() !== savedNote.value);

const SOURCES = { sample: say("Przykład", "Sample"), chat: say("Czat klienta", "Customer's chat") } as const;

async function load(id: string) {
  const loaded = await api.quality.conversation(id);
  updateSummary(summarize(headOf(loaded.conversation), loaded.evaluations, loaded.labels));
  if (selected.value === id) detail.value = loaded;
}

function show(id: string) {
  if (id === selected.value) {
    isOpen.value = true;
    return;
  }
  if (!mayLeave()) return;
  selected.value = id;
  isOpen.value = true;
  return open(id);
}

function open(id: string) {
  detail.value = undefined;
  evaluationId.value = undefined;
  marked.value = [];
  note.value = "";
  side.value = "talk";
  return attempt(async () => {
    await load(id);
    if (selected.value === id) note.value = savedNote.value;
  });
}

watch(() => quality.conversations.items[0]?.id, (first) => {
  if (selected.value || !first) return;
  selected.value = first;
  void open(first);
}, { immediate: true });

function evaluate(provider?: string) {
  const id = selected.value;
  if (!id || evaluatingId.value) return;
  evaluatingId.value = id;
  return attempt(async () => {
    try {
      const result = await api.quality.evaluate(id, provider);
      if (selected.value === id) evaluationId.value = result.id;
      await load(id);
    } finally {
      evaluatingId.value = undefined;
    }
  });
}

function mark(value: "good" | "bad" | null) {
  const id = selected.value;
  if (!id) return;
  return attempt(async () => {
    const summary = await api.quality.mark(id, value, value ? note.value.trim() || undefined : undefined);
    updateSummary(summary);
    if (detail.value?.conversation.id !== id) return;
    detail.value.conversation.mark = summary.mark;
    if (!value) note.value = "";
  });
}

async function reveal(turns: number[]) {
  side.value = "talk";
  marked.value = turns;
  await nextTick();
  talk.value?.querySelector(`[data-turn="${turns[0]}"]`)?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

const answered = ({ source, labels }: ConversationSummary) =>
  source === "sample" ? say("z gotowymi odpowiedziami", "with ready answers") : say(`Twoje odpowiedzi: ${labels}`, `${labels} answered by you`);
</script>

<template>
  <Desk v-model:open="isOpen" narrow :label="say('Rozmowy', 'Conversations')" :current="selected">
    <template #list>
      <p v-if="quality.conversations.items.length === 0" class="none">{{ quality.config ? say("Nie nagrano jeszcze żadnej rozmowy.", "No conversations recorded yet.") : say("Wczytuję…", "Loading…") }}</p>
      <ul>
        <li v-for="one in quality.conversations.items" :key="one.id">
          <button type="button" :aria-current="one.id === selected || undefined" @click="show(one.id)">
            <b>{{ one.title }}</b>
            <span class="tags">
              <span v-if="!one.latestEvaluation" class="tag">{{ say("bez oceny sędziego", "not judged") }}</span>
              <span v-else-if="one.latestEvaluation.broken" class="tag bad">{{ say(`złamane zasady: ${one.latestEvaluation.broken}`, `rules broken: ${one.latestEvaluation.broken}`) }}</span>
              <span v-else class="tag ok">{{ say("zasady dotrzymane", "rules kept") }}</span>
              <span v-if="one.mark" class="tag" :class="one.mark.value === 'good' ? 'ok' : 'bad'">{{ one.mark.value === "good" ? say("Twoja ocena: dobra", "your mark: good") : say("Twoja ocena: zła", "your mark: bad") }}</span>
            </span>
            <small class="wide">{{ SOURCES[one.source] }}, {{ dateTime(one.startedAt) }}, {{ answered(one) }}</small>
          </button>
        </li>
      </ul>
      <button v-if="quality.conversations.next" type="button" class="older" @click="showMoreConversations">{{ say("Pokaż starsze", "Show older") }}</button>
    </template>

    <p v-if="selected && !detail" class="none waits" role="status">{{ say("Wczytuję rozmowę…", "Loading the conversation…") }}</p>
    <article v-else-if="detail" class="conversation" :class="side">
      <header>
        <h2 tabindex="-1">{{ detail.conversation.title }}</h2>
        <p class="quiet">{{ SOURCES[detail.conversation.source] }}, {{ detail.conversation.id }}, {{ dateTime(detail.conversation.startedAt) }}</p>
        <div class="seg sides" role="group" :aria-label="say('Co pokazać', 'What to show')">
          <button type="button" :aria-pressed="side === 'talk'" @click="side = 'talk'">{{ say("Rozmowa", "Conversation") }}</button>
          <button type="button" :aria-pressed="side === 'verdicts'" @click="side = 'verdicts'">{{ say("Oceny sędziego", "Judge's verdicts") }}</button>
        </div>
      </header>
      <section ref="talk" class="talk-side" :aria-label="say('Zapis rozmowy', 'Transcript')">
        <Talk :turns="detail.conversation.turns" :marked="markedTurns" />
        <form class="mark" @submit.prevent>
          <h3>{{ say("Twoja ocena rozmowy", "Your mark for the conversation") }}</h3>
          <label class="f">
            {{ say("Co było dobre lub złe (opcjonalnie)", "What was good or bad (optional)") }}
            <input v-model="note" />
          </label>
          <div class="row">
            <span class="seg">
              <button type="button" :aria-pressed="detail.conversation.mark?.value === 'good'" @click="mark('good')">{{ say("Dobra", "Good") }}</button>
              <button type="button" :aria-pressed="detail.conversation.mark?.value === 'bad'" @click="mark('bad')">{{ say("Zła", "Bad") }}</button>
            </span>
            <button v-if="detail.conversation.mark" type="button" class="txt" @click="mark(null)">{{ say("Usuń ocenę", "Clear the mark") }}</button>
          </div>
          <small>{{ say("Kliknięcie zapisuje ocenę razem z notatką. Z ocenionych rozmów powstają propozycje zasad.", "A click saves the mark together with the note. Suggested rules come from marked conversations.") }}</small>
        </form>
      </section>
      <QualityVerdicts v-model:evaluation="evaluationId" class="verdict-side" :detail="detail" :busy="evaluatingId !== undefined" :judging="evaluatingId === selected" :shown="marked" @evaluate="evaluate" @changed="attempt(() => load(detail!.conversation.id))" @reveal="reveal" />
    </article>
  </Desk>
</template>

<style scoped>
.none { padding: 14px 16px; color: var(--soft); }
.wide { grid-column: 1 / -1; }
.older { width: 100%; }
.conversation { display: grid; grid-template-columns: minmax(0, 1fr); }
header { display: grid; gap: 4px; padding: 18px clamp(16px, 2.6vw, 28px) 12px; }
h2 { font-size: var(--t5); overflow-wrap: anywhere; }
.sides { margin-top: 8px; }
.talk-side, .verdict-side { padding: 6px clamp(16px, 2.6vw, 28px) 28px; }
.talk .verdict-side, .verdicts .talk-side { display: none; }
.mark { display: grid; gap: 10px; margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--line); }
.mark h3 { font-size: var(--t3); }
@container details (min-width: 820px) {
  .conversation { height: 100cqh; grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) minmax(0, 1fr); }
  header { grid-column: 1 / -1; border-bottom: 1px solid var(--line); }
  .sides { display: none; }
  .conversation > .talk-side, .conversation > .verdict-side { display: block; overflow: auto; padding-top: 16px; }
  .conversation > .verdict-side { border-left: 1px solid var(--line); }
}
</style>
