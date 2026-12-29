<script setup lang="ts">
import { say, spoken } from "language";
import { computed } from "vue";
import type { AgentTools, OrderStatus } from "../../../../shared/types.ts";
import { plural } from "../../format.ts";
import { date, money, otherName, productName, quantity } from "../../localFormat.ts";
import ResultCard from "./ResultCard.vue";

const props = defineProps<{ result: AgentTools["getRecentOrders"]["output"] }>();

const openRequests = computed(() => props.result.openRequests ?? []);

const STATUS: Record<OrderStatus, string> = {
  processing: say("w realizacji", "in progress"),
  packed: say("spakowane", "packed"),
  shipped: say("wysłane", "shipped"),
  delivered: say("dostarczone", "delivered"),
  cancelled: say("anulowane", "cancelled"),
};
</script>

<template>
  <ResultCard
    :title="say(`Ostatnie zamówienia · ${result.customer.company}`, `Recent orders · ${result.customer.company}`)"
    :label="
      result.orders.length > 0
        ? `${result.orders.length} ${say(plural(result.orders.length, 'zamówienie', 'zamówienia', 'zamówień'), plural(result.orders.length, 'order', 'orders', 'orders'))}`
        : undefined
    "
  >
    <section v-if="openRequests.length > 0" class="open-requests">
      <h4>{{ say("Prośby czekające na potwierdzenie", "Requests waiting for confirmation") }}</h4>
      <article v-for="request in openRequests" :key="request.id" class="open-request">
        <div class="request-head">
          <span class="when">{{ date(request.createdAt) }}</span>
          <span class="id">{{ request.id }}</span>
          <strong class="order-total">{{ money(request.total) }}</strong>
        </div>
        <p v-if="request.relatedOrderId" class="related">{{ say(`Dosłanie do zamówienia ${request.relatedOrderId}`, `To ship with order ${request.relatedOrderId}`) }}</p>
        <ul class="lines">
          <li v-for="line in request.lines" :key="line.sku">
            <span class="name">{{ productName(line) }}</span>
            <span class="qty">{{ quantity(line.quantity, line) }} × {{ money(line.unitPrice) }}</span>
            <span class="sum">{{ money(line.quantity * line.unitPrice) }}</span>
          </li>
        </ul>
        <p class="ship">{{ say(`Wysyłka: ${date(request.expectedDate)}`, `Ships: ${date(request.expectedDate)}`) }}</p>
      </article>
      <h4 v-if="result.orders.length > 0">{{ say("Zamówienia", "Orders") }}</h4>
    </section>
    <p v-if="result.orders.length === 0 && openRequests.length === 0" class="none">
      {{ say("Na tym koncie nie ma jeszcze zamówień.", "There are no orders on this account yet.") }}
    </p>
    <details v-for="order in result.orders" :key="order.id" class="past-order">
      <summary>
        <span class="when">{{ date(order.placedAt) }}</span>
        <span class="id">{{ say(`nr ${order.id}`, `no. ${order.id}`) }}</span>
        <span class="order-status" :class="order.status">{{ STATUS[order.status] ?? order.status }}</span>
        <strong class="order-total">{{ money(order.total) }}</strong>
      </summary>
      <ul class="lines">
        <li v-for="(line, index) in order.lines" :key="index">
          <span class="name">
            {{ productName(line) }}
            <small v-if="spoken() === 'pl' && otherName(line)">{{ otherName(line) }}</small>
          </span>
          <span class="qty">{{ line.quantity }} × {{ money(line.unitPrice) }}</span>
          <span class="sum">{{ money(line.quantity * line.unitPrice) }}</span>
        </li>
      </ul>
    </details>
    <p v-if="result.orders.length > 0" class="note">{{ say("Kwoty netto. Pozycje widać po rozwinięciu zamówienia.", "Net amounts. Open an order to see its items.") }}</p>
  </ResultCard>
</template>

<style scoped>
.none,
.note {
  margin: 0;
  color: var(--muted);
}

.note {
  margin-top: 0.5rem;
  font-size: 0.78rem;
}

.open-requests h4 {
  margin: 0 0 0.35rem;
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--gap-ink);
}

.open-requests h4 + .open-request {
  margin-top: 0;
}

.open-requests h4:last-child {
  margin: 0.75rem 0 0.1rem;
  color: var(--muted);
}

.open-request {
  margin-top: 0.5rem;
  padding: 0.5rem 0.65rem 0.4rem;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--gap-ink) 30%, var(--line));
  background: color-mix(in srgb, var(--gap) 40%, transparent);
}

.request-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.2rem 0.8rem;
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
}

.related {
  margin: 0.1rem 0 0;
  font-size: 0.8rem;
  font-weight: 600;
}

.open-request .lines {
  margin: 0.35rem 0 0;
  background: var(--surface);
}

.ship {
  margin: 0.3rem 0 0;
  font-size: 0.8rem;
  color: var(--muted);
}

.past-order {
  border-top: 1px solid var(--line);
}

.past-order:first-of-type {
  border-top: none;
}

.past-order summary {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.2rem 0.8rem;
  padding: 0.5rem 0.2rem;
  cursor: pointer;
  font-size: 0.9rem;
  border-radius: 6px;
  font-variant-numeric: tabular-nums;
}

.past-order summary:hover {
  background: color-mix(in srgb, var(--ink) 4%, transparent);
}

.when {
  font-weight: 600;
}

.id {
  color: var(--muted);
  font-size: 0.8rem;
}

.order-status {
  font-size: 0.78rem;
  border-radius: 999px;
  padding: 0 0.5rem;
  border: 1px solid var(--line);
  color: var(--muted);
}

.order-status.delivered,
.order-status.shipped {
  border-color: var(--accent);
  color: var(--accent);
}

.order-status.cancelled {
  border-color: var(--danger);
  color: var(--danger);
}

.order-total {
  margin-left: auto;
}

.lines {
  list-style: none;
  margin: 0 0 0.6rem;
  padding: 0.4rem 0.6rem;
  border-radius: 8px;
  background: var(--bg);
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;
}

.lines li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.2rem 1rem;
  padding: 0.25rem 0;
}

.name {
  flex: 1 1 10rem;
  min-width: 0;
  display: grid;
  overflow-wrap: anywhere;
}

.name small {
  font-size: 0.74rem;
  color: var(--muted);
}

.qty {
  margin-left: auto;
  color: var(--muted);
}

.sum {
  text-align: right;
  min-width: 5.5rem;
}

@media (max-width: 520px) {
  .sum {
    margin-left: auto;
  }
}

</style>
