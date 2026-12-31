<script setup lang="ts">
import { say } from "language";
import { computed } from "vue";
import type { CompatibilityResult } from "../../../../shared/types.ts";
import { deviceWords } from "./deviceWords.ts";
import ProductRows from "./ProductRows.vue";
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
  matched: say("pasuje", "fits"),
  suggested: say("do sprawdzenia", "to check"),
  device_unknown: say("nieznany model", "unknown model"),
  no_product: say("brak w ofercie", "not in the offer"),
} as const;
</script>

<template>
  <ResultCard
    :tone="result.status === 'matched' ? 'ok' : result.status === 'no_product' ? 'neutral' : 'warn'"
    :title="words.title"
    :label="LABELS[result.status]"
  >
    <template v-if="hasProducts">
      <p v-if="suggested" class="issue">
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
      <ProductRows :items="result.products.map((item) => ({ item }))" />
      <p v-if="notCarried.length > 0" class="quiet">{{ say(`Nie prowadzimy: ${notCarried.join(", ")}`, `We do not carry: ${codeNames(notCarried)}`) }}</p>
    </template>

    <template v-else-if="result.status === 'device_unknown'">
      <p class="lead">
        {{ say("Nie rozpoznajemy tego modelu", "We do not recognise this model") }}<template v-if="result.device"> ({{ result.device }})</template>.
        {{ say("Proszę podać", "Please give us") }} {{ result.deviceKind === "printer" ? say("kod z etykiety obecnego wkładu", "the code on the label of your cartridge") : words.askCode }}.
      </p>
      <p v-if="notCarried.length > 0" class="quiet">{{ say(`Nie prowadzimy: ${notCarried.join(", ")}`, `We do not carry: ${codeNames(notCarried)}`) }}</p>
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
.lead { overflow-wrap: anywhere; }
</style>
