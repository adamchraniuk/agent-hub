<script setup lang="ts">
import { say } from "language";
import { computed, ref, useId, watch } from "vue";
import { productName } from "../../localFormat.ts";
import { fold, scenarios } from "./state.ts";

const props = defineProps<{ modelValue?: string; label: string; placeholder?: string; optional?: boolean }>();
const emit = defineEmits<{ "update:modelValue": [sku: string | undefined] }>();

const id = useId();
const open = ref(false);
const query = ref("");
const active = ref(0);

const products = computed(() => scenarios.config?.products ?? []);
const selected = computed(() => products.value.find((item) => item.sku === props.modelValue));

watch(
  selected,
  (item) => {
    query.value = item ? `${productName(item)} (${item.sku})` : "";
  },
  { immediate: true },
);

const matches = computed(() => {
  const words = fold(query.value).split(/\s+/).filter(Boolean);
  const showingSelection = selected.value && query.value === `${productName(selected.value)} (${selected.value.sku})`;
  const pool = products.value.filter((item) => {
    if (showingSelection || words.length === 0) return true;
    const text = fold(`${item.namePl} ${item.name} ${item.sku} ${item.category}`);
    return words.every((word) => text.includes(word));
  });
  return pool.slice(0, 8);
});

function choose(sku: string | undefined) {
  emit("update:modelValue", sku);
  open.value = false;
  if (!sku) query.value = "";
}

function onKey(event: KeyboardEvent) {
  if (event.key === "ArrowDown") {
    event.preventDefault();
    open.value = true;
    active.value = Math.min(active.value + 1, matches.value.length - 1);
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    active.value = Math.max(active.value - 1, 0);
  } else if (event.key === "Enter" && open.value) {
    event.preventDefault();
    const item = matches.value[active.value];
    if (item) choose(item.sku);
  } else if (event.key === "Escape") {
    open.value = false;
  }
}

function onInput() {
  open.value = true;
  active.value = 0;
}

function onBlur() {
  // Let a click on an option land before the list closes.
  setTimeout(() => {
    open.value = false;
    if (selected.value) query.value = `${productName(selected.value)} (${selected.value.sku})`;
  }, 150);
}
</script>

<template>
  <div class="picker">
    <label :for="`${id}-input`">{{ label }}</label>
    <div class="control">
      <input
        :id="`${id}-input`"
        v-model="query"
        role="combobox"
        autocomplete="off"
        :aria-expanded="open"
        :aria-controls="`${id}-list`"
        :aria-activedescendant="open && matches[active] ? `${id}-${matches[active]?.sku}` : undefined"
        :placeholder="placeholder ?? say('Wpisz nazwę lub SKU', 'Type a name or SKU')"
        @focus="open = true"
        @input="onInput"
        @keydown="onKey"
        @blur="onBlur"
      />
      <button v-if="optional && modelValue" type="button" class="clear" @click="choose(undefined)">{{ say("Wyczyść", "Clear") }}</button>
    </div>
    <ul v-if="open && matches.length" :id="`${id}-list`" role="listbox" class="options">
      <li
        v-for="(item, index) in matches"
        :id="`${id}-${item.sku}`"
        :key="item.sku"
        role="option"
        :aria-selected="index === active"
        :class="{ active: index === active }"
        @mousedown.prevent="choose(item.sku)"
      >
        <span class="name">{{ productName(item) }}</span>
        <span class="sku">{{ item.sku }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.picker { position: relative; display: grid; gap: 4px; font-size: var(--t2); color: var(--soft); }
.control { display: flex; gap: 6px; font-size: var(--t3); }
.control input { flex: 1; color: var(--ink); }
.clear { flex: none; font-size: var(--t2); }
.options { position: absolute; z-index: 9; inset: calc(100% + 4px) 0 auto; max-height: 290px; overflow-y: auto; padding: 6px; border: 1px solid var(--edge); border-radius: var(--r2); background: var(--raise); box-shadow: var(--lift); color: var(--ink); }
.options li { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: var(--ctl); padding: 4px 8px; border-radius: var(--r1); cursor: pointer; overflow-wrap: anywhere; }
.options li:is(.active, :hover) { background: var(--pick); }
.sku { color: var(--soft); white-space: nowrap; }
</style>
