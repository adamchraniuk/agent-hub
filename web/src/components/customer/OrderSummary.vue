<script setup lang="ts">
import type { OrderSummaryData, SummaryLine } from "../../salesChat.ts";
import { computed } from "vue";
import { datePl, piecesLine, quantityPl, vat, zl } from "../../format.ts";

const props = defineProps<{ summary: OrderSummaryData }>();

const tax = computed(() =>
  props.summary.total !== undefined && props.summary.totalGross !== undefined
    ? vat(props.summary.total, props.summary.totalGross, props.summary.vatRate)
    : undefined,
);

function count(value: number, line: SummaryLine) {
  return line.unit || line.unitPl ? quantityPl(value, line) : String(value);
}

function toOrderText(line: SummaryLine) {
  const amount = count(line.toOrder ?? 0, line);
  if (line.toOrderSource === "planned_restock") return `${amount} z dostawy w drodze`;
  if (line.toOrderSource === "supplier_order") return `${amount} do zamówienia u dostawcy`;
  return `${amount} do zamówienia`;
}
</script>

<template>
  <div class="order-summary">
    <p v-if="summary.customer" class="account">
      Konto: <strong>{{ summary.customer.company }}</strong>, {{ summary.customer.city }}
    </p>
    <p v-if="summary.relatedOrderId" class="related">Dosłanie do zamówienia {{ summary.relatedOrderId }}</p>
    <ul class="lines">
      <li v-for="line in summary.lines" :key="line.sku">
        <div class="name">
          <span class="pl">{{ line.name }}</span>
        </div>
        <div class="money">
          <span class="qty">
            {{ count(line.quantity, line) }}
            <template v-if="line.unitPrice !== undefined"> × {{ zl(line.unitPrice) }}</template>
          </span>
          <strong v-if="line.unitPrice !== undefined" class="sum">
            {{ zl(line.quantity * line.unitPrice) }}
          </strong>
          <span v-else class="unknown">cena do potwierdzenia</span>
        </div>
        <p v-if="piecesLine(line.quantity, line)" class="pieces">{{ piecesLine(line.quantity, line) }}</p>
        <div v-if="line.addedAt || (line.fromStock !== undefined && line.toOrder !== undefined)" class="split">
          <span v-if="line.addedAt" class="tag added">dopisane</span>
          <template v-if="line.fromStock !== undefined && line.toOrder !== undefined">
            <span v-if="line.fromStock > 0" class="tag from-stock">
              {{ line.toOrder === 0 ? "całość od ręki" : `${count(line.fromStock, line)} od ręki` }}
            </span>
            <span v-if="line.toOrder > 0" class="tag to-order">
              {{ toOrderText(line) }}
            </span>
          </template>
        </div>
      </li>
    </ul>
    <dl class="totals">
      <dt>Razem netto</dt>
      <dd class="total">{{ summary.total !== undefined ? zl(summary.total) : "do potwierdzenia" }}</dd>
      <template v-if="tax">
        <dt>VAT {{ tax.percent }}</dt>
        <dd>{{ zl(tax.amount) }}</dd>
        <dt>Razem brutto</dt>
        <dd class="gross-total">{{ zl(summary.totalGross!) }}</dd>
      </template>
      <dt>Do wysłania</dt>
      <dd>
        <template v-if="summary.shipDate">
          {{ datePl(summary.shipDate) }}<template v-if="summary.allFromStock"> · wszystko od ręki</template>
        </template>
        <template v-else-if="summary.allFromStock">od ręki</template>
        <template v-else>termin do potwierdzenia</template>
      </dd>
      <template v-if="summary.deliveryDate">
        <dt>Dostawa ok.</dt>
        <dd>{{ datePl(summary.deliveryDate) }}</dd>
      </template>
    </dl>
  </div>
</template>

<style scoped>
.account {
  margin: 0 0 0.5rem;
  font-size: 0.88rem;
  color: var(--muted);
}

.account strong {
  color: var(--ink);
}

.related {
  display: inline-block;
  margin: 0 0 0.5rem;
  padding: 0.1rem 0.55rem;
  border-radius: 999px;
  border: 1px solid var(--line);
  font-size: 0.8rem;
  font-weight: 600;
}

.lines {
  list-style: none;
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--line);
}

.lines li {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.15rem 1rem;
  padding: 0.55rem 0;
  border-bottom: 1px solid var(--line);
}

.name {
  flex: 1 1 12rem;
  display: grid;
  min-width: 0;
}

.pl {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.money {
  flex: 0 1 auto;
  min-width: 0;
  margin-left: auto;
  display: grid;
  justify-items: end;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.qty {
  font-size: 0.82rem;
  color: var(--muted);
}

.unknown {
  font-size: 0.8rem;
  color: var(--gap-ink);
}

.pieces {
  flex-basis: 100%;
  margin: 0;
  font-size: 0.82rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.split {
  flex-basis: 100%;
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.tag {
  border-radius: 999px;
  padding: 0.05rem 0.55rem;
  font-size: 0.75rem;
  font-weight: 600;
}

.tag.from-stock {
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
}

.tag.added {
  color: var(--ink);
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--ink) 6%, transparent);
}

.tag.to-order {
  color: var(--gap-ink);
  background: var(--gap);
}

.totals {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.25rem 1rem;
  margin: 0.6rem 0 0;
  font-size: 0.9rem;
}

.totals dt {
  color: var(--muted);
}

.totals dd {
  margin: 0;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.total {
  font-size: 1.1rem;
  font-weight: 700;
}

.gross-total {
  font-weight: 600;
}

.totals dd {
  overflow-wrap: anywhere;
}
</style>
