<script setup lang="ts">
import { nextTick, ref } from "vue";
import type { StockItem } from "../../../shared/types.ts";
import { day, isStaleCount, pln } from "../format.ts";

const props = withDefaults(
  defineProps<{
    items: StockItem[];
    /** Adds a "Request recount" action per row; the table then emits `recount`. */
    recountable?: boolean;
    /** SKUs that already have an open recount request. */
    openRecounts?: string[];
    /** SKUs whose recount request is being sent. */
    sending?: string[];
  }>(),
  { recountable: false, openRecounts: () => [], sending: () => [] },
);
const emit = defineEmits<{ recount: [sku: string, reason: string] }>();

const editing = ref<string>();
const reason = ref("");
const reasonInput = ref<HTMLInputElement[]>();

async function openForm(sku: string) {
  editing.value = sku;
  reason.value = "";
  await nextTick();
  reasonInput.value?.[0]?.focus();
}

function submit(sku: string) {
  const text = reason.value.trim();
  if (!text || props.sending.includes(sku)) return;
  emit("recount", sku, text);
  editing.value = undefined;
}
</script>

<template>
  <div class="table-scroll">
    <table class="stock">
      <thead>
        <tr>
          <th>SKU</th>
          <th>Product</th>
          <th>Unit</th>
          <th class="num">Price</th>
          <th class="num">Available</th>
          <th class="num">On hand</th>
          <th class="num">Reserved</th>
          <th>Last counted</th>
          <th>Restock</th>
          <th v-if="recountable"><span class="visually-hidden">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        <template v-for="item in items" :key="item.sku">
          <tr>
            <td class="sku">{{ item.sku }}</td>
            <td>
              {{ item.name }}
              <span v-if="item.namePl" class="name-pl">{{ item.namePl }}</span>
            </td>
            <td>{{ item.unit }}</td>
            <td class="num">{{ item.unitPrice !== undefined ? pln(item.unitPrice) : "" }}</td>
            <td class="num available" :class="{ out: item.available === 0 }">
              {{ item.available }}
              <span v-if="item.available === 0" class="flag danger">out</span>
            </td>
            <td class="num">{{ item.onHand }}</td>
            <td class="num">
              {{ item.reserved }}
              <span v-if="item.shortfall > 0" class="flag danger">short {{ item.shortfall }}</span>
            </td>
            <td>
              {{ day(item.lastCountedAt) }}
              <span v-if="isStaleCount(item.lastCountedAt)" class="flag warn">over 90 days</span>
            </td>
            <td>
              <template v-if="item.restock">
                {{ day(item.restock.date) }} · {{ item.restock.quantity }}
              </template>
              <span v-else class="empty">none planned</span>
            </td>
            <td v-if="recountable" class="action">
              <span v-if="openRecounts.includes(item.sku)" class="flag warn">recount requested</span>
              <button
                v-else
                type="button"
                class="small"
                :disabled="sending.includes(item.sku) || editing === item.sku"
                @click="openForm(item.sku)"
              >
                {{ sending.includes(item.sku) ? "Sending…" : "Request recount" }}
              </button>
            </td>
          </tr>
          <tr v-if="recountable && editing === item.sku" class="recount-row">
            <td colspan="10">
              <form class="recount-form" @submit.prevent="submit(item.sku)">
                <label>
                  Why should {{ item.sku }} be recounted?
                  <input
                    ref="reasonInput"
                    v-model="reason"
                    required
                    maxlength="300"
                    placeholder="e.g. shelf looks empty but the system shows 40"
                    @keydown.esc="editing = undefined"
                  />
                </label>
                <button type="submit" class="primary small" :disabled="reason.trim() === ''">
                  Send request
                </button>
                <button type="button" class="small" @click="editing = undefined">Cancel</button>
              </form>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.name-pl {
  display: block;
  font-size: 0.76rem;
  color: var(--muted);
}

.action {
  text-align: right;
}

button.small {
  padding: 0.2rem 0.6rem;
  font-size: 0.8rem;
}

.recount-row td {
  background: var(--bg);
  white-space: normal;
}

.recount-form {
  position: sticky;
  left: 0;
  width: min(100%, calc(100vw - 5rem));
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 0.5rem;
}

.recount-form label {
  display: grid;
  gap: 0.2rem;
  flex: 1 1 18rem;
  font-size: 0.82rem;
  color: var(--muted);
}

.recount-form input {
  color: var(--ink);
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
