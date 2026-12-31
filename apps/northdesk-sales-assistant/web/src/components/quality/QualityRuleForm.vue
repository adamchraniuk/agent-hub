<script setup lang="ts">
import { say } from "language";
import { computed, reactive } from "vue";
import type { GoldenRule } from "../../../../shared/types.ts";
import type { RulePatch } from "../../api.ts";
import { useUnsaved } from "../../unsaved.ts";

/** Without a rule it is a form of a new one. */
const props = defineProps<{ rule?: GoldenRule; busy: boolean }>();
const emit = defineEmits<{ save: [patch: RulePatch, status?: GoldenRule["status"]]; cancel: [] }>();

const saved = { title: props.rule?.title ?? "", statement: props.rule?.statement ?? "", question: props.rule?.question ?? "", kept: props.rule?.examples?.kept ?? "", broken: props.rule?.examples?.broken ?? "" };
const form = reactive({ ...saved });
const now = computed(() => ({ title: form.title.trim(), statement: form.statement.trim(), question: form.question.trim(), kept: form.kept.trim(), broken: form.broken.trim() }));

const edits = computed<RulePatch>(() => {
  const { title, statement, question, kept, broken } = now.value;
  return {
    ...(title !== saved.title && { title }),
    ...(statement !== saved.statement && { statement }),
    ...(question !== saved.question && { question }),
    ...((kept !== saved.kept || broken !== saved.broken) && { examples: { kept, broken } }),
  };
});
const dirty = computed(() => Object.keys(edits.value).length > 0);
const newVersion = computed(() => props.rule !== undefined && Object.keys(edits.value).some((key) => key !== "title"));
const complete = computed(() => now.value.title !== "" && now.value.statement !== "" && now.value.question !== "" && (now.value.kept === "") === (now.value.broken === ""));
const isDraft = computed(() => props.rule?.status === "draft");
defineExpose(useUnsaved(() => dirty.value));

function save(status?: GoldenRule["status"]) {
  if (complete.value && (dirty.value || status)) emit("save", edits.value, status);
}
</script>

<template>
  <form @submit.prevent="save(isDraft ? 'active' : undefined)">
    <label class="f">{{ say("Tytuł", "Title") }}<input v-model="form.title" required /></label>
    <label class="f">{{ say("Zasada prostymi słowami, jak dla nowej osoby w zespole", "The rule in plain words, as you would tell a new colleague") }}<textarea v-model="form.statement" rows="3" required /></label>
    <label class="f">{{ say("Pytanie do sędziego: kiedy zasada jest dotrzymana, kiedy złamana, a kiedy nie dotyczy rozmowy", "Question for the judge: when the rule is kept, when broken, and when it does not apply") }}<textarea v-model="form.question" rows="3" required /></label>
    <div class="examples">
      <label class="f">{{ say("Przykład dotrzymania (podaj oba albo żadnego)", "Example that keeps it (give both or neither)") }}<textarea v-model="form.kept" rows="3" :required="form.broken.trim() !== ''" /></label>
      <label class="f">{{ say("Przykład złamania", "Example that breaks it") }}<textarea v-model="form.broken" rows="3" :required="form.kept.trim() !== ''" /></label>
    </div>
    <p v-if="newVersion && !isDraft" class="issue">{{ say(`Zapis utworzy wersję ${rule!.version + 1}. Obecne oceny i Twoje odpowiedzi zostaną przy wersji ${rule!.version} i nie będą liczone dla nowej.`, `Saving creates version ${rule!.version + 1}. The present verdicts and your answers stay with version ${rule!.version} and do not count for the new one.`) }}</p>
    <div class="row">
      <button type="submit" class="main" :disabled="busy || !complete || (!dirty && !isDraft)">{{ isDraft ? say("Włącz zasadę", "Turn the rule on") : rule ? say("Zapisz zmiany", "Save changes") : say("Dodaj zasadę", "Add the rule") }}</button>
      <button v-if="isDraft" type="button" :disabled="busy || !complete || !dirty" @click="save()">{{ say("Zapisz szkic", "Save the draft") }}</button>
      <button type="button" @click="emit('cancel')">{{ say("Anuluj", "Cancel") }}</button>
    </div>
  </form>
</template>

<style scoped>
form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
.examples { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 14px; }
.examples .f { align-content: end; }
</style>
