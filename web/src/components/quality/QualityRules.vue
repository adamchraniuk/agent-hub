<script setup lang="ts">
import { reactive, ref } from "vue";
import type { GoldenRule } from "../../../../shared/types.ts";
import { api, type RulePatch } from "../../api.ts";
import { attempt, quality, refreshRules } from "../../quality.ts";
import QualityRuleCard from "./QualityRuleCard.vue";

const GROUPS: { status: GoldenRule["status"]; heading: string }[] = [
  { status: "draft", heading: "Suggested drafts" },
  { status: "active", heading: "Active" },
  { status: "disabled", heading: "Disabled" },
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
      <h2>Golden rules</h2>
      <div class="controls suggest">
        <button :disabled="!quality.config?.suggestionsAvailable || suggesting" @click="suggest">
          {{ suggesting ? "Suggesting…" : "Suggest rules from marked conversations" }}
        </button>
        <span v-if="quality.config && !quality.config.suggestionsAvailable" class="empty">
          Suggestions are unavailable: the server has no model configured for them.
        </span>
        <span v-else-if="suggesting" class="tool-pending" role="status">
          Reading the conversations marked good or bad; this can take several seconds.
        </span>
        <span v-else-if="suggested !== undefined" class="done" role="status">
          {{ suggested === 0 ? "No new suggestions." : `${suggested} new draft${suggested === 1 ? "" : "s"} below.` }}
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
        No rules yet. Add the first one below, or mark a few recorded chats good or bad and ask for
        suggestions.
      </p>
    </section>

    <section class="panel">
      <h2>Add a rule</h2>
      <form class="resolve" @submit.prevent="add">
        <input v-model="added.title" placeholder="Title" aria-label="Title" required />
        <textarea
          v-model="added.statement"
          rows="2"
          placeholder="Statement, as you would tell a new colleague"
          aria-label="Statement"
          required
        />
        <textarea
          v-model="added.question"
          rows="3"
          placeholder="Question for the judge, where “kept” means the rule was followed"
          aria-label="Question for the judge"
          required
        />
        <textarea
          v-model="added.kept"
          rows="2"
          placeholder="Example that keeps the rule (optional, give both or neither)"
          aria-label="Example that keeps the rule"
          :required="added.broken.trim() !== ''"
        />
        <textarea
          v-model="added.broken"
          rows="2"
          placeholder="Example that breaks the rule"
          aria-label="Example that breaks the rule"
          :required="added.kept.trim() !== ''"
        />
        <button class="primary" type="submit">Add active rule</button>
      </form>
    </section>
  </div>
</template>
