<script setup lang="ts">
import { say } from "language";
import type { AgentTools } from "../../../../shared/types.ts";

defineProps<{ result: AgentTools["identifyCustomer"]["output"] }>();
</script>

<template>
  <div class="customer-match">
    <p v-if="(result.status === 'verified' || result.status === 'identified') && result.customer">
      {{ say("Rozpoznano konto:", "Account found:") }} <b>{{ result.customer.company }}</b>, {{ result.customer.city }}
      <span v-if="result.status === 'verified'" class="tag ok">{{ say("zweryfikowano", "verified") }}</span>
    </p>
    <template v-else-if="result.status === 'ambiguous'">
      <p>{{ say("Pasuje kilka kont. O które chodzi?", "Several accounts match. Which one is it?") }}</p>
      <ul>
        <li v-for="candidate in result.candidates ?? []" :key="candidate.id"><b>{{ candidate.company }}</b>, {{ candidate.city }}</li>
      </ul>
    </template>
    <p v-else>{{ say("Nie znaleziono konta o podanych danych.", "No account found with these details.") }}</p>
  </div>
</template>

<style scoped>
.customer-match { color: var(--soft); font-size: var(--t2); }
:is(p, ul) { margin: 0; }
ul { padding-left: 18px; list-style: disc; }
b { color: var(--ink); }
</style>
