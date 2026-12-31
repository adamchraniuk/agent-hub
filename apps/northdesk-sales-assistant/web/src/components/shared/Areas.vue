<script setup lang="ts" generic="Id extends string">
import { say } from "language";

/** The parts of one section: a row of buttons, what went wrong, and the chosen part. */
defineProps<{ label: string; areas: { id: Id; name: string; open?: number }[]; error?: string }>();
defineEmits<{ retry: [] }>();
const area = defineModel<Id>({ required: true });
</script>

<template>
  <main class="areas">
    <div class="head">
      <nav class="chips" :aria-label="label">
        <button v-for="{ id, name, open } in areas" :key="id" type="button" :aria-pressed="area === id" @click="area = id">{{ name }}{{ open ? `: ${open}` : "" }}</button>
      </nav>
      <slot name="aside" />
    </div>
    <div v-if="error" class="error" role="alert">
      <p>{{ error }}</p>
      <button type="button" class="s" @click="$emit('retry')">{{ say("Wczytaj ponownie", "Load again") }}</button>
    </div>
    <slot />
  </main>
</template>

<style scoped>
.areas { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.head { flex: none; display: flex; align-items: center; gap: 8px; padding: 6px 14px; border-bottom: 1px solid var(--line); }
.chips { flex: 1; }
.error { flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 14px; padding: 8px 16px; background: var(--bad-bg); color: var(--bad); }
.error button { background: transparent; border-color: currentColor; }
</style>
