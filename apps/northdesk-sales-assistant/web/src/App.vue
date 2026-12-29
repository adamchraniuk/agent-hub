<script setup lang="ts">
import { LANGUAGES, say, spoken } from "language";
import { chooseLanguage } from "language/browser";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { AppConfig, Me } from "../../shared/types.ts";
import { api } from "./api.ts";
import { backOfficeBadge, refreshBackOffice } from "./backOffice.ts";
import BackOfficePanel from "./components/BackOfficePanel.vue";
import ChatPanel from "./components/ChatPanel.vue";
import FlowPanel from "./components/flow/FlowPanel.vue";
import QualityPanel from "./components/quality/QualityPanel.vue";
import ScenariosPanel from "./components/scenarios/ScenariosPanel.vue";
import SignIn from "./components/SignIn.vue";

const me = ref<Me>();
const signedIn = computed(() => me.value?.who != null && me.value.who.role !== "guest");
const staff = computed(() => me.value?.who?.role === "admin");
const config = ref<AppConfig>();
const view = ref<"sales" | "backoffice" | "quality" | "scenarios" | "flow">("sales");
const topbar = ref<HTMLElement>();
const error = ref<string>();

async function guard(action: () => Promise<void>) {
  error.value = undefined;
  try {
    await action();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause);
  }
}

function refreshBackOfficeQuietly() {
  if (!staff.value) return;
  void refreshBackOffice().catch(() => undefined);
}

onMounted(() =>
  guard(async () => {
    me.value = await api.me();
    if (!signedIn.value) return;
    const loads = await Promise.allSettled([
      api.config().then((loaded) => {
        config.value = loaded;
      }),
      staff.value ? refreshBackOffice() : undefined,
    ]);
    const failed = loads.find((load) => load.status === "rejected");
    if (failed) throw failed.reason;
  }),
);
watch(view, (current) => {
  if (current === "backoffice") refreshBackOfficeQuietly();
});

const topbarSize = new ResizeObserver(([entry]) => {
  const height = entry?.target.getBoundingClientRect().height;
  if (height) document.documentElement.style.setProperty("--topbar-height", `${height}px`);
});
onMounted(() => {
  if (topbar.value) topbarSize.observe(topbar.value);
});
onUnmounted(() => topbarSize.disconnect());
</script>

<template>
  <header ref="topbar" class="topbar app-topbar">
    <h1 class="brand"><span class="brand-mark" aria-hidden="true">N</span>Northdesk</h1>
    <nav v-if="staff" :aria-label="say('Sekcje', 'Sections')">
      <button
        :class="{ active: view === 'sales' }"
        :aria-current="view === 'sales' ? 'page' : undefined"
        @click="view = 'sales'"
      >
        {{ say("Asystent zamówień", "Order assistant") }}
      </button>
      <button
        :class="{ active: view === 'backoffice' }"
        :aria-current="view === 'backoffice' ? 'page' : undefined"
        @click="view = 'backoffice'"
      >
        {{ say("Zaplecze", "Back office") }}
        <span v-if="backOfficeBadge > 0" class="badge" :aria-label="say(`otwarte: ${backOfficeBadge}`, `${backOfficeBadge} open`)">
          {{ backOfficeBadge }}
        </span>
      </button>
      <button
        :class="{ active: view === 'quality' }"
        :aria-current="view === 'quality' ? 'page' : undefined"
        @click="view = 'quality'"
      >
        {{ say("Jakość", "Quality") }}
      </button>
      <button
        :class="{ active: view === 'scenarios' }"
        :aria-current="view === 'scenarios' ? 'page' : undefined"
        @click="view = 'scenarios'"
      >
        {{ say("Scenariusze", "Scenarios") }}
      </button>
      <button
        :class="{ active: view === 'flow' }"
        :aria-current="view === 'flow' ? 'page' : undefined"
        @click="view = 'flow'"
      >
        {{ say("Przepływ", "Flow") }}
      </button>
    </nav>
    <div class="account">
      <div class="languages" role="group" :aria-label="say('Język', 'Language')">
        <button
          v-for="language in LANGUAGES"
          :key="language"
          type="button"
          :class="{ active: language === spoken() }"
          :aria-pressed="language === spoken()"
          :aria-label="language === 'pl' ? 'Polski' : 'English'"
          :lang="language"
          @click="chooseLanguage(language)"
        >
          {{ language.toUpperCase() }}
        </button>
      </div>
      <a v-if="me && signedIn" :href="`${me.login}/login`">{{ me.who?.name }}</a>
    </div>
  </header>

  <p v-if="error && (view !== 'sales' || !signedIn)" class="error" role="alert">{{ error }}</p>

  <!-- v-show, not v-if: the conversation and a pending approval must survive tab switches. -->
  <SignIn v-if="me && !signedIn" :me="me" />
  <main v-if="signedIn" v-show="view === 'sales'" class="sales-chat">
    <ChatPanel
      :available="config?.chatAvailable ?? false"
      :active="view === 'sales'"
      @finished="refreshBackOfficeQuietly"
    />
  </main>
  <KeepAlive>
    <QualityPanel v-if="view === 'quality'" />
  </KeepAlive>
  <KeepAlive>
    <ScenariosPanel v-if="view === 'scenarios'" />
  </KeepAlive>
  <KeepAlive>
    <FlowPanel v-if="view === 'flow'" />
  </KeepAlive>
  <BackOfficePanel v-if="view === 'backoffice'" />
</template>

<style scoped>
.app-topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  gap: 0.5rem 1.25rem;
}

.brand {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 1.05rem;
  letter-spacing: 0.01em;
}

.brand-mark {
  display: inline-grid;
  place-items: center;
  width: 1.7rem;
  height: 1.7rem;
  border-radius: 7px;
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 0.85rem;
  font-weight: 800;
}

.app-topbar nav {
  flex-wrap: wrap;
}

.account {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-left: auto;
}
.languages {
  display: flex;
  gap: 0.2rem;
}
.languages button {
  padding: 0.15rem 0.45rem;
  font-size: 0.8rem;
}
.languages button.active {
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  font-weight: 600;
}

.app-topbar nav button.active {
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  font-weight: 600;
}

@media (max-width: 700px) {
  .app-topbar {
    position: static;
    padding: 0.6rem 0.75rem;
  }

  .app-topbar nav {
    gap: 0.3rem;
  }

  .app-topbar nav button {
    padding: 0.3rem 0.55rem;
    font-size: 0.88rem;
  }
}
</style>
