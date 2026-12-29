<script setup lang="ts">
import { say } from "language";
import { nextTick, ref } from "vue";
import type { StockItem } from "../../../shared/types.ts";
import { day, isStaleCount } from "../format.ts";
import { money, otherName, productName, unitLabel } from "../localFormat.ts";

const props = withDefaults(
  defineProps<{
    items: StockItem[];
    /** Adds a say("Zgłoś przeliczenie", "Request recount") action per row; the table then emits `recount`. */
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
          <th>{{ say("Produkt", "Product") }}</th>
          <th>{{ say("Jednostka", "Unit") }}</th>
          <th class="num">{{ say("Cena", "Price") }}</th>
          <th class="num">{{ say("Dostępne", "Available") }}</th>
          <th class="num">{{ say("Na stanie", "On hand") }}</th>
          <th class="num">{{ say("Zarezerwowane", "Reserved") }}</th>
          <th>{{ say("Ostatnio liczone", "Last counted") }}</th>
          <th>{{ say("Dostawa", "Restock") }}</th>
          <th v-if="recountable"><span class="visually-hidden">{{ say("Działania", "Actions") }}</span></th>
        </tr>
      </thead>
      <tbody>
        <template v-for="item in items" :key="item.sku">
          <tr>
            <td class="sku">{{ item.sku }}</td>
            <td>
              {{ productName(item) }}
              <span v-if="otherName(item)" class="name-pl">{{ otherName(item) }}</span>
            </td>
            <td>{{ unitLabel(item) }}</td>
            <td class="num">{{ item.unitPrice !== undefined ? money(item.unitPrice) : "" }}</td>
            <td class="num available" :class="{ out: item.available === 0 }">
              {{ item.available }}
              <span v-if="item.available === 0" class="flag danger">{{ say("brak", "out") }}</span>
            </td>
            <td class="num">{{ item.onHand }}</td>
            <td class="num">
              {{ item.reserved }}
              <span v-if="item.shortfall > 0" class="flag danger">{{ say(`brakuje ${item.shortfall}`, `short ${item.shortfall}`) }}</span>
            </td>
            <td>
              {{ day(item.lastCountedAt) }}
              <span v-if="isStaleCount(item.lastCountedAt)" class="flag warn">{{ say("ponad 90 dni", "over 90 days") }}</span>
            </td>
            <td>
              <template v-if="item.restock">
                {{ day(item.restock.date) }} · {{ item.restock.quantity }}
              </template>
              <span v-else class="empty">{{ say("nie zaplanowano", "none planned") }}</span>
            </td>
            <td v-if="recountable" class="action">
              <span v-if="openRecounts.includes(item.sku)" class="flag warn">{{ say("zgłoszono przeliczenie", "recount requested") }}</span>
              <button
                v-else
                type="button"
                class="small"
                :disabled="sending.includes(item.sku) || editing === item.sku"
                @click="openForm(item.sku)"
              >
                {{ sending.includes(item.sku) ? say("Wysyłanie…", "Sending…") : say("Zgłoś przeliczenie", "Request recount") }}
              </button>
            </td>
          </tr>
          <tr v-if="recountable && editing === item.sku" class="recount-row">
            <td colspan="10">
              <form class="recount-form" @submit.prevent="submit(item.sku)">
                <label>
                  {{ say(`Dlaczego trzeba przeliczyć ${item.sku}?`, `Why should ${item.sku} be recounted?`) }}
                  <input
                    ref="reasonInput"
                    v-model="reason"
                    required
                    maxlength="300"
                     :placeholder="say('np. półka wygląda na pustą, a system pokazuje 40', 'e.g. shelf looks empty but the system shows 40')"
                    @keydown.esc="editing = undefined"
                  />
                </label>
                <button type="submit" class="primary small" :disabled="reason.trim() === ''">
                  {{ say("Wyślij zgłoszenie", "Send request") }}
                </button>
                <button type="button" class="small" @click="editing = undefined">{{ say("Anuluj", "Cancel") }}</button>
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
