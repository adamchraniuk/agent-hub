<script setup lang="ts">
import { say } from "language";
import { nextTick, useTemplateRef, watch } from "vue";
import Icon from "./Icon.vue";

/** A list beside the details of one item. Where there is no room for both, `open` says that the details are on the screen. */
const props = defineProps<{ label: string; current?: string; narrow?: boolean }>();
const open = defineModel<boolean>("open", { required: true });
const list = useTemplateRef("list");
const details = useTemplateRef("details");

watch([open, () => props.current], async ([isOpen], [wasOpen]) => {
  await nextTick();
  details.value?.scrollTo({ top: 0 });
  const isAlone = isOpen && !list.value?.checkVisibility();
  if (isAlone) details.value?.querySelector<HTMLElement>("h2")?.focus();
  else if (wasOpen && !isOpen) list.value?.querySelector<HTMLElement>("[aria-current]")?.focus();
});
</script>

<template>
  <div class="desk" :class="{ has: open, narrow }">
    <section ref="list" class="list" :aria-label="label"><slot name="list" /></section>
    <div ref="details" class="details">
      <button type="button" class="back" @click="open = false"><Icon name="back" />{{ say("Lista", "List") }}</button>
      <slot />
    </div>
  </div>
</template>

<style scoped>
.desk { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); }
.list { overflow: auto; padding: 12px 10px; background: var(--side); }
.details { display: none; overflow: auto; container: details / size; }
.has > .list { display: none; }
.has > .details { display: block; }
.back { display: inline-flex; align-items: center; gap: 6px; margin: 12px 16px 0; }
.list :deep(h3) { padding: 6px 8px; font-size: var(--t2); color: var(--soft); }
.list :deep(ul + h3) { margin-top: 14px; }
.list :deep(li > button) { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 3px 14px; align-content: center; width: 100%; min-height: 62px; margin-bottom: 4px; padding: 8px 12px; border-color: transparent; text-align: left; font-size: 15px; }
.list :deep(li > button b) { overflow-wrap: anywhere; }
.list :deep(li > button .tags) { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 4px; }
.list :deep(li > button[aria-current]) { border-color: var(--act); background: var(--pick); }
@media (min-width: 900px) {
  .desk { grid-template-columns: minmax(320px, 2fr) minmax(0, 4fr); }
  .desk.narrow { grid-template-columns: 340px minmax(0, 1fr); }
  .desk > .list { display: block; border-right: 1px solid var(--line); }
  .desk > .details { display: block; }
  .back { display: none; }
}
</style>
