<script setup lang="ts">
import { say } from "language";
import type { Mode } from "ui";
import { chooseMode, followMode } from "ui/browser";
import { onMounted, onUnmounted, ref } from "vue";

const shown = ref<Mode>();
let stop: (() => void) | undefined;
onMounted(() => { stop = followMode((mode) => { shown.value = mode; }); });
onUnmounted(() => stop?.());

function choose(mode: Mode) {
  chooseMode(mode);
  shown.value = mode;
}
</script>

<template>
  <span class="seg" role="group" :aria-label="say('Tryb', 'Mode')">
    <button type="button" :aria-pressed="shown === 'light'" @click="choose('light')">{{ say("Jasny", "Light") }}</button>
    <button type="button" :aria-pressed="shown === 'dark'" @click="choose('dark')">{{ say("Ciemny", "Dark") }}</button>
  </span>
</template>
