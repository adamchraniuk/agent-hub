<script setup lang="ts">
import { say } from "language";
import { computed } from "vue";
import { vat } from "../../format.ts";
import { date, money, piecesLine, quantity } from "../../localFormat.ts";
import { type AmendmentPreview, lineName, type SummaryLine } from "../../salesChat.ts";
import DeliveryDetails from "./DeliveryDetails.vue";
import ResultCard from "./ResultCard.vue";

const props = defineProps<{ preview: AmendmentPreview }>();
defineEmits<{ approve: []; deny: [] }>();

const previousDate = computed(() => props.preview.request?.expectedDate);
const moved = computed(
  () => props.preview.shipDate !== undefined && previousDate.value !== undefined && props.preview.shipDate > previousDate.value,
);
const tax = computed(() =>
  props.preview.total !== undefined && props.preview.totalGross !== undefined
    ? vat(props.preview.total, props.preview.totalGross, props.preview.vatRate)
    : undefined,
);

const adding = computed(() => props.preview.lines.length > 0);
const question = computed(() => {
  const id = props.preview.requestId;
  if (adding.value && props.preview.delivery) return say(`Dopisać do zamówienia ${id} i zmienić adres dostawy?`, `Add to order ${id} and change the delivery address?`);
  if (props.preview.delivery) return say(`Zmienić adres dostawy zamówienia ${id}?`, `Change the delivery address of order ${id}?`);
  return say(`Dopisać do zamówienia ${id}?`, `Add to order ${id}?`);
});

function count(line: SummaryLine) {
  return line.unit || line.unitPl ? quantity(line.quantity, line) : String(line.quantity);
}
</script>

<template>
  <ResultCard tone="warn" :label="say('Czeka na potwierdzenie', 'Waits for confirmation')" class="amend-approval">
    <template #header>
      <strong class="question">{{ question }}</strong>
    </template>

    <DeliveryDetails
      v-if="preview.delivery"
      :delivery="preview.delivery"
      :previous="preview.request?.delivery"
       :heading="say('Nowy adres dostawy', 'New delivery address')"
    />

    <template v-if="adding">
      <p v-if="moved" class="date moved" role="note">
        {{ say("Całe zamówienie wyślemy wtedy", "The whole order will then ship on") }} <strong>{{ date(preview.shipDate!) }}</strong>
        {{ say("zamiast", "instead of") }} {{ date(previousDate!) }}.
      </p>
      <p v-else-if="preview.shipDate" class="date">
        {{ say(`Termin wysyłki bez zmian: ${date(preview.shipDate)}`, `Ship date stays the same: ${date(preview.shipDate)}`) }}
      </p>
      <p v-else class="date unknown">{{ say("Wysyłka całego zamówienia: termin zostanie potwierdzony", "Shipping of the whole order: the date will be confirmed") }}</p>

      <ul class="lines">
        <li v-for="line in preview.lines" :key="line.sku">
          <span class="name">{{ lineName(line) }}</span>
          <span class="money">
            <span class="qty">
              {{ count(line) }}<template v-if="line.unitPrice !== undefined"> × {{ money(line.unitPrice) }}</template>
            </span>
            <strong v-if="line.unitPrice !== undefined">{{ money(line.quantity * line.unitPrice) }}</strong>
            <span v-else class="qty">{{ say("cena do potwierdzenia", "price to be confirmed") }}</span>
          </span>
          <span v-if="piecesLine(line.quantity, line)" class="pieces">{{ piecesLine(line.quantity, line) }}</span>
        </li>
      </ul>

      <dl class="totals">
        <dt>{{ say("Całe zamówienie netto", "Whole order net") }}</dt>
        <dd class="total">{{ preview.total !== undefined ? money(preview.total) : say("do potwierdzenia", "to be confirmed") }}</dd>
        <template v-if="tax">
          <dt>VAT {{ tax.percent }}</dt>
          <dd>{{ money(tax.amount) }}</dd>
          <dt>{{ say("Brutto", "Gross") }}</dt>
          <dd>{{ money(preview.totalGross!) }}</dd>
        </template>
      </dl>
    </template>

    <div class="actions">
      <button type="button" class="primary big" @click="$emit('approve')">
        {{ !adding ? say("Zmień adres dostawy", "Change the address") : preview.delivery ? say("Potwierdzam zmiany", "Confirm the changes") : say("Dopisz do zamówienia", "Add to the order") }}
      </button>
      <button type="button" class="ghost" @click="$emit('deny')">
        {{ adding && !preview.delivery ? say("Nie dopisuj", "Do not add") : say("Nie zmieniaj", "Do not change") }}
      </button>
    </div>
  </ResultCard>
</template>

<style scoped>
.amend-approval {
  box-shadow: inset 3px 0 0 #c98a1b, 0 6px 24px -12px color-mix(in srgb, var(--ink) 40%, transparent);
}

.question {
  font-size: 0.98rem;
  overflow-wrap: anywhere;
}

.date {
  margin: 0 0 0.5rem;
  font-size: 0.85rem;
  color: var(--muted);
}

.date.moved {
  padding: 0.45rem 0.65rem;
  border-radius: 8px;
  background: var(--gap);
  color: var(--gap-ink);
  font-size: 0.92rem;
  font-weight: 600;
}

.date.unknown {
  color: var(--gap-ink);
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
  align-items: baseline;
  gap: 0 1rem;
  padding: 0.45rem 0;
  border-bottom: 1px solid var(--line);
}

.name {
  flex: 1 1 10rem;
  min-width: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.money {
  margin-left: auto;
  display: grid;
  justify-items: end;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.qty {
  font-size: 0.8rem;
  color: var(--muted);
}

.pieces {
  flex-basis: 100%;
  font-size: 0.8rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.totals {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.15rem 1rem;
  margin: 0.5rem 0 0;
  font-size: 0.88rem;
}

.totals dt {
  color: var(--muted);
}

.totals dd {
  margin: 0;
  text-align: right;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.total {
  font-weight: 700;
  font-size: 1.02rem;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.7rem;
}

button.big {
  padding: 0.55rem 1.1rem;
  font-weight: 700;
}

button.primary:hover {
  filter: brightness(1.08);
}

button.ghost {
  background: transparent;
  white-space: nowrap;
}

button.ghost:hover {
  background: color-mix(in srgb, var(--ink) 6%, transparent);
}
</style>
