<script setup lang="ts">
import { say } from "language";
import { nextTick, onActivated, ref, useTemplateRef } from "vue";
import Areas from "../shared/Areas.vue";
import BatchesView from "./BatchesView.vue";
import ScenarioList from "./ScenarioList.vue";
import { loadScenarios, scenarios } from "./state.ts";

const AREAS = [
  { id: "list" as const, name: say("Scenariusze", "Scenarios") },
  { id: "batches" as const, name: say("Serie rozmów z modelem", "Batches of talks with the model") },
];
const area = ref<"list" | "batches">("list");
const list = useTemplateRef("list");

async function open(id: string) {
  if (!list.value?.show(id)) return;
  area.value = "list";
  await nextTick();
  list.value.scrollToChosen();
}

onActivated(loadScenarios);
</script>

<template>
  <!-- v-show: the filters and an open editor stay while the person looks at the batches. -->
  <Areas v-model="area" :label="say('Części scenariuszy', 'Parts of scenarios')" :areas="AREAS" :error="scenarios.error" @retry="loadScenarios">
    <ScenarioList v-show="area === 'list'" ref="list" />
    <BatchesView v-if="area === 'batches'" @open="open" />
  </Areas>
</template>
