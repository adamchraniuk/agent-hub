<script setup lang="ts">
import { closeMenu } from "ui/browser";
import { onMounted, onUnmounted, useTemplateRef } from "vue";

const { stays = false } = defineProps<{ stays?: boolean }>();
const box = useTemplateRef("box");
let stop: (() => void) | undefined;
onMounted(() => { stop = closeMenu(box.value!, stays); });
onUnmounted(() => stop?.());
</script>

<template>
  <details ref="box" class="menu">
    <summary><slot name="label" /></summary>
    <div><slot /></div>
  </details>
</template>
