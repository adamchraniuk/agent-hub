<script setup lang="ts">
import { say } from "language";
import type { Orderer } from "../../salesChat.ts";

defineProps<{ orderer: Orderer }>();
</script>

<template>
  <section class="detail-box" :aria-label="say('Zamawiający', 'Ordered by')">
    <p class="heading">{{ say("Zamawiający", "Ordered by") }}</p>
    <dl v-if="orderer.kind === 'new'">
      <dt>{{ say("Firma", "Company") }}</dt>
      <dd>{{ orderer.company }}</dd>
      <template v-if="orderer.taxId">
        <dt>{{ say("NIP", "Tax id (NIP)") }}</dt>
        <dd>{{ orderer.taxId }}</dd>
      </template>
      <dt>{{ say("Miasto", "City") }}</dt>
      <dd>{{ orderer.city }}</dd>
      <dt>{{ say("Osoba kontaktowa", "Contact person") }}</dt>
      <dd>{{ orderer.contactName }}</dd>
      <dt>E-mail</dt>
      <dd>{{ orderer.email }}</dd>
      <template v-if="orderer.phone">
        <dt>{{ say("Telefon", "Phone") }}</dt>
        <dd>{{ orderer.phone }}</dd>
      </template>
    </dl>
    <dl v-else>
      <template v-if="orderer.customer">
        <dt>{{ say("Firma", "Company") }}</dt>
        <dd>{{ orderer.customer.company }}</dd>
        <dt>{{ say("Miasto", "City") }}</dt>
        <dd>{{ orderer.customer.city }}</dd>
      </template>
      <dt>{{ say("E-mail kontaktowy", "Contact e-mail") }}</dt>
      <dd>{{ orderer.email }}</dd>
    </dl>
    <p v-if="orderer.kind === 'new'" class="new-account">
      {{ say("Razem z tym zamówieniem założymy konto klienta dla Państwa firmy.", "With this order we will make a customer account for your company.") }}
      <template v-if="!orderer.taxId">{{ say("Bez NIP-u wystawimy paragon zamiast faktury.", "Without a tax id we will issue a receipt, not an invoice.") }}</template>
    </p>
  </section>
</template>

<style scoped>
.new-account {
  margin: 0.45rem 0 0;
  font-size: 0.82rem;
  color: var(--gap-ink);
}
</style>
