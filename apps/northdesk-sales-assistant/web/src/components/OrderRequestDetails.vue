<script setup lang="ts">
import { say } from "language";
import { computed, nextTick, ref, useTemplateRef } from "vue";
import type { OrderRequest } from "../../../shared/types.ts";
import { vat } from "../format.ts";
import { date, dateTime, money, otherName, productName } from "../localFormat.ts";
import { STATUS } from "../requestWords.ts";

const props = defineProps<{ request: OrderRequest; busy: boolean; hasNext: boolean }>();
const emit = defineEmits<{ decide: [decision: "accepted" | "rejected"]; next: [] }>();

const rejecting = ref(false);
const no = useTemplateRef("no");
const reject = useTemplateRef("reject");
async function askReject(asks: boolean) {
  rejecting.value = asks;
  await nextTick();
  (asks ? no : reject).value?.focus();
}
function confirmReject() {
  rejecting.value = false;
  emit("decide", "rejected");
}

const SOURCES = {
  planned_restock: say("z dostawy w drodze", "from incoming delivery"),
  supplier_order: say("do zamówienia u dostawcy", "to order from supplier"),
  unknown: say("do zamówienia", "to order"),
} as const;

const toBring = computed(() => {
  const units = { planned_restock: 0, supplier_order: 0, unknown: 0 };
  for (const line of props.request.lines) units[line.toOrderSource ?? "unknown"] += line.toOrder;
  return (Object.keys(units) as (keyof typeof units)[])
    .filter((source) => units[source] > 0)
    .map((source) => `${units[source]} ${say("szt.", units[source] === 1 ? "unit" : "units")} ${SOURCES[source]}`);
});
const tax = computed(() => vat(props.request.total, props.request.totalGross));
const notes = computed(() => {
  const { verification, receipt, amendedAt, deliveryChangedAt, relatedOrderId } = props.request;
  return [
    verification === "new_customer" && say("Nowy klient, konto założone z czatu", "New customer, account created from the chat"),
    verification === "customer_confirmed" && say("Klient potwierdził konto w czacie, ale tego e-maila na nim nie ma", "The customer confirmed the account in the chat, but this e-mail is not on it"),
    receipt && say("Paragon, nie faktura VAT", "Receipt, not VAT invoice"),
    amendedAt && say(`Zmieniono ${dateTime(amendedAt)}`, `Changed ${dateTime(amendedAt)}`),
    deliveryChangedAt && say(`Adres zmieniono ${dateTime(deliveryChangedAt)}`, `Address changed ${dateTime(deliveryChangedAt)}`),
    relatedOrderId && say(`Dosłanie do zamówienia ${relatedOrderId}`, `To ship with order ${relatedOrderId}`),
  ].filter((note) => typeof note === "string");
});
</script>

<template>
  <article class="request" :aria-label="say(`Prośba o zamówienie ${request.id}`, `Order request ${request.id}`)">
    <div class="pad">
      <header>
        <h2 tabindex="-1">{{ request.customer.company }}</h2>
        <p class="quiet">{{ request.customer.city }}, {{ request.customer.id }}. {{ say("Prośba", "Request") }} {{ request.id }}, {{ dateTime(request.createdAt) }}</p>
      </header>
      <ul v-if="notes.length" class="notes">
        <li v-for="note in notes" :key="note" class="tag warn">{{ note }}</li>
      </ul>
      <dl class="facts">
        <div v-if="request.contact">
          <dt>{{ say("Zamawiający", "Ordered by") }}</dt>
          <dd>
            <b v-if="request.contact.name">{{ request.contact.name }}</b>
            <a :href="`mailto:${request.contact.email}`">{{ request.contact.email }}</a>
            <span v-if="request.contact.phone">{{ request.contact.phone }}</span>
            <small v-if="request.verification === 'registered_email'">{{ say("e-mail jest na koncie", "e-mail is on the account") }}</small>
          </dd>
        </div>
        <div v-if="request.delivery">
          <dt>{{ say("Dostawa", "Delivery") }}</dt>
          <dd>
            <b>{{ request.delivery.recipient }}</b>
            <span>{{ request.delivery.street }}, {{ request.delivery.postalCode }} {{ request.delivery.city }}</span>
            <span v-if="request.delivery.phone">{{ request.delivery.phone }}</span>
            <small v-if="request.deliveryFromAccount">{{ say("adres z konta", "address from the account") }}</small>
          </dd>
        </div>
        <div>
          <dt>{{ say("Do wysłania", "Ships") }}</dt>
          <dd>
            <b>{{ date(request.expectedDate) }}</b>
            <span v-if="toBring.length === 0">{{ say("wszystko z magazynu", "all in stock") }}</span>
            <span v-for="part in toBring" :key="part" class="late">{{ part }}</span>
          </dd>
        </div>
        <div v-if="request.deliveryDate">
          <dt>{{ say("Dostawa ok.", "Delivery about") }}</dt>
          <dd><b>{{ date(request.deliveryDate) }}</b></dd>
        </div>
      </dl>
      <table class="lines">
        <thead>
          <tr>
            <th>{{ say("Produkt", "Product") }}</th>
            <th>{{ say("Ilość", "Qty") }}</th>
            <th>{{ say("Z magazynu", "From stock") }}</th>
            <th>{{ say("Do zamówienia", "To order") }}</th>
            <th>{{ say("Cena", "Price") }}</th>
            <th>{{ say("Wartość", "Value") }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="line in request.lines" :key="line.sku">
            <td>
              <b>{{ productName(line) }}</b>
              <small>{{ line.sku }}{{ otherName(line) ? `, ${otherName(line)}` : "" }}</small>
              <span v-if="line.addedAt" class="tag warn">{{ say(`dopisane ${dateTime(line.addedAt)}`, `added ${dateTime(line.addedAt)}`) }}</span>
            </td>
            <td class="num" :data-label="say('Ilość', 'Qty')">{{ line.quantity }}</td>
            <td class="num" :data-label="say('Z magazynu', 'From stock')">{{ line.fromStock }}</td>
            <td :data-label="say('Do zamówienia', 'To order')">
              <span :class="{ late: line.toOrder }">{{ line.toOrder }}</span>
              <small v-if="line.toOrder && line.toOrderSource">{{ SOURCES[line.toOrderSource] }}</small>
            </td>
            <td class="num" :data-label="say('Cena', 'Price')">{{ money(line.unitPrice) }}</td>
            <td class="num" :data-label="say('Wartość', 'Value')">{{ money(line.quantity * line.unitPrice) }}</td>
          </tr>
        </tbody>
      </table>
      <dl class="sums">
        <dt>{{ say("Netto", "Net") }}</dt><dd>{{ money(request.total) }}</dd>
        <dt>VAT {{ tax.percent }}</dt><dd>{{ money(tax.amount) }}</dd>
        <dt>{{ say("Do zapłaty", "To pay") }}</dt><dd class="pay">{{ money(request.totalGross) }}</dd>
      </dl>
    </div>
    <footer>
      <div v-if="request.status === 'open' && rejecting" class="ask" role="group" :aria-label="say('Odrzucenie prośby', 'Rejecting the request')" @keydown.esc="askReject(false)">
        <p>{{ say(`Odrzucić prośbę ${request.id}?`, `Reject the request ${request.id}?`) }}</p>
        <button type="button" class="no" :disabled="busy" @click="confirmReject">{{ say("Tak, odrzuć", "Yes, reject") }}</button>
        <button ref="no" type="button" @click="askReject(false)">{{ say("Nie", "No") }}</button>
      </div>
      <template v-else-if="request.status === 'open'">
        <button type="button" class="main" :disabled="busy" @click="$emit('decide', 'accepted')">{{ say("Przyjmij", "Accept") }}</button>
        <button ref="reject" type="button" class="no" :disabled="busy" @click="askReject(true)">{{ say("Odrzuć", "Reject") }}</button>
      </template>
      <template v-else>
        <p role="status">
          <span class="tag" :class="STATUS[request.status].tone">{{ STATUS[request.status].name }}</span>
          {{ request.decidedAt ? dateTime(request.decidedAt) : "" }}
        </p>
        <button v-if="hasNext" type="button" class="push" @click="$emit('next')">{{ say("Następna prośba", "Next request") }}</button>
      </template>
    </footer>
  </article>
</template>

<style scoped>
.request { min-height: 100%; display: flex; flex-direction: column; }
.pad { flex: 1; display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; align-content: start; padding: 22px clamp(16px, 2.6vw, 34px); }
h2 { font-size: var(--t5); overflow-wrap: anywhere; }
.notes { display: flex; flex-wrap: wrap; gap: 6px; }
.notes .tag { white-space: normal; }
.facts { grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); overflow-wrap: anywhere; }
.facts :is(a, span, small) { display: block; }
.late { color: var(--warn); font-weight: 600; }
td:first-child { overflow-wrap: anywhere; }
td b { font-weight: 600; }
.sums { justify-self: end; display: grid; grid-template-columns: auto auto; gap: 4px 28px; align-items: baseline; font-variant-numeric: tabular-nums; }
.sums dt { color: var(--soft); font-size: var(--t2); }
.sums dd { text-align: right; }
.sums .pay { font-size: var(--t5); font-weight: 700; line-height: 1.2; }
footer { position: sticky; bottom: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; min-height: 67px; padding: 11px clamp(16px, 2.6vw, 34px); background: var(--bg); border-top: 1px solid var(--line); }
.ask { display: contents; }
.ask p { font-weight: 600; }
footer button { min-height: var(--tap); padding-inline: 20px; }
@media (max-width: 700px) {
  .ask p { flex-basis: 100%; }
  .lines, .lines tbody { display: block; }
  .lines thead { display: none; }
  .lines tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px 12px; padding: 10px 0; border-bottom: 1px solid var(--line); }
  .lines td { padding: 0; border: 0; text-align: left; }
  .lines td:first-child { grid-column: 1 / -1; }
  .lines td[data-label]::before { content: attr(data-label); display: block; color: var(--soft); font-size: var(--t1); white-space: normal; }
  .sums { justify-self: stretch; }
}
</style>
