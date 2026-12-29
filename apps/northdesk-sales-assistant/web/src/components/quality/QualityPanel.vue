<script setup lang="ts">
import { say } from "language";
import { onActivated, ref, watch } from "vue";
import { attempt, loadQuality, quality, refreshAgreement } from "../../quality.ts";
import QualityAgreement from "./QualityAgreement.vue";
import QualityConversations from "./QualityConversations.vue";
import QualityRules from "./QualityRules.vue";

const area = ref<"conversations" | "rules" | "agreement">("conversations");

const GUIDE_KEY = "quality-guide-hidden";
function readGuideHidden(): boolean {
  try {
    return localStorage.getItem(GUIDE_KEY) === "1";
  } catch {
    return false;
  }
}
const guideHidden = ref(readGuideHidden());
function setGuideHidden(hidden: boolean) {
  guideHidden.value = hidden;
  try {
    localStorage.setItem(GUIDE_KEY, hidden ? "1" : "0");
  } catch {
    // Private windows refuse storage; the guide then simply shows again next time.
  }
}

const AREA_HINTS = {
  conversations:
    say("Wybierz rozmowę, uruchom sędziego i przy każdej zasadzie zaznacz, czy się z nim zgadzasz.", "Pick a conversation, run the judge, then say whether you agree with it rule by rule."),
  rules:
    say("Złota zasada to jedno zachowanie, które sprawdza sędzia. Tutaj je przeczytasz; otwórz zasadę, aby zmienić jej treść lub przykłady.", "A golden rule is one behaviour the judge checks. Read them here; open one to change its wording or examples."),
  agreement:
    say("Jak często sędzia odpowiada tak samo jak etykiety: na przykładowych rozmowach w kolejnych przebiegach, wobec przebiegu bazowego, i na rozmowach z Twoimi etykietami. Niska zgodność przy zasadzie zwykle oznacza, że jej treść jest niejasna.", "How often the judge reached the same answer as the labels: on the sample conversations per run, against a baseline run, and on the conversations you labelled. Low agreement on a rule usually means its wording is unclear."),
};

onActivated(loadQuality);
watch(area, (current) => {
  if (current === "agreement") attempt(refreshAgreement);
});
</script>

<template>
  <main class="quality">
    <nav class="subtabs" :aria-label="say('Obszary jakości', 'Quality areas')">
      <button :class="{ active: area === 'conversations' }" @click="area = 'conversations'">
        {{ say("Rozmowy", "Conversations") }}
      </button>
      <button :class="{ active: area === 'rules' }" @click="area = 'rules'">
        {{ say("Złote zasady", "Golden rules") }}
        <span v-if="quality.rules.some((rule) => rule.status === 'draft')" class="badge">
          {{ quality.rules.filter((rule) => rule.status === "draft").length }}
        </span>
      </button>
      <button :class="{ active: area === 'agreement' }" @click="area = 'agreement'">
        {{ say("Zgodność sędziego", "Judge agreement") }}
      </button>
    </nav>
    <section v-if="!guideHidden" class="panel guide" :aria-label="say('Jak korzystać z tej karty', 'How to use this tab')">
      <header>
        <h2>{{ say("Jak korzystać z tej karty", "How to use this tab") }}</h2>
        <button type="button" @click="setGuideHidden(true)">{{ say("Ukryj", "Hide") }}</button>
      </header>
      <ol>
        <li>
          <strong>{{ say("Wybierz rozmowę.", "Pick a conversation.") }}</strong> {{ say("Przykładowe są w aplikacji od początku; czaty klientów z asystentem pojawiają się tutaj po zakończeniu.", "Sample ones ship with the app; customers' chats with the sales assistant appear here after they end.") }}
        </li>
        <li>
          <strong>{{ say("Uruchom sędziego.", "Run the judge.") }}</strong> {{ say("Model czyta rozmowę i przy każdej złotej zasadzie odpowiada: dotrzymana, złamana albo nie dotyczy.", "A model reads the conversation and answers, for every golden rule: kept, broken, or did not come up.") }}
        </li>
        <li>
          <strong>{{ say("Sprawdź jego odpowiedzi.", "Check its answers.") }}</strong> {{ say("Wskaż zasadę, aby zobaczyć wypowiedzi, na których opiera się ocena. Jeśli się nie zgadzasz, kliknij własną odpowiedź. Na tej podstawie mierzymy, czy sędziemu można ufać.", "Point at a rule to see the turns its verdict rests on. Where you disagree, click your own answer. Your answers are how we measure whether the judge can be trusted.") }}
        </li>
        <li>
          <strong>{{ say("Popraw zasady.", "Improve the rules.") }}</strong> {{ say("Oznacz rozmowy jako dobre lub złe i poproś o propozycje zasad albo zmień treść zasady, którą sędzia ciągle źle ocenia.", "Mark conversations good or bad and ask for suggested rules, or reword a rule the judge keeps getting wrong.") }}
        </li>
      </ol>
    </section>
    <p class="hint area-hint">
      {{ AREA_HINTS[area] }}
      <button v-if="guideHidden" type="button" class="link" @click="setGuideHidden(false)">
        {{ say("Pokaż wskazówki", "Show the guide") }}
      </button>
    </p>
    <p v-if="quality.error" class="error inline" role="alert">{{ quality.error }}</p>

    <!-- v-show: the selected conversation and unsaved rule edits survive switching areas. -->
    <QualityConversations v-show="area === 'conversations'" />
    <QualityRules v-show="area === 'rules'" />
    <QualityAgreement v-show="area === 'agreement'" />
  </main>
</template>
