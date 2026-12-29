<script setup lang="ts">
import { say } from "language";
import { reactive, ref } from "vue";
import type { GoldenRule } from "../../../../shared/types.ts";
import { api, type RulePatch } from "../../api.ts";
import { attempt, quality, refreshRules } from "../../quality.ts";
import QualityRuleCard from "./QualityRuleCard.vue";

const GROUPS: { status: GoldenRule["status"]; heading: string }[] = [
  { status: "draft", heading: say("Proponowane szkice", "Suggested drafts") },
  { status: "active", heading: say("Aktywne", "Active") },
  { status: "disabled", heading: say("Wyłączone", "Disabled") },
];

const blank = () => ({ title: "", statement: "", question: "", kept: "", broken: "" });
const added = reactive(blank());
const suggesting = ref(false);
const suggested = ref<number>();

function rulesOf(status: GoldenRule["status"]) {
  return quality.rules.filter((rule) => rule.status === status);
}

function update(rule: GoldenRule, patch: RulePatch) {
  return attempt(async () => {
    const updated = await api.quality.updateRule(rule.id, patch);
    quality.rules = quality.rules.map((item) => (item.id === updated.id ? updated : item));
  });
}

function discard(rule: GoldenRule) {
  return attempt(async () => {
    await api.quality.discardRule(rule.id);
    quality.rules = quality.rules.filter((item) => item.id !== rule.id);
  });
}

function add() {
  if (!added.title.trim() || !added.statement.trim() || !added.question.trim()) return;
  const kept = added.kept.trim();
  const broken = added.broken.trim();
  if ((kept === "") !== (broken === "")) return;
  return attempt(async () => {
    const created = await api.quality.createRule({
      title: added.title.trim(),
      statement: added.statement.trim(),
      question: added.question.trim(),
      examples: kept ? { kept, broken } : undefined,
    });
    quality.rules = [...quality.rules, created];
    Object.assign(added, blank());
  });
}

function suggest() {
  if (suggesting.value) return;
  suggesting.value = true;
  suggested.value = undefined;
  return attempt(async () => {
    try {
      suggested.value = (await api.quality.suggest()).length;
      await refreshRules();
    } finally {
      suggesting.value = false;
    }
  });
}
</script>

<template>
  <div class="rules-area">
    <section class="panel">
      <h2>{{ say("Złote zasady", "Golden rules") }}</h2>
      <div class="controls suggest">
        <button :disabled="!quality.config?.suggestionsAvailable || suggesting" @click="suggest">
          {{ suggesting ? say("Szukanie propozycji…", "Suggesting…") : say("Zaproponuj zasady z oznaczonych rozmów", "Suggest rules from marked conversations") }}
        </button>
        <span v-if="quality.config && !quality.config.suggestionsAvailable" class="empty">
          {{ say("Propozycje są niedostępne: serwer nie ma ustawionego modelu.", "Suggestions are unavailable: the server has no model configured for them.") }}
        </span>
        <span v-else-if="suggesting" class="tool-pending" role="status">
          {{ say("Czytanie rozmów oznaczonych jako dobre lub złe; to może potrwać kilka sekund.", "Reading the conversations marked good or bad; this can take several seconds.") }}
        </span>
        <span v-else-if="suggested !== undefined" class="done" role="status">
          {{ suggested === 0 ? say("Brak nowych propozycji.", "No new suggestions.") : say(`Nowe szkice poniżej: ${suggested}.`, `${suggested} new draft${suggested === 1 ? "" : "s"} below.`) }}
        </span>
      </div>

      <template v-for="group in GROUPS" :key="group.status">
        <template v-if="rulesOf(group.status).length > 0">
          <h3>{{ group.heading }} · {{ rulesOf(group.status).length }}</h3>
          <div class="rule-grid">
            <QualityRuleCard
              v-for="rule in rulesOf(group.status)"
              :key="rule.id"
              :rule="rule"
              @update="(patch) => update(rule, patch)"
              @discard="discard(rule)"
            />
          </div>
        </template>
      </template>
      <p v-if="quality.rules.length === 0" class="empty">
        {{ say("Nie ma jeszcze zasad. Dodaj pierwszą poniżej albo oznacz kilka nagranych czatów jako dobre lub złe i poproś o propozycje.", "No rules yet. Add the first one below, or mark a few recorded chats good or bad and ask for suggestions.") }}
      </p>
    </section>

    <section class="panel">
      <h2>{{ say("Dodaj zasadę", "Add a rule") }}</h2>
      <form class="resolve" @submit.prevent="add">
        <input v-model="added.title" :placeholder="say('Tytuł', 'Title')" :aria-label="say('Tytuł', 'Title')" required />
        <textarea
          v-model="added.statement"
          rows="2"
           :placeholder="say('Treść zasady, jak dla nowej osoby w zespole', 'Statement, as you would tell a new colleague')"
           :aria-label="say('Treść zasady', 'Statement')"
          required
        />
        <textarea
          v-model="added.question"
          rows="3"
           :placeholder="say('Pytanie do sędziego; „dotrzymana” znaczy, że zasady przestrzegano', 'Question for the judge, where “kept” means the rule was followed')"
           :aria-label="say('Pytanie do sędziego', 'Question for the judge')"
          required
        />
        <textarea
          v-model="added.kept"
          rows="2"
           :placeholder="say('Przykład dotrzymania zasady (opcjonalnie; podaj oba albo żadnego)', 'Example that keeps the rule (optional, give both or neither)')"
           :aria-label="say('Przykład dotrzymania zasady', 'Example that keeps the rule')"
          :required="added.broken.trim() !== ''"
        />
        <textarea
          v-model="added.broken"
          rows="2"
           :placeholder="say('Przykład złamania zasady', 'Example that breaks the rule')"
           :aria-label="say('Przykład złamania zasady', 'Example that breaks the rule')"
          :required="added.kept.trim() !== ''"
        />
        <button class="primary" type="submit">{{ say("Dodaj aktywną zasadę", "Add active rule") }}</button>
      </form>
    </section>
  </div>
</template>
