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
const TONES: Record<OrderStatus, string> = { processing: "warn", packed: "warn", shipped: "ok", delivered: "ok", cancelled: "" };
</script>

<template>
  <ResultCard
    :title="say(`Zamówienia: ${result.customer.company}`, `Orders: ${result.customer.company}`)"
    :label="
      result.orders.length > 0
        ? `${result.orders.length} ${say(plural(result.orders.length, 'zamówienie', 'zamówienia', 'zamówień'), plural(result.orders.length, 'order', 'orders', 'orders'))}`
        : undefined
    "
  >
    <p v-if="result.orders.length === 0 && openRequests.length === 0">{{ say("Nie ma jeszcze żadnych zamówień.", "There are no orders yet.") }}</p>
    <div v-else class="past">
      <details v-for="request in openRequests" :key="request.id" open>
        <summary>
          <b>{{ request.id }}</b>
          <small>{{ date(request.createdAt) }}, {{ money(request.total) }} {{ say("netto", "net") }}</small>
          <span class="tag warn">{{ say("przekazana", "passed on") }}</span>
        </summary>
        <ul>
          <li v-for="line in request.lines" :key="line.sku">
            <span>{{ productName(line) }}<small>{{ quantity(line.quantity, line) }} × {{ money(line.unitPrice) }}</small></span>
            <span class="money">{{ money(line.quantity * line.unitPrice) }}</span>
          </li>
        </ul>
        <p class="quiet">
          {{ say(`Do wysłania ${date(request.expectedDate)}`, `Ships ${date(request.expectedDate)}`) }}{{ request.relatedOrderId ? say(`, dosłanie do zamówienia ${request.relatedOrderId}`, `, to ship with order ${request.relatedOrderId}`) : "" }}
        </p>
      </details>
      <details v-for="order in result.orders" :key="order.id">
        <summary>
          <b>{{ order.id }}</b>
          <small>{{ date(order.placedAt) }}, {{ money(order.total) }} {{ say("netto", "net") }}</small>
          <span class="tag" :class="TONES[order.status]">{{ STATUS[order.status] ?? order.status }}</span>
        </summary>
        <ul>
          <li v-for="(line, index) in order.lines" :key="index">
            <span>
              {{ productName(line) }}
              <small v-if="spoken() === 'pl' && otherName(line)">{{ otherName(line) }}</small>
              <small>{{ line.quantity }} × {{ money(line.unitPrice) }}</small>
            </span>
            <span class="money">{{ money(line.quantity * line.unitPrice) }}</span>
          </li>
        </ul>
      </details>
    </div>
  </ResultCard>
</template>

<style scoped>
.past { border-top: 1px solid var(--line); }
details { border-bottom: 1px solid var(--line); }
summary { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 12px; padding: 9px 0; font-size: 15px; cursor: pointer; }
summary::before { content: "›"; color: var(--soft); }
[open] > summary::before { rotate: 90deg; }
summary .tag { margin-left: auto; }
ul { margin: 0 0 8px; padding: 0 0 0 18px; list-style: none; font-size: var(--t2); }
li { display: flex; justify-content: space-between; gap: 14px; padding: 4px 0; }
li small { display: block; }
.quiet { margin: 0 0 9px; padding-left: 18px; }
</style>
