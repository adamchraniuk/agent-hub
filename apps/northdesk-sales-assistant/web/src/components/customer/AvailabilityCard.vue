<script setup lang="ts">
import { say, spoken } from "language";
import { computed } from "vue";
import type { AvailabilityResult } from "../../../../shared/types.ts";
import { vat } from "../../format.ts";
import { date, money, otherName, piecesLine, productName, quantity, unitLabel } from "../../localFormat.ts";
import { commonDeviceKind, deviceWords, fitsLabel } from "./deviceWords.ts";
import ProductLine from "./ProductLine.vue";
import ResultCard from "./ResultCard.vue";

const props = defineProps<{ result: AvailabilityResult; query?: string }>();

const STATUS = {
  available: { tone: "ok", label: say("Dostępne od ręki", "In stock") },
  partial: { tone: "warn", label: say("Częściowo dostępne", "Partly in stock") },
  out_of_stock: { tone: "bad", label: say("Brak w magazynie", "Out of stock") },
  ambiguous: { tone: "neutral", label: say("Kilka produktów", "Several products") },
  not_found: { tone: "neutral", label: say("Nie znaleziono", "Not found") },
} as const;

const hasVariants = computed(
  () => props.result.status === "not_found" && (props.result.candidates?.length ?? 0) > 0,
);
const status = computed(() =>
  hasVariants.value
    ? { tone: "neutral" as const, label: say("Inny wariant", "Another variant") }
    : (STATUS[props.result.status] ?? STATUS.not_found),
);
const words = computed(() =>
  deviceWords(
    props.result.deviceKind ??
      commonDeviceKind([
        props.result.product,
        ...(props.result.candidates ?? []),
        ...(props.result.alternatives ?? []),
      ]),
  ),
);
const qty = (count: number) => quantity(count, props.result.product ?? {});
const requested = computed(() => props.result.requestedQuantity);
const tax = computed(() =>
  props.result.total !== undefined && props.result.totalGross !== undefined
    ? vat(props.result.total, props.result.totalGross, props.result.vatRate)
    : undefined,
);
const pieces = computed(() =>
  requested.value !== undefined && props.result.product
    ? piecesLine(requested.value, props.result.product)
    : undefined,
);
const availableNow = computed(
  () => props.result.availableNow ?? props.result.product?.available ?? 0,
);
const missing = computed(() =>
  props.result.missing ??
  (requested.value === undefined ? 0 : Math.max(0, requested.value - availableNow.value)),
);
</script>

<template>
  <ResultCard :tone="status.tone" :title="say('Dostępność', 'Availability')" :label="status.label">
    <p v-if="result.needsDevice" class="needs-device" role="note">
      {{
        say(
          `Aby dobrać ${words.accusative}, prosimy o model ${words.deviceGenitive} albo ${words.askCode}.`,
          `To choose the right ${words.accusative}, we need the model of the ${words.deviceGenitive} or ${words.askCode}.`,
        )
      }}
    </p>
    <template v-if="result.status === 'ambiguous'">
      <p v-if="!result.needsDevice" class="lead">
        {{ say("O który produkt chodzi?", "Which product do you mean?") }}
        <span v-if="query" class="muted">{{ say(`Pasuje kilka pozycji do „${query}”.`, `Several items match “${query}”.`) }}</span>
      </p>
      <component :is="result.needsDevice ? 'details' : 'div'" class="collapsible">
        <summary v-if="result.needsDevice">{{ say(`pokaż wszystkie (${result.candidates?.length ?? 0})`, `show all (${result.candidates?.length ?? 0})`) }}</summary>
        <ul class="list">
          <li v-for="item in result.candidates ?? []" :key="item.sku">
            <ProductLine :item="item" />
          </li>
        </ul>
      </component>
    </template>

    <template v-else-if="hasVariants">
      <p class="lead">{{ say("Nie mamy tego w tym wariancie. Dostępne z tej grupy:", "We do not have this in that variant. Available in this group:") }}</p>
      <component :is="result.needsDevice ? 'details' : 'div'" class="collapsible">
        <summary v-if="result.needsDevice">{{ say(`pokaż wszystkie (${result.candidates?.length ?? 0})`, `show all (${result.candidates?.length ?? 0})`) }}</summary>
        <ul class="list">
          <li v-for="item in result.candidates ?? []" :key="item.sku">
            <ProductLine :item="item" />
          </li>
        </ul>
      </component>
    </template>

    <p v-else-if="result.status === 'not_found' || !result.product" class="lead">
      {{
        query
          ? say(`Brak produktu „${query}” w naszej ofercie.`, `No product “${query}” in our offer.`)
          : say("Brak takiego produktu w naszej ofercie.", "No such product in our offer.")
      }}
    </p>

    <template v-else>
      <div class="product">
        <span class="pl">{{ productName(result.product) }}</span>
        <span v-if="spoken() === 'pl' && otherName(result.product)" class="en">
          {{ otherName(result.product) }}
        </span>
        <span v-if="result.product.cartridgeCode" class="en">{{ say(`kod wkładu: ${result.product.cartridgeCode}`, `cartridge code: ${result.product.cartridgeCode}`) }}</span>
        <span v-if="fitsLabel(result.product)" class="en">{{ fitsLabel(result.product) }}</span>
        <span class="muted small">
          {{ money(result.product.unitPrice) }} {{ say("netto", "net") }} / {{ unitLabel(result.product) }}
          <template v-if="result.product.unitPriceGross !== undefined">
            {{ say(`· ok. ${money(result.product.unitPriceGross)} brutto`, `· about ${money(result.product.unitPriceGross)} gross`) }}
          </template>
        </span>
      </div>

      <template v-if="result.status === 'available'">
        <p class="headline ok">
          {{ say(`Dostępne od ręki: ${qty(requested ?? availableNow)}`, `In stock now: ${qty(requested ?? availableNow)}`) }}
        </p>
        <p v-if="pieces" class="pieces">{{ pieces }}</p>
        <p v-if="result.total !== undefined" class="money">
          {{ say("Razem", "Total") }} <strong>{{ money(result.total) }} {{ say("netto", "net") }}</strong>
          <template v-if="tax">
            + VAT {{ tax.percent }} ({{ money(tax.amount) }}) = {{ money(result.totalGross!) }} {{ say("brutto", "gross") }}
          </template>
        </p>
        <p v-if="result.shipDate || result.deliveryDate" class="muted small facts">
          <span v-if="result.shipDate">{{ say(`do wysłania ${date(result.shipDate)}`, `ships ${date(result.shipDate)}`) }}</span>
          <span v-if="result.deliveryDate">{{ say(`dostawa ok. ${date(result.deliveryDate)}`, `delivery about ${date(result.deliveryDate)}`) }}</span>
        </p>
      </template>

      <template v-else>
        <dl class="split">
          <template v-if="requested !== undefined">
            <dt>{{ say("Ilość", "Quantity") }}</dt>
            <dd>{{ qty(requested) }}</dd>
          </template>
          <dt>{{ say("Od ręki", "In stock now") }}</dt>
          <dd :class="availableNow > 0 ? 'ok' : 'bad'">
            {{ availableNow > 0 ? qty(availableNow) : say("brak", "none") }}
          </dd>
          <template v-if="missing > 0">
            <dt>{{ say("Brakuje", "Missing") }}</dt>
            <dd class="bad">{{ qty(missing) }}</dd>
          </template>
          <template v-if="pieces">
            <dt>{{ say("Sztuk", "Pieces") }}</dt>
            <dd class="pieces-dd">{{ pieces }}</dd>
          </template>
          <template v-if="result.total !== undefined">
            <dt>{{ say("Razem", "Total") }}</dt>
            <dd class="total">
              {{ money(result.total) }} {{ say("netto", "net") }}<span v-if="tax" class="gross">
                + VAT {{ tax.percent }} ({{ money(tax.amount) }}) = {{ money(result.totalGross!) }} {{ say("brutto", "gross") }}</span>
            </dd>
          </template>
        </dl>

        <div v-if="result.orderOption" class="option">
          <p class="option-main">
            <template v-if="availableNow > 0 && missing > 0">
              {{ say(`Brakujące ${qty(missing)} możemy zamówić — całość do wysłania ${date(result.orderOption.expectedDate)}`, `We can order the missing ${qty(missing)}. All of it ships ${date(result.orderOption.expectedDate)}`) }}
            </template>
            <template v-else-if="missing > 0">
              {{ say(`${qty(missing)} możemy zamówić — całość do wysłania ${date(result.orderOption.expectedDate)}`, `We can order ${qty(missing)}. All of it ships ${date(result.orderOption.expectedDate)}`) }}
            </template>
            <template v-else>
              {{ say(`Możemy zamówić ten produkt — wysyłka ${date(result.orderOption.expectedDate)}`, `We can order this product. It ships ${date(result.orderOption.expectedDate)}`) }}
            </template>
          </p>
          <p class="option-source">
            {{
              result.orderOption.source === "planned_restock"
                ? say("Z dostawy, która jest już w drodze do magazynu.", "From a delivery already on its way to our warehouse.")
                : say("Z nowego zamówienia u dostawcy.", "From a new order to the supplier.")
            }}
            <template v-if="result.deliveryDate">
              {{ say(`Dostawa ok. ${date(result.deliveryDate)}.`, `Delivery about ${date(result.deliveryDate)}.`) }}
            </template>
          </p>
        </div>
        <p v-else class="no-option">
          <template v-if="result.product.restock">
            {{ say(`Najbliższa dostawa: do wysłania od ${date(result.product.restock.date)}.`, `Next delivery: ships from ${date(result.product.restock.date)}.`) }}
          </template>
          <template v-else>{{ say("Brakującej ilości nie możemy teraz zamówić.", "We cannot order the missing quantity now.") }}</template>
        </p>
      </template>

      <div v-if="result.alternatives?.length" class="alternatives">
        <p class="sub">
          {{ requested === undefined ? say("Zamienniki dostępne od ręki:", "Substitutes in stock now:") : say("Zamienniki dostępne od ręki w całej ilości:", "Substitutes in stock now in the full quantity:") }}
        </p>
        <component :is="result.needsDevice ? 'details' : 'div'" class="collapsible">
          <summary v-if="result.needsDevice">{{ say(`pokaż wszystkie (${result.alternatives.length})`, `show all (${result.alternatives.length})`) }}</summary>
          <ul class="list">
            <li v-for="item in result.alternatives" :key="item.sku">
              <ProductLine :item="item" :show-restock="false" />
            </li>
          </ul>
        </component>
      </div>
    </template>
  </ResultCard>
</template>

<style scoped>
.needs-device {
  margin: 0 0 0.6rem;
  padding: 0.45rem 0.65rem;
  border-radius: 8px;
  background: var(--gap);
  color: var(--gap-ink);
  font-weight: 600;
  font-size: 0.9rem;
}

details.collapsible summary {
  margin-top: 0.3rem;
  font-size: 0.84rem;
  color: var(--muted);
  cursor: pointer;
}

details.collapsible[open] summary {
  margin-bottom: 0.2rem;
}

.lead {
  margin: 0 0 0.4rem;
}

.muted {
  color: var(--muted);
}

.small {
  font-size: 0.8rem;
}

.product {
  display: grid;
  gap: 0.05rem;
  margin-bottom: 0.6rem;
}

.pl {
  font-weight: 650;
  font-size: 1rem;
  overflow-wrap: anywhere;
}

.en {
  font-size: 0.78rem;
  color: var(--muted);
}

.headline {
  margin: 0;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.headline.ok {
  color: var(--accent);
}

.facts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.1rem 0.9rem;
  margin: 0.25rem 0 0;
}

.split .gross {
  font-weight: 400;
  color: var(--muted);
}

.pieces,
.split dd.pieces-dd {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

p.pieces {
  margin: 0.2rem 0 0;
  font-size: 0.88rem;
}

.money {
  margin: 0.2rem 0 0;
  font-variant-numeric: tabular-nums;
}

.split {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.2rem 1rem;
  margin: 0 0 0.6rem;
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
}

.split dt {
  color: var(--muted);
}

.split dd {
  margin: 0;
  font-weight: 600;
}

.split dd.ok {
  color: var(--accent);
}

.split dd.bad {
  color: var(--danger);
}

.option {
  border-radius: 10px;
  padding: 0.55rem 0.75rem;
  background: color-mix(in srgb, var(--accent) 11%, var(--surface));
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--line));
}

.option p {
  margin: 0;
}

.option-main {
  font-weight: 650;
}

.option-source,
.no-option {
  font-size: 0.82rem;
  color: var(--muted);
}

.no-option {
  margin: 0;
}

.alternatives {
  margin-top: 0.75rem;
  padding-top: 0.6rem;
  border-top: 1px dashed var(--line);
}

.sub {
  margin: 0 0 0.35rem;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--muted);
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.list li {
  padding: 0.45rem 0;
  border-top: 1px solid var(--line);
}

.list li:first-child {
  border-top: none;
  padding-top: 0;
}

.list li:last-child {
  padding-bottom: 0;
}
</style>
