<script setup lang="ts">
import { say } from "language";
import { computed, ref, useTemplateRef, watch } from "vue";
import type { GoldenRule } from "../../../../shared/types.ts";
import { api, type RulePatch } from "../../api.ts";
import { dateTime } from "../../localFormat.ts";
import { attempt, quality, refreshRules } from "../../quality.ts";
import Desk from "../shared/Desk.vue";
import Icon from "../shared/Icon.vue";
import QualityRuleForm from "./QualityRuleForm.vue";

const GROUPS: { status: GoldenRule["status"]; name: string }[] = [
  { status: "draft", name: say("Propozycje do decyzji", "Suggestions to decide on") },
  { status: "active", name: say("Włączone", "On") },
  { status: "disabled", name: say("Wyłączone", "Off") },
];
const NEW = "new";

const selected = ref<string>();
const isOpen = ref(false);
const editing = ref(false);
const busy = ref(false);
const suggesting = ref(false);
const suggested = ref<number>();
const form = useTemplateRef("form");

const groups = computed(() => GROUPS.map((group) => ({ ...group, rules: quality.rules.filter(({ status }) => status === group.status) })).filter(({ rules }) => rules.length));
const rule = computed(() => quality.rules.find(({ id }) => id === selected.value));
watch(groups, ([first]) => { if (!selected.value) selected.value = first?.rules[0]?.id; }, { immediate: true });

const mayLeave = () => form.value?.mayLeave() ?? true;

function show(id: string) {
  if (id !== selected.value) {
    if (!mayLeave()) return;
    selected.value = id;
    editing.value = id === NEW;
  }
  isOpen.value = true;
}

function cancel() {
  if (!mayLeave()) return;
  editing.value = false;
  if (selected.value !== NEW) return;
  selected.value = groups.value[0]?.rules[0]?.id;
  isOpen.value = false;
}

async function change(work: () => Promise<void>) {
  busy.value = true;
  await attempt(work);
  busy.value = false;
}

const update = (id: string, patch: RulePatch) => change(async () => {
  const updated = await api.quality.updateRule(id, patch);
  quality.rules = quality.rules.map((one) => (one.id === id ? updated : one));
  if (selected.value === id) editing.value = false;
});

function save({ examples, title, statement, question }: RulePatch, status?: GoldenRule["status"]) {
  if (rule.value) return update(rule.value.id, { ...(examples && { examples }), ...(title !== undefined && { title }), ...(statement !== undefined && { statement }), ...(question !== undefined && { question }), ...(status && { status }) });
  return change(async () => {
    const created = await api.quality.createRule({ title: title!, statement: statement!, question: question!, examples: examples ?? undefined });
    quality.rules = [...quality.rules, created];
    selected.value = created.id;
    editing.value = false;
  });
}

function discard({ id, title }: GoldenRule) {
  if (!confirm(say(`Usunąć propozycję „${title}”?`, `Delete the suggestion “${title}”?`))) return;
  return change(async () => {
    await api.quality.discardRule(id);
    quality.rules = quality.rules.filter((one) => one.id !== id);
    selected.value = groups.value[0]?.rules[0]?.id;
    editing.value = false;
    isOpen.value = false;
  });
}

async function suggest() {
  if (suggesting.value) return;
  suggesting.value = true;
  suggested.value = undefined;
  await attempt(async () => {
    suggested.value = (await api.quality.suggest()).length;
    await refreshRules();
  });
  suggesting.value = false;
}
</script>

<template>
  <Desk v-model:open="isOpen" narrow :label="say('Złote zasady', 'Golden rules')" :current="selected">
    <template #list>
      <div class="tools">
        <button type="button" @click="show(NEW)"><Icon name="plus" />{{ say("Nowa zasada", "New rule") }}</button>
        <button type="button" :disabled="!quality.config?.suggestionsAvailable || suggesting" @click="suggest">{{ say("Zaproponuj z ocenionych rozmów", "Suggest from marked conversations") }}</button>
        <span v-if="suggesting" class="waits" role="status">{{ say("Model czyta ocenione rozmowy…", "The model is reading the marked conversations…") }}</span>
        <small v-else-if="quality.config && !quality.config.suggestionsAvailable">{{ say("Propozycje są niedostępne: serwer nie ma ustawionego modelu.", "Suggestions are not available: the server has no model set for them.") }}</small>
        <small v-else-if="suggested !== undefined" role="status">{{ suggested ? say(`Nowe propozycje: ${suggested}`, `New suggestions: ${suggested}`) : say("Nie ma nowych propozycji.", "No new suggestions.") }}</small>
      </div>
      <p v-if="quality.config && quality.rules.length === 0" class="none">{{ say("Nie ma jeszcze zasad. Dodaj pierwszą albo oceń kilka rozmów i poproś o propozycje.", "No rules yet. Add the first one, or mark a few conversations and ask for suggestions.") }}</p>
      <template v-for="group in groups" :key="group.status">
        <h3>{{ group.name }}: {{ group.rules.length }}</h3>
        <ul>
          <li v-for="one in group.rules" :key="one.id">
            <button type="button" :aria-current="one.id === selected || undefined" @click="show(one.id)"><b>{{ one.title }}</b></button>
          </li>
        </ul>
      </template>
    </template>

    <article v-if="selected === NEW || rule" :key="`${selected} ${rule?.updatedAt}`">
      <header>
        <h2 tabindex="-1">{{ rule?.title ?? say("Nowa zasada", "New rule") }}</h2>
        <p v-if="rule" class="quiet">{{ rule.id }}, {{ say(`wersja ${rule.version}, zmieniona ${dateTime(rule.updatedAt)}`, `version ${rule.version}, changed ${dateTime(rule.updatedAt)}`) }}</p>
        <p v-else class="quiet">{{ say("Jedno zachowanie asystenta, które sprawdza sędzia. Zasada działa od razu po dodaniu.", "One behaviour of the assistant that the judge checks. The rule works as soon as it is added.") }}</p>
      </header>
      <p v-if="rule?.suggestion">
        <b>{{ say("Skąd ta propozycja:", "Why it is suggested:") }}</b> {{ rule.suggestion.rationale }}
        <small>{{ say("Z rozmów:", "From conversations:") }} {{ rule.suggestion.conversationIds.join(", ") }}</small>
      </p>
      <QualityRuleForm v-if="!rule || editing" ref="form" :rule="rule" :busy="busy" @save="save" @cancel="cancel" />
      <template v-else>
        <p class="statement">{{ rule.statement }}</p>
        <div><h3>{{ say("Pytanie do sędziego", "Question for the judge") }}</h3><p>{{ rule.question }}</p></div>
        <template v-if="rule.examples">
          <div><h3>{{ say("Przykład dotrzymania", "Example that keeps it") }}</h3><p>{{ rule.examples.kept }}</p></div>
          <div><h3>{{ say("Przykład złamania", "Example that breaks it") }}</h3><p>{{ rule.examples.broken }}</p></div>
        </template>
        <div class="row">
          <button v-if="rule.status !== 'active'" type="button" class="main" :disabled="busy" @click="update(rule.id, { status: 'active' })">{{ say("Włącz zasadę", "Turn the rule on") }}</button>
          <button type="button" @click="editing = true">{{ say("Edytuj", "Edit") }}</button>
          <button v-if="rule.status === 'active'" type="button" :disabled="busy" @click="update(rule.id, { status: 'disabled' })">{{ say("Wyłącz", "Turn off") }}</button>
          <button v-if="rule.status === 'draft'" type="button" class="no" :disabled="busy" @click="discard(rule)">{{ say("Usuń propozycję", "Delete the suggestion") }}</button>
        </div>
      </template>
    </article>
  </Desk>
</template>

<style scoped>
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 2px 8px 12px; }
.tools button { display: inline-flex; align-items: center; gap: 6px; font-size: var(--t2); text-align: left; }
.none { padding: 4px 8px; color: var(--soft); font-size: var(--t2); }
.list li > button { min-height: 46px; }
article { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; max-width: 860px; padding: 22px clamp(16px, 2.6vw, 34px); overflow-wrap: anywhere; }
h2 { font-size: var(--t5); }
article h3 { margin-bottom: 4px; font-size: var(--t2); color: var(--soft); }
article p { white-space: pre-line; }
article p small { display: block; margin-top: 4px; }
.statement { font-size: var(--t4); line-height: 1.4; }
</style>
