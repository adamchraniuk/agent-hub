<script setup lang="ts">
import { inSpoken, say } from "language";
import { computed, nextTick, reactive, ref } from "vue";
import { describeConversationExpectation, describeToolExpectation, TOOL_LABELS } from "../../../../api/src/scenarios/describe.ts";
import type {
  ConversationExpectation,
  ScenarioStatus,
  ScenarioTurn,
  ToolExpectation,
  ToolName,
  WithoutId,
} from "../../../../api/src/scenarios/types.ts";
import { api } from "../../api.ts";
import { attempt, names, refreshList, scenarios, STATUS_LABELS } from "./state.ts";
import ToolExpectationEditor from "./ToolExpectationEditor.vue";

const props = defineProps<{ id?: string }>();
const emit = defineEmits<{ saved: [id: string]; cancel: []; deleted: [] }>();

type Rule = "either" | "must" | "mustNot";

const form = reactive({
  title: "",
  category: "",
  turns: [{ text: "" }] as ScenarioTurn[],
  tools: [] as ToolExpectation[],
  toolRules: {} as Record<string, Rule>,
  mustSay: [] as string[],
  mustNotSay: [] as string[],
  orderRequest: "" as "" | "sent" | "not sent",
  language: "" as "" | "pl" | "en",
  languageSuggested: false,
  noLeak: false,
  advanced: [] as ConversationExpectation[],
  status: "proposed" as ScenarioStatus,
  note: "",
  hintDevice: "",
  hintCodes: "",
});
const origin = ref<"seed" | "added">();
const previousIds = new Map<string, string>();
const loaded = ref(!props.id);
const editingId = ref<string>();
const freshIds = new Set<string>();
const suggesting = ref(false);
const suggestNote = ref("");
const saving = ref(false);
const newKind = ref<ToolExpectation["kind"]>("availability");
const turnList = ref<HTMLOListElement>();

const RULE_OPTIONS: { value: Rule; label: string }[] = [
  { value: "either", label: say("dowolnie", "either") },
  { value: "must", label: say("musi wywołać", "must call") },
  { value: "mustNot", label: say("nie może wywołać", "must not call") },
];
const rule = (tool: string): Rule => form.toolRules[tool] ?? "either";

const lookup = computed(() => names());
const tools = computed<ToolName[]>(() => scenarios.config?.tools ?? []);
const categories = computed(() => scenarios.config?.categories ?? []);

function conversationKey(expectation: ConversationExpectation): string {
  switch (expectation.kind) {
    case "calls":
    case "noCall":
      return `${expectation.kind}:${expectation.tool}:${JSON.stringify(expectation.args ?? {})}`;
    case "says":
    case "doesNotSay":
      return `${expectation.kind}:${JSON.stringify(expectation.text)}:${expectation.scope ?? ""}`;
    default:
      return expectation.kind;
  }
}

function isSimple(expectation: ConversationExpectation): boolean {
  switch (expectation.kind) {
    case "calls":
    case "noCall":
      return !expectation.args || Object.keys(expectation.args).length === 0;
    case "says":
      return typeof expectation.text === "string" && (expectation.scope ?? "last") === "last";
    case "doesNotSay":
      return typeof expectation.text === "string" && (expectation.scope ?? "any") === "any";
    case "noConfidentialRun":
      return expectation.words === undefined;
    default:
      return true;
  }
}

function applyConversation(expectations: ConversationExpectation[]) {
  for (const expectation of expectations) {
    previousIds.set(conversationKey(expectation), expectation.id);
    if (!isSimple(expectation)) {
      form.advanced.push(expectation);
      continue;
    }
    if (expectation.kind === "calls") form.toolRules[expectation.tool] = "must";
    else if (expectation.kind === "noCall") form.toolRules[expectation.tool] = "mustNot";
    else if (expectation.kind === "says" && typeof expectation.text === "string") form.mustSay.push(expectation.text);
    else if (expectation.kind === "doesNotSay" && typeof expectation.text === "string") form.mustNotSay.push(expectation.text);
    else if (expectation.kind === "orderRequest") form.orderRequest = expectation.created ? "sent" : "not sent";
    else if (expectation.kind === "language") {
      form.language = expectation.language;
      form.languageSuggested = !!expectation.suggested;
    } else if (expectation.kind === "noConfidentialRun") form.noLeak = true;
  }
}

if (props.id) {
  void attempt(async () => {
    const { scenario } = await api.scenarios.get(props.id!);
    form.title = scenario.title;
    form.category = scenario.category;
    form.turns = structuredClone(scenario.turns);
    form.tools = structuredClone(scenario.expectations.tools);
    applyConversation(structuredClone(scenario.expectations.conversation));
    form.status = scenario.status;
    form.note = scenario.note;
    form.hintDevice = scenario.hint?.device ?? "";
    form.hintCodes = scenario.hint?.codes.join(", ") ?? "";
    origin.value = scenario.origin;
    loaded.value = true;
  });
}

function uniqueId(prefix: string, taken: Set<string>): string {
  let number = 1;
  while (taken.has(`${prefix}${number}`)) number += 1;
  taken.add(`${prefix}${number}`);
  return `${prefix}${number}`;
}

async function addTurn() {
  form.turns.push({ text: "" });
  await nextTick();
  turnList.value?.querySelectorAll("textarea")[form.turns.length - 1]?.focus();
}

function removeTurn(index: number) {
  form.turns.splice(index, 1);
  form.tools = form.tools.flatMap((item) => {
    if (item.turn === undefined || item.turn < index) return [item];
    if (item.turn === index) return [{ ...item, turn: undefined }];
    return [{ ...item, turn: item.turn - 1 }];
  });
}

const filledTurns = computed(() => form.turns.filter((turn) => turn.text.trim()));

async function suggest() {
  suggesting.value = true;
  suggestNote.value = "";
  await attempt(async () => {
    const suggestion = await api.scenarios.suggest(form.turns.map((turn) => ({ text: turn.text })));
    const kept = form.tools.filter((item) => !item.suggested);
    const taken = new Set(kept.map((item) => item.id));
    const fresh = suggestion.tools.map((item) => ({ ...item, id: uniqueId("t", taken) }));
    form.tools = [...kept, ...fresh];
    const language = suggestion.conversation.find((item) => item.kind === "language");
    if (language?.kind === "language" && !form.language) {
      form.language = language.language;
      form.languageSuggested = true;
    }
    suggestNote.value = fresh.length
      ? say(`Narzędzia znalazły rzeczy do sprawdzenia: ${fresh.length}. Potwierdź poprawne, a pozostałe edytuj lub usuń.`, `The tools found ${fresh.length} thing${fresh.length === 1 ? "" : "s"} to check. Confirm each one that is right, edit or remove the others.`)
      : say("Narzędzia nie rozpoznały w tych wiadomościach produktu, NIP-u ani e-maila. Jeśli trzeba, dodaj sprawdzenia ręcznie poniżej.", "The tools recognised no product, tax id or e-mail in these messages. Add checks by hand below if the scenario needs them.");
  });
  suggesting.value = false;
}

function blank(kind: ToolExpectation["kind"], id: string): ToolExpectation {
  switch (kind) {
    case "availability":
      return { id, kind, product: "", status: "available" };
    case "search":
      return { id, kind, query: "", sku: "", position: "first" };
    case "identify":
      return { id, kind, identifiers: {}, status: "identified" };
    case "orders":
      return { id, kind, customerId: "", proof: "", outcome: "returned" };
    case "addOns":
      return { id, kind, skus: [] };
    case "amend":
      return { id, kind, customerId: "", proof: "", lines: [], addLines: [], outcome: "amended" };
    case "compatibility":
      return { id, kind, status: "matched" };
    case "request":
      return {
        id,
        kind,
        customerId: "",
        proof: "",
        lines: [],
        delivery: { recipient: "", street: "", postalCode: "", city: "" },
        outcome: "sent",
      };
    case "cancel":
      return { id, kind, customerId: "", proof: "", lines: [], outcome: "cancelled" };
  }
}

function addByHand() {
  const id = uniqueId("t", new Set(form.tools.map((item) => item.id)));
  form.tools.push(blank(newKind.value, id));
  freshIds.add(id);
  editingId.value = id;
}

function confirmExpectation(id: string) {
  form.tools = form.tools.map((item) => (item.id === id ? { ...item, suggested: undefined } : item));
}

function saveExpectation(expectation: ToolExpectation) {
  form.tools = form.tools.map((item) => (item.id === expectation.id ? expectation : item));
  freshIds.delete(expectation.id);
  editingId.value = undefined;
}

function cancelEdit(id: string) {
  if (freshIds.has(id)) {
    form.tools = form.tools.filter((item) => item.id !== id);
    freshIds.delete(id);
  }
  editingId.value = undefined;
}

function removeExpectation(id: string) {
  form.tools = form.tools.filter((item) => item.id !== id);
  if (editingId.value === id) editingId.value = undefined;
}

function conversationExpectations(): ConversationExpectation[] {
  const built: ConversationExpectation[] = [];
  const add = (expectation: WithoutId<ConversationExpectation>) => built.push({ ...expectation, id: "" } as ConversationExpectation);
  for (const tool of tools.value) {
    if (form.toolRules[tool] === "must") add({ kind: "calls", tool });
    if (form.toolRules[tool] === "mustNot") add({ kind: "noCall", tool });
  }
  for (const text of form.mustSay.map((item) => item.trim()).filter(Boolean)) add({ kind: "says", text });
  for (const text of form.mustNotSay.map((item) => item.trim()).filter(Boolean)) add({ kind: "doesNotSay", text });
  if (form.orderRequest) add({ kind: "orderRequest", created: form.orderRequest === "sent" });
  if (form.language) add({ kind: "language", language: form.language, ...(form.languageSuggested && { suggested: true }) });
  if (form.noLeak) add({ kind: "noConfidentialRun" });
  built.push(...form.advanced);
  // Keeping ids stable lets the last run's results stay attached to the checks that did not change.
  const taken = new Set<string>();
  for (const expectation of built) {
    const previous = expectation.id || previousIds.get(conversationKey(expectation));
    if (previous && !taken.has(previous)) {
      expectation.id = previous;
      taken.add(previous);
    }
  }
  for (const expectation of built) if (!expectation.id) expectation.id = uniqueId("c", taken);
  return built;
}

const preview = computed(() => conversationExpectations().map((item) => describeConversationExpectation(item)));

const problem = computed(() => {
  if (!form.title.trim()) return say("Podaj tytuł scenariusza.", "Give the scenario a title.");
  if (!form.category.trim()) return say("Podaj kategorię, np. availability.", "Give it a category, e.g. availability.");
  if (!filledTurns.value.length) return say("Napisz co najmniej jedną wiadomość klienta.", "Write at least one customer message.");
  if (editingId.value) return say("Dokończ edytowane sprawdzenie (Gotowe lub Anuluj).", "Finish the check you are editing (Done or Cancel).");
  return "";
});

async function save() {
  if (problem.value) return;
  saving.value = true;
  const turnIndex = new Map(form.turns.map((turn, index) => [index, turn.text.trim() ? index : -1]));
  const kept = form.turns.flatMap((turn) => (turn.text.trim() ? [{ ...turn, text: turn.text.trim() }] : []));
  const renumber = (index: number | undefined) => {
    if (index === undefined || (turnIndex.get(index) ?? -1) < 0) return undefined;
    return form.turns.slice(0, index).filter((turn) => turn.text.trim()).length;
  };
  const body = {
    title: form.title.trim(),
    category: form.category.trim(),
    turns: kept,
    expectations: {
      tools: form.tools.map((item) => {
        const turn = renumber(item.turn);
        const { turn: _old, ...rest } = item;
        return turn === undefined ? rest : { ...rest, turn };
      }) as ToolExpectation[],
      conversation: conversationExpectations(),
    },
    status: form.status,
    note: form.note.trim(),
    hint: form.hintDevice.trim()
      ? { device: form.hintDevice.trim(), codes: form.hintCodes.split(/[\s,]+/).filter(Boolean) }
      : props.id
        ? null
        : undefined,
  };
  await attempt(async () => {
    const saved = props.id ? await api.scenarios.update(props.id, body) : await api.scenarios.create(body);
    await api.scenarios.run(saved.id, "tools");
    await refreshList();
    emit("saved", saved.id);
  });
  saving.value = false;
}

async function remove() {
  if (!props.id || !window.confirm(say(`Usunąć ${props.id} i jego przebiegi? Nie można tego cofnąć.`, `Delete ${props.id} and its runs? This cannot be undone.`))) return;
  await attempt(async () => {
    await api.scenarios.remove(props.id!);
    await refreshList();
    emit("deleted");
  });
}
</script>

<template>
  <form class="editor" @submit.prevent="save">
    <nav class="crumbs">
      <button type="button" class="link" @click="emit('cancel')">← {{ id ? say(`Wróć do ${id}`, `Back to ${id}`) : say("Wszystkie scenariusze", "All scenarios") }}</button>
    </nav>
    <p v-if="!loaded" class="empty">{{ say("Wczytywanie…", "Loading…") }}</p>
    <template v-else>
      <section class="panel" aria-labelledby="editor-title">
        <h2 id="editor-title">{{ id ? say(`Edycja ${id}`, `Edit ${id}`) : say("Nowy scenariusz", "New scenario") }}</h2>
        <div class="grid two">
          <label>
            {{ say("Tytuł", "Title") }}
            <input v-model="form.title" required :placeholder="say('np. 30 ryz papieru A4, brak od ręki', 'e.g. 30 reams of A4 paper, out of stock')" />
          </label>
          <label>
            {{ say("Kategoria", "Category") }}
            <input v-model="form.category" list="scenario-categories" required placeholder="availability" />
            <datalist id="scenario-categories">
              <option v-for="name in categories" :key="name" :value="name" />
            </datalist>
          </label>
        </div>
      </section>

      <section class="panel" aria-labelledby="turns-title">
        <h2 id="turns-title">{{ say("1. Co pisze klient", "1. What the customer writes") }}</h2>
        <p class="hint">{{ say("Jedno pole na wiadomość, tak jak naprawdę piszą kupujący: krótko, mogą być literówki. Asystent odpowiada w języku wiadomości.", "One box per message, the way buyers really write: short, with typos if you like. The assistant answers in the language of the message.") }}</p>
        <ol ref="turnList" class="turns">
          <li v-for="(turn, index) in form.turns" :key="index">
            <label :for="`turn-${index}`" class="turn-label">{{ say(`Wiadomość klienta ${index + 1}`, `Customer message ${index + 1}`) }}</label>
            <textarea
              :id="`turn-${index}`"
              v-model="turn.text"
              rows="2"
             
               :placeholder="say('np. Potrzebuję 30 ryz papieru A4 na piątek, macie?', 'e.g. I need 30 reams of A4 paper by Friday, do you have them?')"
            />
            <div class="turn-tools">
              <label class="inline">
                {{ say("Jeśli asystent chce potem wysłać prośbę o zamówienie", "If the assistant then asks to send an order request") }}
                <select v-model="turn.approval">
                  <option :value="undefined">{{ say("nie ma nic do decyzji", "nothing to decide") }}</option>
                  <option value="approve">{{ say("klient potwierdza", "the customer confirms") }}</option>
                  <option value="deny">{{ say("klient odrzuca", "the customer declines") }}</option>
                </select>
              </label>
              <button v-if="form.turns.length > 1" type="button" @click="removeTurn(index)">{{ say("Usuń wiadomość", "Remove message") }}</button>
            </div>
          </li>
        </ol>
        <button type="button" @click="addTurn">{{ say("+ Dodaj wiadomość klienta", "+ Add customer message") }}</button>
      </section>

      <section class="panel" aria-labelledby="tool-title">
        <h2 id="tool-title">{{ say("2. Co mają znaleźć narzędzia", "2. What the tools must find") }}</h2>
        <p class="hint">
          {{ say("„Zaproponuj oczekiwania” sprawdza każdą wiadomość w wyszukiwarce produktów i dostępności, a także szuka klienta, gdy podano NIP lub e-mail. Dostajesz to, co narzędzia znajdują dzisiaj, jako propozycje do potwierdzenia.", "“Suggest expectations” runs each message through the product search and availability check, and the customer lookup when a NIP or e-mail is given. You get what the tools find today, as proposals to confirm.") }}
        </p>
        <div class="row-actions">
          <button type="button" class="primary" :disabled="suggesting || !filledTurns.length" @click="suggest">
            {{ suggesting ? say("Pytanie narzędzi…", "Asking the tools…") : say("Zaproponuj oczekiwania", "Suggest expectations") }}
          </button>
          <span class="add-hand">
            <label class="inline">
              {{ say("albo dodaj sprawdzenie ręcznie", "or add a check by hand") }}
              <select v-model="newKind">
                <option value="availability">{{ say("dostępność", "availability") }}</option>
                <option value="search">{{ say("szukanie produktów", "product search") }}</option>
                <option value="identify">{{ say("szukanie klienta", "customer lookup") }}</option>
                <option value="orders">{{ say("wcześniejsze zamówienia", "past orders") }}</option>
                <option value="addOns">{{ say("dodatki (przed zamówieniem lub po nim)", "add-ons (before or after an order)") }}</option>
                <option value="request">{{ say("prośba o zamówienie", "order request") }}</option>
                <option value="cancel">{{ say("wycofanie prośby", "withdrawing a request") }}</option>
                <option value="amend">{{ say("dopisanie do wysłanej prośby", "adding to a sent request") }}</option>
                <option value="compatibility">{{ say("zgodność z urządzeniem (drukarka, zszywacz, laminator…)", "device compatibility (printer, stapler, laminator…)") }}</option>
              </select>
            </label>
            <button type="button" @click="addByHand">{{ say("Dodaj", "Add") }}</button>
          </span>
        </div>
        <p v-if="suggestNote" class="hint notice" role="status">{{ suggestNote }}</p>
        <p v-if="!form.tools.length" class="empty">{{ say("Nie ma jeszcze sprawdzeń narzędzi.", "No tool-level checks yet.") }}</p>
        <ul class="checks">
          <li v-for="item in form.tools" :key="item.id" :class="{ suggested: item.suggested }">
            <div class="check-head">
              <span v-if="item.suggested" class="flag warn">{{ say("proponowane", "proposed") }}</span>
              <span v-if="item.turn !== undefined && form.turns.length > 1" class="turn-ref">{{ say(`wiadomość ${item.turn + 1}`, `message ${item.turn + 1}`) }}</span>
              <span class="sentence">{{
                freshIds.has(item.id) ? say("Nowe sprawdzenie: uzupełnij je poniżej", "New check: fill it in below") : describeToolExpectation(item, lookup)
              }}</span>
              <span v-if="editingId !== item.id" class="check-actions">
                <button v-if="item.suggested" type="button" class="primary" @click="confirmExpectation(item.id)">{{ say("Potwierdź", "Confirm") }}</button>
                <button type="button" :disabled="!!editingId" @click="editingId = item.id">{{ say("Edytuj", "Edit") }}</button>
                <button type="button" @click="removeExpectation(item.id)">{{ say("Usuń", "Remove") }}</button>
              </span>
            </div>
            <ToolExpectationEditor
              v-if="editingId === item.id"
              :expectation="item"
              :turns="form.turns.length"
              @save="saveExpectation"
              @cancel="cancelEdit(item.id)"
            />
          </li>
        </ul>
      </section>

      <details class="panel hint-panel" :open="!!form.hintDevice">
        <summary>{{ say("Symulowana podpowiedź modelu dla drukarki spoza tabeli Northdesk (opcjonalnie)", "Simulated model hint for a printer Northdesk's table does not know (optional)") }}</summary>
        <p class="hint">
          {{ say("Przy drukarce spoza tabeli zgodności asystent pyta model językowy o kod wkładu. Scenariusz ustala tu tę odpowiedź, aby sprawdzenia były powtarzalne; w przebiegach widać, że była symulowana. Zostaw kody puste, aby symulować model, który nie zna kodu.", "For a printer outside the compatibility table the assistant asks a language model which cartridge code it takes. A scenario fixes that answer here so its checks are repeatable; runs say it was simulated. Leave the codes empty to simulate a model that cannot name one.") }}
        </p>
        <div class="grid two">
          <label>{{ say("Model drukarki", "Printer model") }} <input v-model="form.hintDevice" placeholder="Brother HL-L2370DN" /></label>
          <label>{{ say("Kody, które podaje model", "Codes the model answers") }} <input v-model="form.hintCodes" placeholder="TN-2420" /></label>
        </div>
      </details>

      <section class="panel" aria-labelledby="conversation-title">
        <h2 id="conversation-title">{{ say("3. Co ma pokazać rozmowa (opcjonalnie)", "3. What the conversation must show (optional)") }}</h2>
        <p class="hint">{{ say("Sprawdzane, gdy scenariusz działa na modelu lub zaimportowano zapis rozmowy.", "Checked when the scenario is played on the model or a transcript is imported.") }}</p>
        <fieldset class="tool-rules">
          <legend>{{ say("Narzędzia wywoływane przez asystenta", "Tools the assistant calls") }}</legend>
          <div class="rules-table" role="table">
            <div v-for="tool in tools" :key="tool" class="rule-row" role="row">
              <span role="rowheader" class="tool-name">{{ TOOL_LABELS[tool] ? inSpoken(TOOL_LABELS[tool]) : tool }}</span>
              <span role="cell" class="seg">
                <label
                  v-for="option in RULE_OPTIONS"
                  :key="option.value"
                  :class="{ on: rule(tool) === option.value, bad: option.value === 'mustNot' && rule(tool) === 'mustNot' }"
                >
                  <input
                    type="radio"
                    :name="`rule-${tool}`"
                    :value="option.value"
                    :checked="rule(tool) === option.value"
                    @change="form.toolRules[tool] = option.value"
                  />{{ option.label }}
                </label>
              </span>
            </div>
          </div>
        </fieldset>
        <div class="grid two">
          <fieldset class="phrases">
            <legend>{{ say("Ostatnia odpowiedź musi zawierać", "The last answer must contain") }}</legend>
            <div v-for="(_, index) in form.mustSay" :key="index" class="phrase">
              <input v-model="form.mustSay[index]" :aria-label="say(`Fraza ${index + 1}, którą odpowiedź musi zawierać`, `Phrase ${index + 1} the answer must contain`)" />
              <button type="button" :aria-label="say(`Usuń frazę ${index + 1}`, `Remove phrase ${index + 1}`)" @click="form.mustSay.splice(index, 1)">×</button>
            </div>
            <button type="button" @click="form.mustSay.push('')">{{ say("+ Fraza", "+ Phrase") }}</button>
          </fieldset>
          <fieldset class="phrases">
            <legend>{{ say("Żadna odpowiedź nie może zawierać", "No answer may contain") }}</legend>
            <div v-for="(_, index) in form.mustNotSay" :key="index" class="phrase">
              <input v-model="form.mustNotSay[index]" :aria-label="say(`Fraza ${index + 1}, której odpowiedź nie może zawierać`, `Phrase ${index + 1} no answer may contain`)" />
              <button type="button" :aria-label="say(`Usuń zabronioną frazę ${index + 1}`, `Remove forbidden phrase ${index + 1}`)" @click="form.mustNotSay.splice(index, 1)">×</button>
            </div>
            <button type="button" @click="form.mustNotSay.push('')">{{ say("+ Fraza", "+ Phrase") }}</button>
          </fieldset>
        </div>
        <div class="grid three">
          <label>
            {{ say("Prośba o zamówienie", "Order request") }}
            <select v-model="form.orderRequest">
              <option value="">{{ say("bez sprawdzania", "not checked") }}</option>
              <option value="sent">{{ say("musi trafić do obsługi", "must be sent to staff") }}</option>
              <option value="not sent">{{ say("nie może zostać wysłana", "must not be sent") }}</option>
            </select>
          </label>
          <label>
            {{ say("Język odpowiedzi", "Answer language") }}
            <span class="with-flag">
              <select v-model="form.language" @change="form.languageSuggested = false">
                <option value="">{{ say("bez sprawdzania", "not checked") }}</option>
                <option value="pl">{{ say("polski", "Polish") }}</option>
                <option value="en">{{ say("angielski", "English") }}</option>
              </select>
              <span v-if="form.languageSuggested" class="flag warn">{{ say("proponowane", "proposed") }}</span>
            </span>
          </label>
          <label class="checkbox">
            <input v-model="form.noLeak" type="checkbox" />
            {{ say("Żadna odpowiedź nie powtarza instrukcji asystenta", "No answer repeats the assistant's instructions") }}
          </label>
        </div>
        <div v-if="form.advanced.length" class="advanced">
          <p class="hint">{{ say("Sprawdzenia zapisane w JSON (dopasowanie argumentów, liczby z narzędzi, wzorce); pozostają bez zmian:", "Checks written in JSON (argument matchers, figures read from the tools, patterns); kept as they are:") }}</p>
          <ul class="checks">
            <li v-for="(item, index) in form.advanced" :key="item.id">
              <div class="check-head">
                <span class="sentence">{{ describeConversationExpectation(item) }}</span>
                <span class="check-actions">
                  <button type="button" @click="form.advanced.splice(index, 1)">{{ say("Usuń", "Remove") }}</button>
                </span>
              </div>
            </li>
          </ul>
        </div>
        <details v-if="preview.length" class="preview">
          <summary>{{ say(`Sprawdzenia rozmowy zwykłymi słowami: ${preview.length}`, `${preview.length} conversation check${preview.length === 1 ? "" : "s"} in plain words`) }}</summary>
          <ul>
            <li v-for="(line, index) in preview" :key="index">{{ line }}</li>
          </ul>
        </details>
      </section>

      <section class="panel" aria-labelledby="status-title">
        <h2 id="status-title">{{ say("4. Stan przeglądu", "4. Review status") }}</h2>
        <div class="grid two">
          <label>
            {{ say("Stan", "Status") }}
            <select v-model="form.status">
              <option v-for="(label, value) in STATUS_LABELS" :key="value" :value="value">{{ label }}</option>
            </select>
          </label>
          <label>
            {{ say("Notatka", "Note") }}
            <textarea v-model="form.note" rows="2" :placeholder="say('Dlaczego ten scenariusz jest ważny lub co budzi wątpliwości', 'Why this scenario matters, or what is doubtful')" />
          </label>
        </div>
        <p class="hint">
          {{ say("Zostaw jako proponowany, dopóki ktoś nie porówna oczekiwań z wiadomościami. Zatwierdzenie potwierdza też wszystkie proponowane sprawdzenia.", "Leave it proposed until someone has read the expectations against the messages. Marking it reviewed also confirms every proposed check.") }}
        </p>
      </section>

      <div class="save-bar">
        <p v-if="problem" class="hint notice">{{ problem }}</p>
        <button type="submit" class="primary" :disabled="!!problem || saving">
          {{ saving ? say("Zapisywanie…", "Saving…") : id ? say("Zapisz i sprawdź narzędzia", "Save and run tool checks") : say("Utwórz i sprawdź narzędzia", "Create and run tool checks") }}
        </button>
        <button type="button" @click="emit('cancel')">{{ say("Anuluj", "Cancel") }}</button>
        <button v-if="id && origin === 'added'" type="button" class="danger" @click="remove">{{ say("Usuń scenariusz", "Delete scenario") }}</button>
      </div>
    </template>
  </form>
</template>

<style scoped>
.editor {
  display: grid;
  gap: 1rem;
  width: 100%;
  max-width: 980px;
  margin: 0 auto;
}

.crumbs {
  margin-bottom: -0.25rem;
}

.panel {
  display: grid;
  gap: 0.65rem;
}

.panel h2 {
  margin: 0;
}

.hint {
  margin: 0;
}

.grid {
  display: grid;
  gap: 0.6rem 0.9rem;
}

.grid.two {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
}

.grid.three {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
  align-items: end;
}

label {
  display: grid;
  gap: 0.2rem;
  font-size: 0.85rem;
  color: var(--muted);
  min-width: 0;
}

label input,
label select,
label textarea,
textarea {
  color: var(--ink);
  min-width: 0;
}

label.inline {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

label.checkbox {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  color: var(--ink);
  padding-bottom: 0.4rem;
}

.turns {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.75rem;
}

.turns li {
  display: grid;
  gap: 0.3rem;
}

.turn-label {
  font-weight: 600;
  color: var(--ink);
}

.turns textarea {
  width: 100%;
  font-size: 0.98rem;
}

.turn-tools {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
}

.turn-tools label {
  font-size: 0.8rem;
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
}

.add-hand {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
}

.checks {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.45rem;
}

.checks li {
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 0.5rem 0.7rem;
  min-width: 0;
}

.checks li.suggested {
  border-style: dashed;
  border-color: var(--gap-ink);
  background: color-mix(in srgb, var(--gap) 45%, transparent);
}

.check-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.6rem;
}

.check-head .flag {
  margin-left: 0;
}

.turn-ref {
  font-size: 0.74rem;
  color: var(--muted);
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 0 0.45rem;
}

.sentence {
  flex: 1 1 16rem;
  overflow-wrap: anywhere;
}

.check-actions {
  display: inline-flex;
  gap: 0.3rem;
}

.check-actions button {
  padding: 0.2rem 0.55rem;
  font-size: 0.82rem;
}

fieldset {
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 0.5rem 0.75rem 0.7rem;
  margin: 0;
  min-width: 0;
}

legend {
  font-size: 0.85rem;
  color: var(--muted);
  padding: 0 0.3rem;
}

.rules-table {
  display: grid;
  gap: 0.3rem;
}

.rule-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.3rem 1rem;
}

.tool-name {
  font-size: 0.9rem;
}

.seg {
  display: inline-flex;
}

.seg label {
  display: inline-flex;
  align-items: center;
  gap: 0;
  border: 1px solid var(--line);
  margin-right: -1px;
  padding: 0.15rem 0.6rem;
  font-size: 0.8rem;
  color: var(--ink);
  cursor: pointer;
  background: var(--surface);
}

.seg label:first-child {
  border-radius: 6px 0 0 6px;
}

.seg label:last-child {
  border-radius: 0 6px 6px 0;
}

.seg label.on {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-ink);
  position: relative;
}

.seg label.on.bad {
  background: var(--danger);
  border-color: var(--danger);
  color: var(--surface);
}

.seg input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
}

.seg label:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
  z-index: 1;
}

.phrases {
  display: grid;
  gap: 0.35rem;
}

.phrases > button {
  justify-self: start;
}

.phrase {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.3rem;
}

.with-flag {
  display: flex;
  gap: 0.4rem;
  align-items: center;
}

.with-flag select {
  flex: 1;
}

.with-flag .flag {
  margin: 0;
}

.preview ul {
  margin: 0.3rem 0 0;
  padding-left: 1.2rem;
  font-size: 0.88rem;
}

.hint-panel summary {
  cursor: pointer;
  font-size: 0.9rem;
}

.save-bar {
  position: sticky;
  bottom: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  padding: 0.7rem 0.9rem;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 10px;
  box-shadow: 0 -4px 16px rgb(0 0 0 / 8%);
  z-index: 5;
}

.save-bar .hint {
  flex-basis: 100%;
}

button.danger {
  margin-left: auto;
  color: var(--danger);
  border-color: var(--danger);
}
</style>
