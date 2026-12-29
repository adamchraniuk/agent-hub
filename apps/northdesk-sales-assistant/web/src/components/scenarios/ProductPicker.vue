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
      <button v-if="optional && modelValue" type="button" class="clear" :aria-label="say('Wyczyść produkt', 'Clear product')" @click="choose(undefined)">×</button>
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
.picker {
  position: relative;
  display: grid;
  gap: 0.2rem;
  font-size: 0.82rem;
  color: var(--muted);
  min-width: 0;
}

.control {
  display: flex;
  gap: 0.25rem;
}

.control input {
  flex: 1;
  min-width: 0;
  color: var(--ink);
}

.clear {
  padding: 0 0.55rem;
}

.options {
  position: absolute;
  z-index: 20;
  top: 100%;
  left: 0;
  right: 0;
  margin: 0.2rem 0 0;
  padding: 0.25rem;
  list-style: none;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgb(0 0 0 / 18%);
  max-height: 18rem;
  overflow-y: auto;
}

.options li {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.35rem 0.5rem;
  border-radius: 6px;
  cursor: pointer;
  color: var(--ink);
  font-size: 0.88rem;
}

.options li.active,
.options li:hover {
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
}

.name {
  overflow-wrap: anywhere;
}

.sku {
  color: var(--muted);
  white-space: nowrap;
}
</style>
