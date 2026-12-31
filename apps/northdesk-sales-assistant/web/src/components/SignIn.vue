<script setup lang="ts">
import { say } from "language";
import type { Me } from "../../../shared/types.ts";

const props = defineProps<{ me: Me }>();
const login = `${props.me.login}/login?to=${encodeURIComponent(location.href)}`;
</script>

<template>
  <main class="notice">
    <h2>{{ say("Zaloguj się", "Sign in") }}</h2>
    <p>{{ say("Asystent Northdesk na tej stronie jest dla osób z kontem. Bez konta można z nim rozmawiać w hubie.", "The Northdesk assistant on this page is for people with an account. Without one you can talk to it in the hub.") }}</p>
    <a class="as-button" :href="login">{{ say("Przejdź do logowania", "Go to sign-in") }}</a>
  </main>
</template>
