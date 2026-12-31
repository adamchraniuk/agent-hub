<script setup lang="ts">
import { say } from "language";
import { computed, onActivated, ref, watch } from "vue";
import { attempt, loadQuality, quality, refreshAgreement } from "../../quality.ts";
import Areas from "../shared/Areas.vue";
import Menu from "../shared/Menu.vue";
import QualityAgreement from "./QualityAgreement.vue";
import QualityConversations from "./QualityConversations.vue";
import QualityRules from "./QualityRules.vue";

const area = ref<"conversations" | "rules" | "agreement">("conversations");
const areas = computed(() => [
  { id: "conversations" as const, name: say("Rozmowy", "Conversations") },
  { id: "rules" as const, name: say("Złote zasady", "Golden rules"), open: quality.rules.filter(({ status }) => status === "draft").length },
  { id: "agreement" as const, name: say("Zgodność sędziego", "Judge agreement") },
]);

onActivated(loadQuality);
watch(area, (current) => {
  if (current === "agreement") void attempt(refreshAgreement);
});
</script>

<template>
  <!-- v-show: the chosen conversation and unsaved rule edits stay while the person looks at another part. -->
  <Areas v-model="area" :label="say('Części jakości', 'Parts of quality')" :areas="areas" :error="quality.error" @retry="loadQuality">
    <template #aside>
      <Menu stays class="help">
        <template #label>{{ say("Jak to działa", "How it works") }}</template>
        <ol>
          <li><b>{{ say("Wybierz rozmowę.", "Pick a conversation.") }}</b> {{ say("Czat klienta pojawia się tu po pierwszej pełnej odpowiedzi. Przykłady są od początku.", "A customer's chat appears here after its first complete answer. Samples are here from the start.") }}</li>
          <li><b>{{ say("Uruchom sędziego.", "Run the judge.") }}</b> {{ say("Model czyta rozmowę i mówi, które zasady dotrzymano, a które złamano.", "A model reads the conversation and says which rules were kept and which were broken.") }}</li>
          <li><b>{{ say("Sprawdź go.", "Check it.") }}</b> {{ say("Przy każdej zasadzie zaznacz poprawną odpowiedź. „Zgodność sędziego” pokaże, jak często sędzia ma rację.", "Mark the correct answer for each rule. “Judge agreement” shows how often the judge is right.") }}</li>
          <li><b>{{ say("Popraw zasady.", "Improve the rules.") }}</b> {{ say("Zmień treść zasady, którą sędzia ciągle źle ocenia, albo poproś o propozycje z ocenionych rozmów.", "Reword a rule that the judge keeps getting wrong, or ask for suggestions from marked conversations.") }}</li>
        </ol>
      </Menu>
    </template>
    <QualityConversations v-show="area === 'conversations'" />
    <QualityRules v-show="area === 'rules'" />
    <QualityAgreement v-show="area === 'agreement'" />
  </Areas>
</template>

<style scoped>
.help { flex: none; }
.help :deep(> div) { width: min(380px, 86vw); max-width: none; padding: 14px 16px; }
ol { display: grid; gap: 10px; font-size: var(--t2); }
b { display: block; }
</style>
