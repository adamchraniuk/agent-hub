<script setup lang="ts">
import { computed } from "vue";
import type { AvailabilityResult } from "../../../../shared/types.ts";
import { datePl, piecesLine, quantityPl, unitLabelPl, vat, zl } from "../../format.ts";
import { commonDeviceKind, deviceWords, fitsLabel } from "./deviceWords.ts";
import ProductLine from "./ProductLine.vue";
import ResultCard from "./ResultCard.vue";

const props = defineProps<{ result: AvailabilityResult; query?: string }>();

const STATUS = {
  available: { tone: "ok", label: "Dostępne od ręki" },
  partial: { tone: "warn", label: "Częściowo dostępne" },
  out_of_stock: { tone: "bad", label: "Brak w magazynie" },
  ambiguous: { tone: "neutral", label: "Kilka produktów" },
  not_found: { tone: "neutral", label: "Nie znaleziono" },
} as const;

const hasVariants = computed(
  () => props.result.status === "not_found" && (props.result.candidates?.length ?? 0) > 0,
);
const status = computed(() =>
  hasVariants.value
    ? { tone: "neutral" as const, label: "Inny wariant" }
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
const qty = (count: number) => quantityPl(count, props.result.product ?? {});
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
  <ResultCard :tone="status.tone" title="Dostępność" :label="status.label">
    <p v-if="result.needsDevice" class="needs-device" role="note">
      Aby dobrać {{ words.accusative }}, prosimy o model {{ words.deviceGenitive }} albo {{ words.askCode }}.
    </p>
    <template v-if="result.status === 'ambiguous'">
      <p v-if="!result.needsDevice" class="lead">
        O który produkt chodzi?
        <span v-if="query" class="muted">Pasuje kilka pozycji do „{{ query }}”.</span>
      </p>
      <component :is="result.needsDevice ? 'details' : 'div'" class="collapsible">
        <summary v-if="result.needsDevice">pokaż wszystkie ({{ result.candidates?.length ?? 0 }})</summary>
        <ul class="list">
          <li v-for="item in result.candidates ?? []" :key="item.sku">
            <ProductLine :item="item" />
          </li>
        </ul>
      </component>
    </template>

    <template v-else-if="hasVariants">
      <p class="lead">Nie mamy tego w tym wariancie. Dostępne z tej grupy:</p>
      <component :is="result.needsDevice ? 'details' : 'div'" class="collapsible">
        <summary v-if="result.needsDevice">pokaż wszystkie ({{ result.candidates?.length ?? 0 }})</summary>
        <ul class="list">
          <li v-for="item in result.candidates ?? []" :key="item.sku">
            <ProductLine :item="item" />
          </li>
        </ul>
      </component>
    </template>

    <p v-else-if="result.status === 'not_found' || !result.product" class="lead">
      Brak
      <template v-if="query">produktu „{{ query }}”</template>
      <template v-else>takiego produktu</template>
      w naszej ofercie.
    </p>

    <template v-else>
      <div class="product">
        <span class="pl">{{ result.product.namePl || result.product.name }}</span>
        <span v-if="result.product.namePl && result.product.name !== result.product.namePl" class="en">
          {{ result.product.name }}
        </span>
        <span v-if="result.product.cartridgeCode" class="en">kod wkładu: {{ result.product.cartridgeCode }}</span>
        <span v-if="fitsLabel(result.product)" class="en">{{ fitsLabel(result.product) }}</span>
        <span class="muted small">
          {{ zl(result.product.unitPrice) }} netto / {{ unitLabelPl(result.product) }}
          <template v-if="result.product.unitPriceGross !== undefined">
            · ok. {{ zl(result.product.unitPriceGross) }} brutto
          </template>
        </span>
      </div>

      <template v-if="result.status === 'available'">
        <p class="headline ok">
          Dostępne od ręki: {{ qty(requested ?? availableNow) }}
        </p>
        <p v-if="pieces" class="pieces">{{ pieces }}</p>
        <p v-if="result.total !== undefined" class="money">
          Razem <strong>{{ zl(result.total) }} netto</strong>
          <template v-if="tax">
            + VAT {{ tax.percent }} ({{ zl(tax.amount) }}) = {{ zl(result.totalGross!) }} brutto
          </template>
        </p>
        <p v-if="result.shipDate || result.deliveryDate" class="muted small facts">
          <span v-if="result.shipDate">do wysłania {{ datePl(result.shipDate) }}</span>
          <span v-if="result.deliveryDate">dostawa ok. {{ datePl(result.deliveryDate) }}</span>
        </p>
      </template>

      <template v-else>
        <dl class="split">
          <template v-if="requested !== undefined">
            <dt>Ilość</dt>
            <dd>{{ qty(requested) }}</dd>
          </template>
          <dt>Od ręki</dt>
          <dd :class="availableNow > 0 ? 'ok' : 'bad'">
            {{ availableNow > 0 ? qty(availableNow) : "brak" }}
          </dd>
          <template v-if="missing > 0">
            <dt>Brakuje</dt>
            <dd class="bad">{{ qty(missing) }}</dd>
          </template>
          <template v-if="pieces">
            <dt>Sztuk</dt>
            <dd class="pieces-dd">{{ pieces }}</dd>
          </template>
          <template v-if="result.total !== undefined">
            <dt>Razem</dt>
            <dd class="total">
              {{ zl(result.total) }} netto<span v-if="tax" class="gross">
                + VAT {{ tax.percent }} ({{ zl(tax.amount) }}) = {{ zl(result.totalGross!) }} brutto</span>
            </dd>
          </template>
        </dl>

        <div v-if="result.orderOption" class="option">
          <p class="option-main">
            <template v-if="availableNow > 0 && missing > 0">
              Brakujące {{ qty(missing) }} możemy zamówić — całość do wysłania
              {{ datePl(result.orderOption.expectedDate) }}
            </template>
            <template v-else-if="missing > 0">
              {{ qty(missing) }} możemy zamówić — całość do wysłania
              {{ datePl(result.orderOption.expectedDate) }}
            </template>
            <template v-else>
              Możemy zamówić ten produkt — wysyłka {{ datePl(result.orderOption.expectedDate) }}
            </template>
          </p>
          <p class="option-source">
            {{
              result.orderOption.source === "planned_restock"
                ? "Z dostawy, która jest już w drodze do magazynu."
                : "Z nowego zamówienia u dostawcy."
            }}
            <template v-if="result.deliveryDate">
              Dostawa ok. {{ datePl(result.deliveryDate) }}.
            </template>
          </p>
        </div>
        <p v-else class="no-option">
          <template v-if="result.product.restock">
            Najbliższa dostawa: do wysłania od {{ datePl(result.product.restock.date) }}.
          </template>
          <template v-else>Brakującej ilości nie możemy teraz zamówić.</template>
        </p>
      </template>

      <div v-if="result.alternatives?.length" class="alternatives">
        <p class="sub">
          Zamienniki dostępne od ręki<template v-if="requested !== undefined">
            w całej ilości</template>:
        </p>
        <component :is="result.needsDevice ? 'details' : 'div'" class="collapsible">
          <summary v-if="result.needsDevice">pokaż wszystkie ({{ result.alternatives.length }})</summary>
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
