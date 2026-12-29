<script setup lang="ts">
import { say } from "language";
import { computed } from "vue";
import type { Me } from "../../../shared/types.ts";

const props = defineProps<{ me: Me }>();
const login = computed(() => `${props.me.login}/login?to=${encodeURIComponent(location.href)}`);
</script>

<template>
  <main class="sign-in">
    <h2>{{ say("Zaloguj się", "Sign in") }}</h2>
    <p>{{ say("Asystent Northdesk na tej stronie jest dla osób z kontem. Bez konta można z nim rozmawiać w hubie.", "The Northdesk assistant on this page is for people with an account. Without one you can talk to it in the hub.") }}</p>
    <a :href="login">{{ say("Przejdź do logowania", "Go to sign-in") }}</a>
  </main>
</template>

<style scoped>
.sign-in {
  max-width: 28rem;
  margin: 4rem auto;
  padding: 0 1rem;
}
</style>
