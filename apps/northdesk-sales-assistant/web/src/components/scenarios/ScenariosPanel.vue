<script setup lang="ts">
import { say } from "language";
import { onActivated, onMounted, ref } from "vue";
import BatchesView from "./BatchesView.vue";
import ScenarioDetail from "./ScenarioDetail.vue";
import ScenarioEditor from "./ScenarioEditor.vue";
import ScenarioList from "./ScenarioList.vue";
import { loadScenarios, scenarios } from "./state.ts";

type View =
  | { name: "list" }
  | { name: "batches" }
  | { name: "detail"; id: string; from?: "list" | "batches" }
  | { name: "edit"; id?: string; from?: string };

const view = ref<View>({ name: "list" });
const editorKey = ref(0);
const page = ref<HTMLElement>();

function show(next: View) {
  view.value = next;
  scenarios.error = undefined;
  if (next.name === "edit") editorKey.value += 1;
  page.value?.closest(".view")?.scrollTo({ top: 0 });
}

onMounted(loadScenarios);
onActivated(loadScenarios);
</script>

<template>
  <main ref="page" class="scenarios-page">
    <nav v-if="view.name === 'list' || view.name === 'batches'" class="subtabs" :aria-label="say('Obszary scenariuszy', 'Scenario areas')">
      <button type="button" :class="{ active: view.name === 'list' }" :aria-pressed="view.name === 'list'" @click="show({ name: 'list' })">
        {{ say("Scenariusze", "Scenarios") }}
      </button>
      <button type="button" :class="{ active: view.name === 'batches' }" :aria-pressed="view.name === 'batches'" @click="show({ name: 'batches' })">
        {{ say("Przebiegi na modelu", "Model runs") }}
      </button>
    </nav>
    <p v-if="scenarios.error" class="error inline" role="alert">{{ scenarios.error }}</p>
    <BatchesView v-if="view.name === 'batches'" @open="(id) => show({ name: 'detail', id, from: 'batches' })" />
    <!-- v-show for the list keeps its filters while a scenario is open. -->
    <ScenarioList v-show="view.name === 'list'" @open="(id) => show({ name: 'detail', id })" @add="show({ name: 'edit' })" />
    <ScenarioDetail
      v-if="view.name === 'detail'"
      :id="view.id"
      @back="show({ name: view.name === 'detail' && view.from === 'batches' ? 'batches' : 'list' })"
      @edit="(id) => show({ name: 'edit', id, from: id })"
    />
    <ScenarioEditor
      v-if="view.name === 'edit'"
      :id="view.id"
      :key="editorKey"
      @saved="(id) => show({ name: 'detail', id })"
      @cancel="view.name === 'edit' && view.from ? show({ name: 'detail', id: view.from }) : show({ name: 'list' })"
      @deleted="show({ name: 'list' })"
    />
  </main>
</template>

<style scoped>
.scenarios-page {
  display: grid;
  gap: 1rem;
  padding: 1rem 1.25rem 2rem;
  max-width: 1440px;
  margin: 0 auto;
}

.scenarios-page > * {
  min-width: 0;
}

.scenarios-page .error.inline {
  margin: 0;
}

@media (max-width: 700px) {
  .scenarios-page {
    padding: 0.75rem 0.75rem 2rem;
  }
}
</style>
