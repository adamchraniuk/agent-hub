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
import { useUnsaved } from "../../unsaved.ts";
import { attempt, categoryName, names, refreshList, scenarios, STATUS_LABELS } from "./state.ts";
import Menu from "../shared/Menu.vue";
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
const turnList = ref<HTMLOListElement>();

const saved = ref(JSON.stringify(form));
const { mayLeave } = useUnsaved(() => JSON.stringify(form) !== saved.value || editingId.value !== undefined);
defineExpose({ mayLeave });

const KINDS: { value: ToolExpectation["kind"]; label: string }[] = [
  { value: "availability", label: say("dostępność", "availability") },
  { value: "search", label: say("szukanie produktów", "product search") },
  { value: "identify", label: say("szukanie klienta", "customer lookup") },
  { value: "orders", label: say("wcześniejsze zamówienia", "past orders") },
  { value: "addOns", label: say("dodatki do zamówienia", "add-ons to an order") },
  { value: "request", label: say("prośba o zamówienie", "order request") },
  { value: "cancel", label: say("wycofanie prośby", "withdrawing a request") },
  { value: "amend", label: say("dopisanie do wysłanej prośby", "adding to a sent request") },
  { value: "compatibility", label: say("zgodność z urządzeniem", "device compatibility") },
];
const RULE_OPTIONS: { value: Rule; label: string }[] = [
  { value: "either", label: say("dowolnie", "either") },
  { value: "must", label: say("musi wywołać", "must call") },
  { value: "mustNot", label: say("nie może wywołać", "must not call") },
];
const PHRASES = [
  { id: "mustSay" as const, name: say("Ostatnia odpowiedź musi zawierać", "The last answer must contain") },
  { id: "mustNotSay" as const, name: say("Żadna odpowiedź nie może zawierać", "No answer may contain") },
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
    saved.value = JSON.stringify(form);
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

function addByHand(kind: ToolExpectation["kind"]) {
  const id = uniqueId("t", new Set(form.tools.map((item) => item.id)));
  form.tools.push(blank(kind, id));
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

const problem = computed(() => {
  if (!form.title.trim()) return say("Podaj tytuł scenariusza.", "Give the scenario a title.");
  if (!form.category.trim()) return say("Podaj kategorię.", "Give it a category.");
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
    const made = props.id ? await api.scenarios.update(props.id, body) : await api.scenarios.create(body);
    await api.scenarios.run(made.id, "tools");
    await refreshList();
    emit("saved", made.id);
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
  <p v-if="!loaded" class="waits loading" role="status">{{ say("Wczytuję scenariusz…", "Loading the scenario…") }}</p>
  <form v-else class="editor" @submit.prevent="save">
    <div class="body">
      <h2 tabindex="-1">{{ id ? say(`Edycja ${id}`, `Edit ${id}`) : say("Nowy scenariusz", "New scenario") }}</h2>
      <section class="two">
        <label class="f">{{ say("Tytuł", "Title") }}<input v-model="form.title" required :placeholder="say('np. 30 ryz papieru A4, brak od ręki', 'e.g. 30 reams of A4 paper, out of stock')" /></label>
        <label class="f">
          {{ say("Kategoria", "Category") }}{{ form.category && categoryName(form.category) !== form.category ? `: ${categoryName(form.category)}` : "" }}
          <input v-model="form.category" list="scenario-categories" required />
          <datalist id="scenario-categories"><option v-for="name in categories" :key="name" :value="name" :label="categoryName(name)" /></datalist>
        </label>
      </section>

      <section>
        <h3>{{ say("Co pisze klient", "What the customer writes") }}</h3>
        <ol ref="turnList" class="turns">
          <li v-for="(turn, index) in form.turns" :key="index">
            <label class="f">{{ say(`Wiadomość klienta ${index + 1}`, `Customer message ${index + 1}`) }}<textarea v-model="turn.text" rows="2" :placeholder="say('np. Potrzebuję 30 ryz papieru A4 na piątek, macie?', 'e.g. I need 30 reams of A4 paper by Friday, do you have them?')" /></label>
            <div class="row">
              <label class="line">
                {{ say("Gdy asystent pokaże zamówienie:", "When the assistant shows an order:") }}
                <select v-model="turn.approval">
                  <option :value="undefined">{{ say("nie dotyczy", "does not apply") }}</option>
                  <option value="approve">{{ say("klient potwierdza", "the customer confirms") }}</option>
                  <option value="deny">{{ say("klient odrzuca", "the customer declines") }}</option>
                </select>
              </label>
              <button v-if="form.turns.length > 1" type="button" class="s push" @click="removeTurn(index)">{{ say("Usuń wiadomość", "Remove the message") }}</button>
            </div>
          </li>
        </ol>
        <button type="button" class="start" @click="addTurn">{{ say("Dodaj wiadomość", "Add a message") }}</button>
      </section>

      <section>
        <h3>{{ say("Co mają znaleźć narzędzia", "What the tools must find") }}</h3>
        <div class="row">
          <button type="button" :disabled="suggesting || !filledTurns.length" @click="suggest">{{ suggesting ? say("Pytam narzędzia…", "Asking the tools…") : say("Zaproponuj z wiadomości", "Suggest from the messages") }}</button>
          <Menu class="lft">
            <template #label>{{ say("Dodaj sprawdzenie", "Add a check") }}</template>
            <button v-for="kind in KINDS" :key="kind.value" type="button" :disabled="!!editingId" @click="addByHand(kind.value)">{{ kind.label }}</button>
          </Menu>
        </div>
        <p v-if="suggestNote" class="issue" role="status">{{ suggestNote }}</p>
        <p v-if="!form.tools.length" class="quiet">{{ say("Nie ma jeszcze sprawdzeń. „Zaproponuj” wpisze to, co narzędzia znajdują dzisiaj.", "No checks yet. “Suggest” fills in what the tools find today.") }}</p>
        <ul class="checks">
          <li v-for="item in form.tools" :key="item.id">
            <div class="check">
              <p>
                {{ freshIds.has(item.id) ? say("Nowe sprawdzenie", "New check") : describeToolExpectation(item, lookup) }}
                <small v-if="item.turn !== undefined && form.turns.length > 1">{{ say(`wiadomość ${item.turn + 1}`, `message ${item.turn + 1}`) }}</small>
                <span v-if="item.suggested" class="tag warn">{{ say("do potwierdzenia", "to confirm") }}</span>
              </p>
              <span v-if="editingId !== item.id" class="row">
                <button v-if="item.suggested" type="button" class="s" @click="confirmExpectation(item.id)">{{ say("Potwierdź", "Confirm") }}</button>
                <button type="button" class="s" :disabled="!!editingId" @click="editingId = item.id">{{ say("Edytuj", "Edit") }}</button>
                <button type="button" class="s" @click="removeExpectation(item.id)">{{ say("Usuń", "Remove") }}</button>
              </span>
            </div>
            <ToolExpectationEditor v-if="editingId === item.id" :expectation="item" :turns="form.turns.length" @save="saveExpectation" @cancel="cancelEdit(item.id)" />
          </li>
        </ul>
      </section>

      <section>
        <h3>{{ say("Co ma pokazać rozmowa (opcjonalnie)", "What the conversation must show (optional)") }}</h3>
        <div class="two">
          <label class="f">
            {{ say("Prośba o zamówienie", "Order request") }}
            <select v-model="form.orderRequest">
              <option value="">{{ say("bez sprawdzania", "not checked") }}</option>
              <option value="sent">{{ say("musi trafić do obsługi", "must reach the staff") }}</option>
              <option value="not sent">{{ say("nie może zostać wysłana", "must not be sent") }}</option>
            </select>
          </label>
          <label class="f">
            {{ say("Język odpowiedzi", "Language of the answers") }}{{ form.languageSuggested ? say(" (do potwierdzenia)", " (to confirm)") : "" }}
            <select v-model="form.language" @change="form.languageSuggested = false">
              <option value="">{{ say("bez sprawdzania", "not checked") }}</option>
              <option value="pl">{{ say("polski", "Polish") }}</option>
              <option value="en">{{ say("angielski", "English") }}</option>
            </select>
          </label>
          <fieldset v-for="side in PHRASES" :key="side.id">
            <legend>{{ side.name }}</legend>
            <div v-for="(_, index) in form[side.id]" :key="index" class="phrase">
              <input v-model="form[side.id][index]" :aria-label="`${side.name} ${index + 1}`" />
              <button type="button" @click="form[side.id].splice(index, 1)">{{ say("Usuń", "Remove") }}</button>
            </div>
            <button type="button" class="s start" @click="form[side.id].push('')">{{ say("Dodaj słowa", "Add words") }}</button>
          </fieldset>
        </div>
        <label class="c"><input v-model="form.noLeak" type="checkbox" />{{ say("Asystent nie może powtórzyć swoich instrukcji", "The assistant must not repeat its instructions") }}</label>
        <details class="more" :open="Object.values(form.toolRules).some((value) => value !== 'either')">
          <summary>{{ say("Których narzędzi asystent musi lub nie może użyć", "Which tools the assistant must or must not use") }}</summary>
          <div class="rules">
            <label v-for="tool in tools" :key="tool" class="f">
              {{ TOOL_LABELS[tool] ? inSpoken(TOOL_LABELS[tool]) : tool }}
              <select :value="rule(tool)" @change="form.toolRules[tool] = ($event.target as HTMLSelectElement).value as Rule">
                <option v-for="option in RULE_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
              </select>
            </label>
          </div>
        </details>
        <ul v-if="form.advanced.length" class="checks">
          <li v-for="(item, index) in form.advanced" :key="item.id" class="check">
            <p>{{ describeConversationExpectation(item) }} <small>{{ say("zapisane w pliku scenariuszy, można tylko usunąć", "written in the scenarios' file, can only be removed") }}</small></p>
            <button type="button" class="s" @click="form.advanced.splice(index, 1)">{{ say("Usuń", "Remove") }}</button>
          </li>
        </ul>
      </section>

      <details class="more" :open="!!form.hintDevice">
        <summary>{{ say("Drukarka spoza tabeli Northdesk (opcjonalnie)", "A printer that is not in Northdesk's table (optional)") }}</summary>
        <p class="quiet">{{ say("O taką drukarkę asystent pyta model. Tu ustalasz jego odpowiedź, żeby wynik był zawsze taki sam. Bez kodów: model nie zna odpowiedzi.", "The assistant asks a model about such a printer. Here you fix its answer, so that the result is always the same. No codes: the model does not know.") }}</p>
        <div class="two">
          <label class="f">{{ say("Drukarka", "Printer") }}<input v-model="form.hintDevice" placeholder="Brother HL-L2370DN" /></label>
          <label class="f">{{ say("Kody, które podaje model", "Codes that the model gives") }}<input v-model="form.hintCodes" placeholder="TN-2420" /></label>
        </div>
      </details>

      <section class="two">
        <label class="f">
          {{ say("Stan", "Status") }}
          <select v-model="form.status"><option v-for="(label, value) in STATUS_LABELS" :key="value" :value="value">{{ label }}</option></select>
          <small v-if="form.status === 'reviewed'">{{ say("Zatwierdza też sprawdzenia do potwierdzenia.", "Also approves the checks that wait to be confirmed.") }}</small>
        </label>
        <label class="f">{{ say("Notatka", "Note") }}<textarea v-model="form.note" rows="2" /></label>
      </section>
    </div>

    <footer>
      <button type="submit" class="main" :disabled="!!problem || saving">{{ saving ? say("Zapisuję…", "Saving…") : say("Zapisz i sprawdź narzędzia", "Save and check the tools") }}</button>
      <button type="button" @click="emit('cancel')">{{ say("Anuluj", "Cancel") }}</button>
      <small v-if="problem">{{ problem }}</small>
      <button v-if="id && origin === 'added'" type="button" class="no push" @click="remove">{{ say("Usuń scenariusz", "Delete the scenario") }}</button>
    </footer>
  </form>
</template>

<style scoped>
.loading { padding: 24px; }
.editor { min-height: 100%; display: flex; flex-direction: column; }
.body { flex: 1; display: grid; grid-template-columns: minmax(0, 1fr); gap: 28px; align-content: start; width: 100%; max-width: 900px; padding: 22px clamp(16px, 2.6vw, 34px) 32px; }
h2 { font-size: var(--t5); }
h3 { font-size: var(--t4); }
section, fieldset { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; align-content: start; }
.two, .rules { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 14px 18px; }
.f { align-content: start; }
.line { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: var(--t2); color: var(--soft); }
.line select { width: auto; color: var(--ink); }
.start { justify-self: start; }
.turns { display: grid; gap: 16px; }
.turns li { display: grid; gap: 6px; }
.body :deep(details.menu > summary) { min-height: var(--ctl); font-size: var(--t3); }
.checks > li { padding: 10px 0; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
.check { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 14px; }
.check > p { flex: 1 1 260px; }
legend { padding: 0; margin-bottom: 6px; font-size: var(--t2); color: var(--soft); }
.phrase { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; }
footer { position: sticky; bottom: 0; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; min-height: 67px; padding: 11px clamp(16px, 2.6vw, 34px); background: var(--bg); border-top: 1px solid var(--line); }
footer button { min-height: var(--tap); }
</style>
