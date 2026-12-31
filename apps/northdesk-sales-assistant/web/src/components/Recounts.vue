<script setup lang="ts">
import { say } from "language";
import { computed, reactive, ref, watch } from "vue";
import type { StockRequest } from "../../../shared/types.ts";
import { backOffice, openStockRequests, resolveStockRequest } from "../backOffice.ts";
import { dateTime, productName } from "../localFormat.ts";
import { useUnsaved } from "../unsaved.ts";
import Desk from "./shared/Desk.vue";

const counts = reactive<Record<string, number | "">>({});
const selected = ref<string>();
const isOpen = ref(false);

const open = openStockRequests;
const resolved = computed(() =>
  backOffice.stockRequests
    .filter(({ status }) => status === "resolved")
    .sort((a, b) => (b.resolution?.resolvedAt ?? "").localeCompare(a.resolution?.resolvedAt ?? "")),
);
const request = computed(() => backOffice.stockRequests.find(({ id }) => id === selected.value));
const next = computed(() => open.value.find(({ id }) => id !== selected.value));
const itemOf = (sku: string) => backOffice.stock.find((item) => item.sku === sku);
const nameOf = ({ sku, productName: name }: StockRequest) => {
  const item = itemOf(sku);
  return item ? productName(item) : name;
};

watch(open, ([first]) => { if (!selected.value && first) selected.value = first.id; }, { immediate: true });
useUnsaved(() => open.value.some(({ id }) => typeof counts[id] === "number"), true);

function show(id: string) {
  selected.value = id;
  isOpen.value = true;
}

function submit(id: string) {
  const counted = counts[id];
  if (typeof counted !== "number" || !Number.isFinite(counted) || counted < 0) return;
  void resolveStockRequest(id, counted);
}
</script>

<template>
  <Desk v-model:open="isOpen" :label="say('Zgłoszenia przeliczenia', 'Recount requests')" :current="selected">
    <template #list>
      <p v-if="!backOffice.loaded" class="waits" role="status">{{ say("Wczytuję…", "Loading…") }}</p>
      <template v-else>
        <h3>{{ say("Do policzenia", "To count") }}</h3>
        <p v-if="open.length === 0" class="empty">{{ say("Nic nie czeka. Gdy stan wygląda na błędny, zgłoś przeliczenie w magazynie.", "Nothing is waiting. When a level looks wrong, request a recount in the stock.") }}</p>
        <ul v-else>
          <li v-for="one in open" :key="one.id">
            <button type="button" :aria-current="one.id === selected || undefined" @click="show(one.id)">
              <b>{{ nameOf(one) }}</b><span v-if="itemOf(one.sku)" class="money">{{ say("na stanie", "on hand") }} {{ itemOf(one.sku)!.onHand }}</span>
              <small>{{ one.sku }}, {{ dateTime(one.createdAt) }}</small>
            </button>
          </li>
        </ul>
        <template v-if="resolved.length > 0">
          <h3>{{ say("Policzone", "Counted") }}</h3>
          <ul>
            <li v-for="one in resolved" :key="one.id">
              <button type="button" :aria-current="one.id === selected || undefined" @click="show(one.id)">
                <b>{{ nameOf(one) }}</b><span class="money">{{ say(`było ${one.resolution?.previousOnHand}, jest ${one.resolution?.countedOnHand}`, `was ${one.resolution?.previousOnHand}, is ${one.resolution?.countedOnHand}`) }}</span>
                <small>{{ one.sku }}, {{ dateTime(one.resolution?.resolvedAt ?? one.createdAt) }}</small>
              </button>
            </li>
          </ul>
        </template>
      </template>
    </template>

    <article v-if="request" :key="request.id" class="recount">
      <header>
        <h2 tabindex="-1">{{ nameOf(request) }}</h2>
        <p class="quiet">{{ request.sku }}. {{ say("Zgłoszenie", "Request") }} {{ request.id }}, {{ dateTime(request.createdAt) }}</p>
      </header>
      <div>
        <h3>{{ say("Dlaczego", "Why") }}</h3>
        <p class="reason">{{ request.reason }}</p>
      </div>
      <template v-if="request.resolution">
        <p role="status">
          {{ say(`Było ${request.resolution.previousOnHand}, policzono`, `It was ${request.resolution.previousOnHand}, counted`) }} <b>{{ request.resolution.countedOnHand }}</b>, {{ dateTime(request.resolution.resolvedAt) }}
        </p>
        <button v-if="next" type="button" @click="show(next.id)">{{ say("Następne zgłoszenie", "Next request") }}</button>
      </template>
      <form v-else @submit.prevent="submit(request.id)">
        <p>{{ say("Na stanie według systemu:", "On hand in the system:") }} <b>{{ itemOf(request.sku)?.onHand ?? say("nieznany", "unknown") }}</b></p>
        <label class="f">
          {{ say("Policzona ilość", "Counted quantity") }}
          <input v-model.number="counts[request.id]" type="number" min="0" step="1" required />
        </label>
        <button class="main" type="submit" :disabled="backOffice.pending.has(request.id)">{{ say("Zapisz wynik", "Record count") }}</button>
      </form>
    </article>
    <p v-else-if="backOffice.loaded" class="none">{{ say("Wybierz zgłoszenie z listy.", "Choose a request from the list.") }}</p>
  </Desk>
</template>

<style scoped>
.empty { padding: 4px 8px; color: var(--soft); font-size: var(--t2); }
.waits { padding: 8px; }
.none { padding: 34px; color: var(--soft); }
.recount, form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; justify-items: start; }
.recount { padding: 22px clamp(16px, 2.6vw, 34px); overflow-wrap: anywhere; }
h2 { font-size: var(--t5); }
.recount h3 { margin-bottom: 4px; font-size: var(--t3); }
.reason { white-space: pre-wrap; }
form { gap: 12px; }
.f { width: 180px; }
.main { min-height: var(--tap); }
</style>
