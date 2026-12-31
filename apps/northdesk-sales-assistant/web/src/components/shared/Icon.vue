<script setup lang="ts">
import { type IconName, ICONS } from "ui/icons";

defineProps<{ name: IconName }>();
</script>

<template>
  <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path :d="ICONS[name]" /></svg>
</template>
