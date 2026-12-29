<script setup lang="ts">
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
const words = computed(() => deviceWords(props.result.deviceKind));
const suggested = computed(() => props.result.status === "suggested");
const hasProducts = computed(
  () =>
    (props.result.status === "matched" || props.result.status === "suggested") &&
    (props.result.products ?? []).length > 0,
);
const LABELS = {
  matched: "Pasuje",
  suggested: "Do sprawdzenia",
  device_unknown: "Nieznany model",
  no_product: "Brak w ofercie",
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
        Podpowiedź — prosimy sprawdzić {{ words.check }}<template v-if="codes">
          (np. {{ result.cartridgeCodes[0] }})</template> przed zamówieniem.
      </p>
      <p class="lead">
        <template v-if="suggested">
          Ten model zwykle używa {{ words.genitive }} <strong>{{ codes }}</strong> — do sprawdzenia:
        </template>
        <template v-else-if="result.device">
          Do urządzenia <strong>{{ result.device }}</strong> {{ words.plural ? "pasują" : "pasuje" }}
          {{ words.nominative }} <strong>{{ codes }}</strong>:
        </template>
        <template v-else>Pasujące produkty — <strong>{{ codes }}</strong>:</template>
      </p>
      <ul class="list">
        <li v-for="item in result.products" :key="item.sku">
          <ProductLine :item="item" />
        </li>
      </ul>
      <p v-if="notCarried.length > 0" class="not-carried">Nie prowadzimy: {{ notCarried.join(", ") }}</p>
    </template>

    <template v-else-if="result.status === 'device_unknown'">
      <p class="lead">
        Nie rozpoznajemy tego modelu<template v-if="result.device"> („{{ result.device }}”)</template>.
        Proszę podać {{ result.deviceKind === "printer" ? "kod z etykiety obecnego wkładu" : words.askCode }}.
      </p>
      <p v-if="notCarried.length > 0" class="not-carried">Nie prowadzimy: {{ notCarried.join(", ") }}</p>
    </template>

    <p v-else class="lead">
      <template v-if="missingCodes.length > 1">
        {{ words.missingMany }} <strong>{{ missingCodes.join(", ") }}</strong> nie mamy w ofercie.
      </template>
      <template v-else-if="missingCodes.length === 1">
        {{ words.missingOne }} <strong>{{ missingCodes[0] }}</strong> nie mamy w ofercie.
      </template>
      <template v-else>Tego produktu nie mamy w ofercie.</template>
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
