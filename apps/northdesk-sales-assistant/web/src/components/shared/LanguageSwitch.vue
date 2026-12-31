<script setup lang="ts">
import { type Language, LANGUAGES, say, spoken } from "language";
import { chooseLanguage } from "language/browser";
import { isUnsaved } from "ui/browser";
import { hasConversation } from "../../conversation.ts";

const NAMES = { pl: "Polski", en: "English" } as const;
const now = spoken();

function choose(language: Language) {
  if (language === now) return;
  // With something typed or waiting the browser asks by itself, and one question is enough.
  if (hasConversation.value && !isUnsaved() && !confirm(say("Zmienić język? Strona wczyta się od nowa i ta rozmowa zniknie.", "Change the language? The page loads again and this conversation will be gone."))) return;
  chooseLanguage(language);
}
</script>

<template>
  <span class="seg" role="group" aria-label="Język / Language">
    <button
      v-for="language in LANGUAGES"
      :key="language"
      type="button"
      :lang="language"
      :aria-label="NAMES[language]"
      :aria-pressed="language === now"
      @click="choose(language)"
    >
      {{ language.toUpperCase() }}
    </button>
  </span>
</template>
