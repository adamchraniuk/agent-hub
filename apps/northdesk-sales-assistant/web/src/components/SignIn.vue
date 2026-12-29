<script setup lang="ts">
import { computed } from "vue";
import type { Me } from "../../../shared/types.ts";

const props = defineProps<{ me: Me }>();
const login = computed(() => `${props.me.login}/login?to=${encodeURIComponent(location.href)}`);
</script>

<template>
  <main class="sign-in">
    <h2>Zaloguj się</h2>
    <p>Asystent Northdesk na tej stronie jest dla osób z kontem. Bez konta można z nim rozmawiać w hubie.</p>
    <a :href="login">Przejdź do logowania</a>
  </main>
</template>

<style scoped>
.sign-in {
  max-width: 28rem;
  margin: 4rem auto;
  padding: 0 1rem;
}
</style>
