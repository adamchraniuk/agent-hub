<script setup lang="ts">
import { say } from "language";
import { computed, reactive, ref, watch } from "vue";
import type { GoldenRule } from "../../../../shared/types.ts";
import type { RulePatch } from "../../api.ts";
import { minute } from "../../format.ts";

const props = defineProps<{ rule: GoldenRule }>();
const emit = defineEmits<{ update: [patch: RulePatch]; discard: [] }>();

const draft = reactive({ title: "", statement: "", question: "", kept: "", broken: "" });

// Drafts open ready to edit because they need a decision; the rest read as plain text first.
const editing = ref(props.rule.status === "draft");

// Keyed on updatedAt, not the object: reopening the tab refetches the rules and must not wipe
// unsaved edits of a rule that did not change on the server.
watch(
  () => props.rule.updatedAt,
  () => {
    draft.title = props.rule.title;
    draft.statement = props.rule.statement;
    draft.question = props.rule.question;
    draft.kept = props.rule.examples?.kept ?? "";
    draft.broken = props.rule.examples?.broken ?? "";
    editing.value = props.rule.status === "draft";
  },
  { immediate: true },
);

const edits = computed<RulePatch>(() => {
  const patch: RulePatch = {};
  if (draft.title.trim() !== props.rule.title) patch.title = draft.title.trim();
  if (draft.statement.trim() !== props.rule.statement) patch.statement = draft.statement.trim();
  if (draft.question.trim() !== props.rule.question) patch.question = draft.question.trim();
  const kept = draft.kept.trim();
  const broken = draft.broken.trim();
  if (kept !== (props.rule.examples?.kept ?? "") || broken !== (props.rule.examples?.broken ?? "")) {
    patch.examples = { kept, broken };
  }
  return patch;
});
const dirty = computed(() => Object.keys(edits.value).length > 0);
const newVersion = computed(
  () =>
    edits.value.statement !== undefined ||
    edits.value.question !== undefined ||
    edits.value.examples !== undefined,
);
const complete = computed(
  () =>
    draft.title.trim() !== "" &&
    draft.statement.trim() !== "" &&
    draft.question.trim() !== "" &&
    (draft.kept.trim() === "") === (draft.broken.trim() === ""),
);

function setStatus(status: GoldenRule["status"]) {
  if (!complete.value) return;
  emit("update", { ...edits.value, status });
}
</script>

<template>
  <article
    class="card rule"
    :class="{ open: rule.status === 'draft', resolved: rule.status === 'disabled' }"
  >
    <header>
      <span>
        <span v-if="rule.status === 'draft'" class="flag warn">{{ say("Proponowany szkic", "Suggested draft") }}</span>
        <span class="version">
          {{ rule.id }} · v{{ rule.version }} · {{ rule.origin === "manual" ? say("dodana ręcznie", "manual") : say("z propozycji", "suggested") }} ·
          {{ say("zmieniona", "updated") }} {{ minute(rule.updatedAt) }}
        </span>
      </span>
    </header>
    <div v-if="rule.suggestion" class="rationale">
      <p><strong>{{ say("Skąd ta propozycja:", "Why suggested:") }}</strong> {{ rule.suggestion.rationale }}</p>
      <p class="version">
        {{ say("Z rozmów:", "From conversations:") }}
        <span v-for="id in rule.suggestion.conversationIds" :key="id" class="chip">{{ id }}</span>
      </p>
    </div>
    <div v-if="!editing" class="rule-read">
      <h3>{{ rule.title }}</h3>
      <p>{{ rule.statement }}</p>
      <div class="actions">
        <button type="button" @click="editing = true">{{ say("Edytuj treść i przykłady", "Edit wording and examples") }}</button>
        <button
          v-if="rule.status === 'active'"
          type="button"
          @click="emit('update', { status: 'disabled' })"
        >
          {{ say("Wyłącz", "Turn off") }}
        </button>
        <button v-else type="button" @click="emit('update', { status: 'active' })">{{ say("Włącz", "Turn on") }}</button>
      </div>
    </div>
    <form v-else class="resolve" @submit.prevent="complete && dirty && emit('update', edits)">
      <label>
        {{ say("Tytuł", "Title") }}
        <input v-model="draft.title" required />
      </label>
      <label>
        {{ say("Zasada prostymi słowami, jak dla nowej osoby w zespole", "The rule in plain words, as you would tell a new colleague") }}
        <textarea v-model="draft.statement" rows="2" required />
      </label>
      <label>
        {{ say("Pytanie do sędziego: napisz, kiedy zasada jest dotrzymana, kiedy złamana, a kiedy nie dotyczy rozmowy", "What the judge is asked: say what counts as kept, as broken, and when the rule does not apply") }}
        <textarea v-model="draft.question" rows="2" required />
      </label>
      <label>
        {{ say("Przykład dotrzymania zasady", "Example that keeps the rule") }}
        <textarea v-model="draft.kept" rows="2" :required="draft.broken.trim() !== ''" />
      </label>
      <label>
        {{ say("Przykład złamania zasady", "Example that breaks the rule") }}
        <textarea v-model="draft.broken" rows="2" :required="draft.kept.trim() !== ''" />
      </label>
      <p class="hint" :class="{ notice: newVersion }">
        <template v-if="newVersion">
          {{ say(`Zapis utworzy wersję ${rule.version + 1}. Obecne oceny i etykiety zostaną przy wersji ${rule.version} i nie będą liczone dla nowej.`, `Saving creates version ${rule.version + 1}. Existing verdicts and labels stay with version ${rule.version} and will not count for the new one.`) }}
        </template>
        <template v-else>
          {{ say("Zmiana treści, pytania lub przykładów tworzy nową wersję; obecne oceny i etykiety należą do bieżącej. Zmiana tytułu nie tworzy wersji. Podaj oba przykłady albo żadnego.", "Changing the statement, question or examples creates a new version; existing verdicts and labels belong to the current one. A title change does not. Give both examples or neither.") }}
        </template>
      </p>
      <div class="actions">
        <button class="primary" type="submit" :disabled="!dirty || !complete">{{ say("Zapisz zmiany", "Save changes") }}</button>
        <button v-if="rule.status !== 'draft'" type="button" @click="editing = false">
          {{ dirty ? say("Zamknij bez zapisu", "Close without saving") : say("Zamknij", "Close") }}
        </button>
        <template v-if="rule.status === 'draft'">
          <button type="button" :disabled="!complete" @click="setStatus('active')">
            {{ say("Aktywuj", "Activate") }}
          </button>
          <button type="button" @click="emit('discard')">{{ say("Odrzuć", "Discard") }}</button>
        </template>
        <button
          v-else-if="rule.status === 'active'"
          type="button"
          @click="emit('update', { status: 'disabled' })"
        >
          {{ say("Wyłącz", "Disable") }}
        </button>
        <button v-else type="button" :disabled="!complete" @click="setStatus('active')">
          {{ say("Aktywuj", "Activate") }}
        </button>
      </div>
    </form>
  </article>
</template>
