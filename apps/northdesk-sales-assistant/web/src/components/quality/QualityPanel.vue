<script setup lang="ts">
import { onActivated, ref, watch } from "vue";
import { attempt, loadQuality, quality, refreshAgreement } from "../../quality.ts";
import QualityAgreement from "./QualityAgreement.vue";
import QualityConversations from "./QualityConversations.vue";
import QualityRules from "./QualityRules.vue";

const area = ref<"conversations" | "rules" | "agreement">("conversations");

const GUIDE_KEY = "quality-guide-hidden";
function readGuideHidden(): boolean {
  try {
    return localStorage.getItem(GUIDE_KEY) === "1";
  } catch {
    return false;
  }
}
const guideHidden = ref(readGuideHidden());
function setGuideHidden(hidden: boolean) {
  guideHidden.value = hidden;
  try {
    localStorage.setItem(GUIDE_KEY, hidden ? "1" : "0");
  } catch {
    // Private windows refuse storage; the guide then simply shows again next time.
  }
}

const AREA_HINTS = {
  conversations:
    "Pick a conversation, run the judge, then say whether you agree with it rule by rule.",
  rules:
    "A golden rule is one behaviour the judge checks. Read them here; open one to change its wording or examples.",
  agreement:
    "How often the judge reached the same answer as the labels: on the sample conversations per run, against a baseline run, and on the conversations you labelled. Low agreement on a rule usually means its wording is unclear.",
};

onActivated(loadQuality);
watch(area, (current) => {
  if (current === "agreement") attempt(refreshAgreement);
});
</script>

<template>
  <main class="quality">
    <nav class="subtabs" aria-label="Quality areas">
      <button :class="{ active: area === 'conversations' }" @click="area = 'conversations'">
        Conversations
      </button>
      <button :class="{ active: area === 'rules' }" @click="area = 'rules'">
        Golden rules
        <span v-if="quality.rules.some((rule) => rule.status === 'draft')" class="badge">
          {{ quality.rules.filter((rule) => rule.status === "draft").length }}
        </span>
      </button>
      <button :class="{ active: area === 'agreement' }" @click="area = 'agreement'">
        Judge agreement
      </button>
    </nav>
    <section v-if="!guideHidden" class="panel guide" aria-label="How to use this tab">
      <header>
        <h2>How to use this tab</h2>
        <button type="button" @click="setGuideHidden(true)">Hide</button>
      </header>
      <ol>
        <li>
          <strong>Pick a conversation.</strong> Sample ones ship with the app; customers' chats with
          the sales assistant appear here after they end.
        </li>
        <li>
          <strong>Run the judge.</strong> A model reads the conversation and answers, for every golden
          rule: kept, broken, or did not come up.
        </li>
        <li>
          <strong>Check its answers.</strong> Point at a rule to see the turns its verdict rests on.
          Where you disagree, click your own answer. Your answers are how we measure whether the
          judge can be trusted.
        </li>
        <li>
          <strong>Improve the rules.</strong> Mark conversations good or bad and ask for suggested
          rules, or reword a rule the judge keeps getting wrong.
        </li>
      </ol>
    </section>
    <p class="hint area-hint">
      {{ AREA_HINTS[area] }}
      <button v-if="guideHidden" type="button" class="link" @click="setGuideHidden(false)">
        Show the guide
      </button>
    </p>
    <p v-if="quality.error" class="error inline" role="alert">{{ quality.error }}</p>

    <!-- v-show: the selected conversation and unsaved rule edits survive switching areas. -->
    <QualityConversations v-show="area === 'conversations'" />
    <QualityRules v-show="area === 'rules'" />
    <QualityAgreement v-show="area === 'agreement'" />
  </main>
</template>
