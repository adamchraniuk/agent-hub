<script setup lang="ts">
import { say } from "language";
import { computed, ref, shallowRef, watch } from "vue";
import type { OrderRequest } from "../../../shared/types.ts";
import { backOffice, decideOrderRequest, showMoreDecided } from "../backOffice.ts";
import { plural } from "../format.ts";
import { dateTime, money } from "../localFormat.ts";
import { STATUS } from "../requestWords.ts";
import OrderRequestDetails from "./OrderRequestDetails.vue";
import Desk from "./shared/Desk.vue";

const open = computed(() => [...backOffice.orderRequests].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
const decided = computed(() => backOffice.decidedRequests.items);
const selected = ref<string>();
const isOpen = ref(false);
/** A request just decided can be missing from the first page of the decided ones, so what was on the screen stays there. */
const last = shallowRef<OrderRequest>();
const found = computed(() => [...open.value, ...decided.value].find(({ id }) => id === selected.value));
const request = computed(() => found.value ?? (last.value?.id === selected.value ? last.value : undefined));
const next = computed(() => open.value.find(({ id }) => id !== selected.value));

watch(found, (now) => { if (now) last.value = now; }, { immediate: true });
// Chosen once and kept: a request must not change under the hand that is about to accept it.
watch(open, ([first]) => { if (!selected.value && first) selected.value = first.id; }, { immediate: true });

function show(id: string) {
  selected.value = id;
  isOpen.value = true;
}

async function decide(shown: OrderRequest, decision: "accepted" | "rejected") {
  const done = await decideOrderRequest(shown, decision);
  if (done && last.value?.id === shown.id && last.value.status === "open") last.value = { ...shown, status: decision };
}

const linesOf = ({ lines: { length } }: OrderRequest) => `${length} ${say(plural(length, "pozycja", "pozycje", "pozycji"), length === 1 ? "line" : "lines")}`;
const marks = ({ verification, amendedAt, relatedOrderId, receipt }: OrderRequest) =>
  [
    verification === "new_customer" && say("nowy klient", "new customer"),
    verification === "customer_confirmed" && say("e-mail spoza konta", "e-mail not on the account"),
    receipt && say("paragon", "receipt"),
    amendedAt && say("zmieniona", "changed"),
    relatedOrderId && say(`dosłanie do ${relatedOrderId}`, `ships with ${relatedOrderId}`),
  ].filter((mark) => typeof mark === "string");
</script>

<template>
  <Desk v-model:open="isOpen" :label="say('Prośby o zamówienie', 'Order requests')" :current="selected">
    <template #list>
      <p v-if="!backOffice.loaded" class="waits" role="status">{{ say("Wczytuję…", "Loading…") }}</p>
      <template v-else>
        <h3>{{ say("Do decyzji", "To decide") }}</h3>
        <p v-if="open.length === 0" class="empty">{{ say("Nic nie czeka. Nowa prośba pojawi się tutaj, gdy klient potwierdzi zamówienie w czacie.", "Nothing is waiting. A new request appears here when a customer confirms an order in the chat.") }}</p>
        <ul v-else>
          <li v-for="one in open" :key="one.id">
            <button type="button" :aria-current="one.id === selected || undefined" @click="show(one.id)">
              <b>{{ one.customer.company }}</b><span class="money">{{ money(one.totalGross) }}</span>
              <small>{{ one.id }}, {{ dateTime(one.createdAt) }}</small><small>{{ linesOf(one) }}</small>
              <span v-if="marks(one).length" class="tags"><span v-for="mark in marks(one)" :key="mark" class="tag warn">{{ mark }}</span></span>
            </button>
          </li>
        </ul>
        <template v-if="decided.length > 0">
          <h3>{{ say("Rozpatrzone i wycofane", "Decided and withdrawn") }}</h3>
          <ul>
            <li v-for="one in decided" :key="one.id">
              <button type="button" :aria-current="one.id === selected || undefined" @click="show(one.id)">
                <b>{{ one.customer.company }}</b><span class="money">{{ money(one.totalGross) }}</span>
                <small>{{ one.id }}, {{ dateTime(one.decidedAt ?? one.createdAt) }}</small><span class="tag" :class="STATUS[one.status].tone">{{ STATUS[one.status].name }}</span>
                <span v-if="marks(one).length" class="tags"><span v-for="mark in marks(one)" :key="mark" class="tag">{{ mark }}</span></span>
              </button>
            </li>
          </ul>
          <button v-if="backOffice.decidedRequests.next" type="button" @click="showMoreDecided">{{ say("Pokaż więcej", "Show more") }}</button>
        </template>
      </template>
    </template>

    <OrderRequestDetails
      v-if="request"
      :key="request.id"
      :request="request"
      :busy="backOffice.pending.has(request.id)"
      :has-next="!!next"
      @decide="decide(request, $event)"
      @next="show(next!.id)"
    />
    <p v-else-if="backOffice.loaded" class="none">{{ say("Wybierz prośbę z listy.", "Choose a request from the list.") }}</p>
  </Desk>
</template>

<style scoped>
.empty { padding: 4px 8px; color: var(--soft); font-size: var(--t2); }
.waits { padding: 8px; }
.none { padding: 34px; color: var(--soft); }
li button > .tag { justify-self: end; }
</style>
