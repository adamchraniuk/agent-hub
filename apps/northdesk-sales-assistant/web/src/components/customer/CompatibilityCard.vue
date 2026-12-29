<script setup lang="ts">
import { say } from "language";
import { computed } from "vue";
import type { CompatibilityResult } from "../../../../shared/types.ts";
import { deviceWords } from "./deviceWords.ts";
import ProductLine from "./ProductLine.vue";
import ResultCard from "./ResultCard.vue";

const props = defineProps<{ result: CompatibilityResult }>();

const codes = computed(() => (props.result.cartridgeCodes ?? []).join(" / "));
const notCarried = computed(() => props.result.notCarried ?? []);
const missingCodes = computed(() =>
  notCarried.value.length > 0 ? notCarried.value : (props.result.cartridgeCodes ?? []),
);
// The API reports rolls of labels with this Polish phrase in place of a code.
const codeNames = (codes: string[]) => codes.map((code) => (code === "etykiety w rolce" ? say(code, "labels on a roll") : code)).join(", ");
const words = computed(() => deviceWords(props.result.deviceKind));
const suggested = computed(() => props.result.status === "suggested");
const hasProducts = computed(
  () =>
    (props.result.status === "matched" || props.result.status === "suggested") &&
    (props.result.products ?? []).length > 0,
);
const LABELS = {
  matched: say("Pasuje", "Fits"),
  suggested: say("Do sprawdzenia", "To check"),
  device_unknown: say("Nieznany model", "Unknown model"),
  no_product: say("Brak w ofercie", "Not in the offer"),
} as const;
</script>

<template>
  <ResultCard
    :tone="result.status === 'matched' ? 'ok' : result.status === 'device_unknown' ? 'warn' : 'neutral'"
    :title="words.title"
    :label="LABELS[result.status]"
    class="compatibility"
    :class="{ suggested }"
  >
    <template v-if="hasProducts">
      <p v-if="suggested" class="hint" role="note">
        {{
          say(
            `Podpowiedź — prosimy sprawdzić ${words.check}${codes ? ` (np. ${result.cartridgeCodes[0]})` : ""} przed zamówieniem.`,
            `This is a hint. Please check ${words.check}${codes ? ` (for example ${result.cartridgeCodes[0]})` : ""} before you order.`,
          )
        }}
      </p>
      <p class="lead">
        <template v-if="suggested">
          {{ say(`Ten model zwykle używa ${words.genitive}`, `This model usually takes the ${words.genitive}`) }} <strong>{{ codes }}</strong>{{ say(" — do sprawdzenia:", ", to check:") }}
        </template>
        <template v-else-if="result.device">
          {{ say("Do urządzenia", "For") }} <strong>{{ result.device }}</strong>
          {{ say(`${words.plural ? "pasują" : "pasuje"} ${words.nominative}`, `the right ${words.nominative} ${words.plural ? "are" : "is"}`) }} <strong>{{ codes }}</strong>:
        </template>
        <template v-else>{{ say("Pasujące produkty —", "Products that fit:") }} <strong>{{ codes }}</strong>{{ say(":", "") }}</template>
      </p>
      <ul class="list">
        <li v-for="item in result.products" :key="item.sku">
          <ProductLine :item="item" />
        </li>
      </ul>
      <p v-if="notCarried.length > 0" class="not-carried">{{ say(`Nie prowadzimy: ${notCarried.join(", ")}`, `We do not carry: ${codeNames(notCarried)}`) }}</p>
    </template>

    <template v-else-if="result.status === 'device_unknown'">
      <p class="lead">
        {{ say("Nie rozpoznajemy tego modelu", "We do not recognise this model") }}<template v-if="result.device"> ({{ result.device }})</template>.
        {{ say("Proszę podać", "Please give us") }} {{ result.deviceKind === "printer" ? say("kod z etykiety obecnego wkładu", "the code on the label of your cartridge") : words.askCode }}.
      </p>
      <p v-if="notCarried.length > 0" class="not-carried">{{ say(`Nie prowadzimy: ${notCarried.join(", ")}`, `We do not carry: ${codeNames(notCarried)}`) }}</p>
    </template>

    <p v-else class="lead">
      <template v-if="missingCodes.length > 1">
        {{ say(words.missingMany, `We do not carry ${words.missingMany}`) }} <strong>{{ codeNames(missingCodes) }}</strong>{{ say(" nie mamy w ofercie.", ".") }}
      </template>
      <template v-else-if="missingCodes.length === 1">
        {{ say(words.missingOne, `We do not carry ${words.missingOne}`) }} <strong>{{ codeNames(missingCodes) }}</strong>{{ say(" nie mamy w ofercie.", ".") }}
      </template>
      <template v-else>{{ say("Tego produktu nie mamy w ofercie.", "We do not have this product.") }}</template>
    </p>
  </ResultCard>
</template>

<style scoped>
.compatibility.suggested {
  border-style: dashed;
  border-color: color-mix(in srgb, var(--muted) 55%, var(--line));
  background: color-mix(in srgb, var(--surface) 55%, var(--bg));
  box-shadow: none;
}

.compatibility.suggested .list {
  opacity: 0.88;
}

.not-carried {
  margin: 0.5rem 0 0;
  padding-top: 0.45rem;
  border-top: 1px solid var(--line);
  font-size: 0.84rem;
  color: var(--muted);
}

.hint {
  margin: 0 0 0.55rem;
  padding: 0.45rem 0.65rem;
  border-radius: 8px;
  border: 1px dashed color-mix(in srgb, var(--gap-ink) 45%, transparent);
  background: var(--gap);
  color: var(--gap-ink);
  font-weight: 600;
  font-size: 0.86rem;
}

.lead {
  margin: 0;
  overflow-wrap: anywhere;
}

.list {
  list-style: none;
  margin: 0.45rem 0 0;
  padding: 0;
}

.list li {
  padding: 0.5rem 0;
  border-top: 1px solid var(--line);
}

.list li:last-child {
  padding-bottom: 0;
}
</style>
