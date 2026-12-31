<script setup lang="ts">
import { LANGUAGES, spoken } from "language";
import { chooseLanguage } from "language/browser";

const NAMES = { pl: "Polski", en: "English" } as const;
const now = spoken();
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
      @click="language !== now && chooseLanguage(language)"
    >
      {{ language.toUpperCase() }}
    </button>
  </span>
</template>
