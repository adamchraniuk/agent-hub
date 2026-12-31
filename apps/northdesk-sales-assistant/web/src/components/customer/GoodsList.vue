<script setup lang="ts">
import { say } from "language";
import { money, piecesLine, quantity } from "../../localFormat.ts";
import { lineName, type SummaryLine } from "../../salesChat.ts";

defineProps<{ lines: SummaryLine[] }>();

const count = (value: number, line: SummaryLine) => (line.unit || line.unitPl ? quantity(value, line) : String(value));

function source(line: SummaryLine): string | undefined {
  const { fromStock, toOrder } = line;
  if (fromStock === undefined || toOrder === undefined) return undefined;
  if (toOrder === 0) return say("całość od ręki", "all in stock");
  const amount = count(toOrder, line);
  const rest =
    line.toOrderSource === "planned_restock" ? say(`${amount} z dostawy w drodze`, `${amount} from a delivery on its way`)
    : line.toOrderSource === "supplier_order" ? say(`${amount} do zamówienia u dostawcy`, `${amount} to order from the supplier`)
    : say(`${amount} do zamówienia`, `${amount} to order`);
  return fromStock > 0 ? `${say(`${count(fromStock, line)} od ręki`, `${count(fromStock, line)} in stock`)}, ${rest}` : rest;
}
</script>

<template>
  <ul class="goods">
    <li v-for="line in lines" :key="line.sku">
      <span class="what">
        <b>{{ lineName(line) }}</b>
        <small>{{ count(line.quantity, line) }}{{ line.unitPrice === undefined ? "" : ` × ${money(line.unitPrice)}` }}</small>
        <small v-if="piecesLine(line.quantity, line)">{{ piecesLine(line.quantity, line) }}</small>
        <small v-if="source(line)" :class="{ late: line.toOrder }">{{ source(line) }}</small>
        <span v-if="line.addedAt" class="tag warn">{{ say("dopisane", "added") }}</span>
      </span>
      <span class="money">{{ line.unitPrice === undefined ? say("cena do potwierdzenia", "price to be confirmed") : money(line.quantity * line.unitPrice) }}</span>
    </li>
  </ul>
</template>

<style scoped>
.goods { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line); font-size: 15px; }
li { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 14px; padding: 8px 0; border-bottom: 1px solid var(--line); }
.what { flex: 1 1 160px; overflow-wrap: anywhere; }
:is(b, small) { display: block; }
.late { color: var(--warn); }
</style>
