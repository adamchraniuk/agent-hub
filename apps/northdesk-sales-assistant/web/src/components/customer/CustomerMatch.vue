<script setup lang="ts">
import { say } from "language";
import type { AgentTools } from "../../../../shared/types.ts";

defineProps<{ result: AgentTools["identifyCustomer"]["output"] }>();
</script>

<template>
  <div class="customer-match" :class="result.status">
    <template v-if="(result.status === 'verified' || result.status === 'identified') && result.customer">
      <span class="icon" aria-hidden="true">{{ result.status === "verified" ? "✓" : "•" }}</span>
      <span>
        {{ say("Rozpoznano konto:", "Account found:") }} <strong>{{ result.customer.company }}</strong>, {{ result.customer.city }}
      </span>
      <span v-if="result.status === 'verified'" class="verified-badge">{{ say("zweryfikowano", "verified") }}</span>
    </template>

    <div v-else-if="result.status === 'ambiguous'" class="ambiguous">
      <span>{{ say("Pasuje kilka kont — o które chodzi?", "Several accounts match. Which one is it?") }}</span>
      <ul>
        <li v-for="candidate in result.candidates ?? []" :key="candidate.id">
          <strong>{{ candidate.company }}</strong>, {{ candidate.city }}
        </li>
      </ul>
    </div>

    <span v-else>{{ say("Nie znaleziono konta o podanych danych.", "No account found with these details.") }}</span>
  </div>
</template>

<style scoped>
.customer-match {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem 0.5rem;
  font-size: 0.88rem;
  color: var(--muted);
  padding: 0.35rem 0.1rem;
}

.customer-match strong {
  color: var(--ink);
}

.icon {
  display: inline-grid;
  place-items: center;
  width: 1.2rem;
  height: 1.2rem;
  border-radius: 50%;
  font-size: 0.75rem;
  font-weight: 700;
  background: var(--line);
  color: var(--ink);
}

.customer-match.verified .icon {
  background: var(--accent);
  color: var(--accent-ink);
}

.verified-badge {
  border: 1px solid var(--accent);
  color: var(--accent);
  border-radius: 999px;
  padding: 0 0.5rem;
  font-size: 0.74rem;
  font-weight: 700;
}

.ambiguous ul {
  margin: 0.3rem 0 0;
  padding-left: 1.1rem;
}

.ambiguous {
  display: grid;
}
</style>
