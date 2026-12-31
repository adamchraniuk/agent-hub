<script setup lang="ts">
import { say, spoken } from "language";
import { computed } from "vue";
import type { AvailabilityResult } from "../../../../shared/types.ts";
import { vat } from "../../format.ts";
import { date, money, otherName, piecesLine, productName, quantity, unitLabel } from "../../localFormat.ts";
import { commonDeviceKind, deviceWords, fitsLabel } from "./deviceWords.ts";
import ProductRows from "./ProductRows.vue";
import ResultCard from "./ResultCard.vue";

const props = defineProps<{ result: AvailabilityResult; query?: string }>();

const STATUS = {
  available: { tone: "ok", label: say("od ręki", "in stock") },
  partial: { tone: "warn", label: say("częściowo od ręki", "partly in stock") },
  out_of_stock: { tone: "bad", label: say("brak na stanie", "out of stock") },
  ambiguous: { tone: "neutral", label: say("kilka pasujących", "several match") },
  not_found: { tone: "neutral", label: say("brak w ofercie", "not in the offer") },
} as const;

const hasVariants = computed(
  () => props.result.status === "not_found" && (props.result.candidates?.length ?? 0) > 0,
);
const status = computed(() =>
  hasVariants.value
    ? { tone: "neutral" as const, label: say("inny wariant", "another variant") }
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
    <p v-if="result.needsDevice" class="issue">
      {{
        say(
          `Aby dobrać ${words.accusative}, prosimy o model ${words.deviceGenitive} albo ${words.askCode}.`,
          `To choose the right ${words.accusative}, we need the model of the ${words.deviceGenitive} or ${words.askCode}.`,
        )
      }}
    </p>
    <template v-if="result.status === 'ambiguous'">
      <p v-if="!result.needsDevice">
        {{ say("O który produkt chodzi?", "Which product do you mean?") }}
        <span v-if="query" class="quiet">{{ say(`Pasuje kilka pozycji do „${query}”.`, `Several items match “${query}”.`) }}</span>
      </p>
      <component :is="result.needsDevice ? 'details' : 'div'">
        <summary v-if="result.needsDevice">{{ say(`pokaż wszystkie (${result.candidates?.length ?? 0})`, `show all (${result.candidates?.length ?? 0})`) }}</summary>
        <ProductRows :items="(result.candidates ?? []).map((item) => ({ item }))" />
      </component>
    </template>

    <template v-else-if="hasVariants">
      <p>{{ say("Nie mamy tego w tym wariancie. Dostępne z tej grupy:", "We do not have this in that variant. Available in this group:") }}</p>
      <component :is="result.needsDevice ? 'details' : 'div'">
        <summary v-if="result.needsDevice">{{ say(`pokaż wszystkie (${result.candidates?.length ?? 0})`, `show all (${result.candidates?.length ?? 0})`) }}</summary>
        <ProductRows :items="(result.candidates ?? []).map((item) => ({ item }))" />
      </component>
    </template>

    <p v-else-if="result.status === 'not_found' || !result.product">
      {{
        query
          ? say(`Brak produktu „${query}” w naszej ofercie.`, `No product “${query}” in our offer.`)
          : say("Brak takiego produktu w naszej ofercie.", "No such product in our offer.")
      }}
    </p>

    <template v-else>
      <div class="product">
        <b>{{ productName(result.product) }}</b>
        <span v-if="spoken() === 'pl' && otherName(result.product)" class="quiet">
          {{ otherName(result.product) }}
        </span>
        <span v-if="result.product.cartridgeCode" class="quiet">{{ say(`kod wkładu: ${result.product.cartridgeCode}`, `cartridge code: ${result.product.cartridgeCode}`) }}</span>
        <span v-if="fitsLabel(result.product)" class="quiet">{{ fitsLabel(result.product) }}</span>
        <span class="quiet">
          {{ money(result.product.unitPrice) }} {{ say("netto", "net") }} / {{ unitLabel(result.product) }}
          <template v-if="result.product.unitPriceGross !== undefined">
            {{ say(`· ok. ${money(result.product.unitPriceGross)} brutto`, `· about ${money(result.product.unitPriceGross)} gross`) }}
          </template>
        </span>
      </div>

      <template v-if="result.status === 'available'">
        <p class="now">
          {{ say(`Dostępne od ręki: ${qty(requested ?? availableNow)}`, `In stock now: ${qty(requested ?? availableNow)}`) }}
        </p>
        <p v-if="pieces">{{ pieces }}</p>
        <p v-if="result.total !== undefined">
          {{ say("Razem", "Total") }} <strong>{{ money(result.total) }} {{ say("netto", "net") }}</strong>
          <template v-if="tax">
            + VAT {{ tax.percent }} ({{ money(tax.amount) }}) = {{ money(result.totalGross!) }} {{ say("brutto", "gross") }}
          </template>
        </p>
        <p v-if="result.shipDate || result.deliveryDate" class="quiet facts-line">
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
            <dd>{{ pieces }}</dd>
          </template>
          <template v-if="result.total !== undefined">
            <dt>{{ say("Razem", "Total") }}</dt>
            <dd>
              {{ money(result.total) }} {{ say("netto", "net") }}<span v-if="tax" class="quiet">
                + VAT {{ tax.percent }} ({{ money(tax.amount) }}) = {{ money(result.totalGross!) }} {{ say("brutto", "gross") }}</span>
            </dd>
          </template>
        </dl>

        <div v-if="result.orderOption" class="option">
          <p class="now">
            <template v-if="availableNow > 0 && missing > 0">
              {{ say(`Brakujące ${qty(missing)} możemy zamówić. Całość do wysłania ${date(result.orderOption.expectedDate)}`, `We can order the missing ${qty(missing)}. All of it ships ${date(result.orderOption.expectedDate)}`) }}
            </template>
            <template v-else-if="missing > 0">
              {{ say(`${qty(missing)} możemy zamówić. Całość do wysłania ${date(result.orderOption.expectedDate)}`, `We can order ${qty(missing)}. All of it ships ${date(result.orderOption.expectedDate)}`) }}
            </template>
            <template v-else>
              {{ say(`Możemy zamówić ten produkt, wysyłka ${date(result.orderOption.expectedDate)}`, `We can order this product. It ships ${date(result.orderOption.expectedDate)}`) }}
            </template>
          </p>
          <p class="quiet">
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
        <p v-else class="quiet">
          <template v-if="result.product.restock">
            {{ say(`Najbliższa dostawa: do wysłania od ${date(result.product.restock.date)}.`, `Next delivery: ships from ${date(result.product.restock.date)}.`) }}
          </template>
          <template v-else>{{ say("Brakującej ilości nie możemy teraz zamówić.", "We cannot order the missing quantity now.") }}</template>
        </p>
      </template>

      <div v-if="result.alternatives?.length" class="alternatives">
        <p>
          {{ requested === undefined ? say("Zamienniki dostępne od ręki:", "Substitutes in stock now:") : say("Zamienniki dostępne od ręki w całej ilości:", "Substitutes in stock now in the full quantity:") }}
        </p>
        <component :is="result.needsDevice ? 'details' : 'div'">
          <summary v-if="result.needsDevice">{{ say(`pokaż wszystkie (${result.alternatives.length})`, `show all (${result.alternatives.length})`) }}</summary>
          <ProductRows :items="result.alternatives.map((item) => ({ item }))" />
        </component>
      </div>
    </template>
  </ResultCard>
</template>

<style scoped>
.product { display: grid; overflow-wrap: anywhere; }
:is(p, dd) { margin: 0; }
.now { font-weight: 600; }
.facts-line { display: flex; flex-wrap: wrap; gap: 0 14px; }
.split { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 16px; margin: 0; font-size: var(--t2); font-variant-numeric: tabular-nums; }
.split dt { color: var(--soft); }
.split dd { font-weight: 600; overflow-wrap: anywhere; }
.split .quiet { font-weight: 400; }
.split .ok { color: var(--ok); }
.split .bad { color: var(--bad); }
.option { padding: 10px 12px; border-radius: var(--r2); background: var(--pick); }
.option .quiet { color: inherit; }
.alternatives { display: grid; gap: 8px; }
</style>
