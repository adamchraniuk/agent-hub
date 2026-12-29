<script setup lang="ts">
import type { Orderer } from "../../salesChat.ts";

defineProps<{ orderer: Orderer }>();
</script>

<template>
  <section class="detail-box" aria-label="Zamawiający">
    <p class="heading">Zamawiający</p>
    <dl v-if="orderer.kind === 'new'">
      <dt>Firma</dt>
      <dd>{{ orderer.company }}</dd>
      <template v-if="orderer.taxId">
        <dt>NIP</dt>
        <dd>{{ orderer.taxId }}</dd>
      </template>
      <dt>Miasto</dt>
      <dd>{{ orderer.city }}</dd>
      <dt>Osoba kontaktowa</dt>
      <dd>{{ orderer.contactName }}</dd>
      <dt>E-mail</dt>
      <dd>{{ orderer.email }}</dd>
      <template v-if="orderer.phone">
        <dt>Telefon</dt>
        <dd>{{ orderer.phone }}</dd>
      </template>
    </dl>
    <dl v-else>
      <template v-if="orderer.customer">
        <dt>Firma</dt>
        <dd>{{ orderer.customer.company }}</dd>
        <dt>Miasto</dt>
        <dd>{{ orderer.customer.city }}</dd>
      </template>
      <dt>E-mail kontaktowy</dt>
      <dd>{{ orderer.email }}</dd>
    </dl>
    <p v-if="orderer.kind === 'new'" class="new-account">
      Razem z tym zamówieniem założymy konto klienta dla Państwa firmy.
      <template v-if="!orderer.taxId">Bez NIP-u wystawimy paragon zamiast faktury.</template>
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
