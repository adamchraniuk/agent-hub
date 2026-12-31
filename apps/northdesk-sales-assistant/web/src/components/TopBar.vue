<script setup lang="ts">
import { say } from "language";
import { nextTick, useTemplateRef, watch } from "vue";
import type { Me } from "../../../shared/types.ts";
import { backOfficeBadge } from "../backOffice.ts";
import { VIEWS, type View } from "../views.ts";
import Icon from "./shared/Icon.vue";
import LanguageSwitch from "./shared/LanguageSwitch.vue";
import Menu from "./shared/Menu.vue";
import ModeSwitch from "./shared/ModeSwitch.vue";

const props = defineProps<{ me?: Me; signedIn: boolean; staff: boolean }>();
const view = defineModel<View>({ required: true });
const tabs = useTemplateRef("tabs");
const account = () => `${props.me!.login}/login?to=${encodeURIComponent(location.href)}`;

watch(view, async () => {
  await nextTick();
  tabs.value?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
});
</script>

<template>
  <header class="top">
    <h1>Northdesk</h1>
    <nav v-if="staff" ref="tabs" class="tabs" :aria-label="say('Sekcje', 'Sections')">
      <button v-for="{ id, name } in VIEWS" :key="id" type="button" :aria-current="view === id ? 'page' : undefined" @click="view = id">
        {{ name }}
        <span v-if="id === 'backoffice' && backOfficeBadge > 0" class="tag warn" :aria-label="say(`otwarte: ${backOfficeBadge}`, `${backOfficeBadge} open`)">{{ backOfficeBadge }}</span>
      </button>
    </nav>
    <Menu stays class="settings">
      <template #label><Icon name="account" />{{ signedIn ? say("Konto", "Account") : say("Ustawienia", "Settings") }}</template>
      <template v-if="me && signedIn">
        <p>{{ me.who?.name }}</p>
        <a :href="account()">{{ say("Konto i wylogowanie", "Account and sign out") }}</a>
      </template>
      <div><small>{{ say("Wygląd", "Look") }}</small><ModeSwitch /></div>
      <div><small>{{ say("Język", "Language") }}</small><LanguageSwitch /></div>
    </Menu>
  </header>
</template>

<style scoped>
.top { flex: none; display: flex; align-items: center; gap: 0 14px; min-height: 53px; padding: 0 16px; background: var(--side); border-bottom: 1px solid var(--line); }
h1 { font-size: var(--t3); }
.tabs { flex: 1; align-self: end; margin-bottom: -1px; border: 0; padding: 0; }
.tabs > button { min-height: 52px; }
.tabs .tag { margin-left: 4px; }
.settings { margin-left: auto; }
.settings p { padding: 6px 8px 0; font-weight: 600; overflow-wrap: anywhere; }
.settings a { display: flex; align-items: center; min-height: var(--ctl); padding: 0 8px; border-radius: var(--r1); }
.settings :deep(> div > div) { display: grid; gap: 4px; padding: 8px; }
.settings :deep(.seg button) { border: 1px solid var(--edge); text-align: center; border-radius: 0; }
.settings :deep(.seg button:first-child) { border-radius: var(--r2) 0 0 var(--r2); }
.settings :deep(.seg button:last-child) { border-radius: 0 var(--r2) var(--r2) 0; }
.settings :deep(.seg button[aria-pressed=true]) { background: var(--act); border-color: var(--act); color: var(--on-act); }
@media (max-width: 820px) {
  .top { flex-wrap: wrap; padding: 6px 0 0; }
  .top:not(:has(.tabs)) { padding-bottom: 6px; }
  h1 { flex: 1; padding: 6px 0 6px 16px; }
  .settings { margin-right: 12px; }
  .tabs { order: 1; flex: 1 0 100%; padding: 0 6px; }
  .tabs > button { min-height: 44px; }
}
</style>
