<script setup lang="ts">
import { say } from "language";
import { computed, onMounted, ref, watch } from "vue";
import type { AppConfig, Me } from "../../shared/types.ts";
import { api } from "./api.ts";
import { refreshBackOffice } from "./backOffice.ts";
import BackOfficePanel from "./components/BackOfficePanel.vue";
import ChatPanel from "./components/ChatPanel.vue";
import FlowPanel from "./components/flow/FlowPanel.vue";
import QualityPanel from "./components/quality/QualityPanel.vue";
import ScenariosPanel from "./components/scenarios/ScenariosPanel.vue";
import SignIn from "./components/SignIn.vue";
import TopBar from "./components/TopBar.vue";
import type { View } from "./views.ts";

const me = ref<Me>();
const config = ref<AppConfig>();
const signedIn = computed(() => me.value?.who != null && me.value.who.role !== "guest");
const staff = computed(() => me.value?.who?.role === "admin");
const view = ref<View>("sales");
const error = ref<string>();
const ready = computed(() => me.value && (!signedIn.value || config.value));

function refresh() {
  if (staff.value) void refreshBackOffice();
}

async function load() {
  error.value = undefined;
  try {
    me.value = await api.me();
    if (!signedIn.value) return;
    refresh();
    config.value = await api.config();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause);
  }
}

onMounted(load);
watch(view, (current) => {
  if (current === "backoffice") refresh();
});
</script>

<template>
  <TopBar v-model="view" :me="me" :signed-in="signedIn" :staff="staff" />
  <main v-if="error" class="notice">
    <h2>{{ say("Nie udało się otworzyć panelu", "The panel did not open") }}</h2>
    <p role="alert">{{ error }}</p>
    <button type="button" class="main" @click="load">{{ say("Spróbuj ponownie", "Try again") }}</button>
  </main>
  <main v-else-if="!ready" class="notice"><p class="waits" role="status">{{ say("Wczytuję panel…", "Loading the panel…") }}</p></main>
  <SignIn v-else-if="!signedIn" :me="me!" />
  <template v-else>
    <!-- v-show, not v-if: the conversation and a pending approval must survive tab switches. -->
    <ChatPanel v-show="view === 'sales'" :available="config!.chatAvailable" :active="view === 'sales'" @finished="refresh" />
    <BackOfficePanel v-if="staff" v-show="view === 'backoffice'" />
    <div v-show="view !== 'sales' && view !== 'backoffice'" class="view legacy">
      <KeepAlive>
        <QualityPanel v-if="view === 'quality'" />
        <ScenariosPanel v-else-if="view === 'scenarios'" />
        <FlowPanel v-else-if="view === 'flow'" />
      </KeepAlive>
    </div>
  </template>
</template>
