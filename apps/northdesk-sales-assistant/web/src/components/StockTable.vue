<script setup lang="ts">
import { say } from "language";
import { computed, nextTick, reactive, ref } from "vue";
import { backOffice, openStockRequests, requestRecount } from "../backOffice.ts";
import { isStaleCount } from "../format.ts";
import { date, money, otherName, productName, unitLabel } from "../localFormat.ts";
import { useUnsaved } from "../unsaved.ts";

const sought = ref("");
const editing = ref<string>();
/** What was typed for each product stays when the form closes, until it is sent or cancelled. */
const reasons = reactive<Record<string, string>>({});
const reasonInput = ref<HTMLInputElement[]>();

const items = computed(() => {
  const needle = sought.value.trim().toLowerCase();
  return backOffice.stock.filter(({ sku, name, namePl, category }) => [sku, name, namePl ?? "", category].some((field) => field.toLowerCase().includes(needle)));
});
const requested = computed(() => new Set(openStockRequests.value.map(({ sku }) => sku)));
const isSending = (sku: string) => backOffice.pending.has(`recount:${sku}`);

useUnsaved(() => Object.values(reasons).some((reason) => reason.trim() !== ""), true);

async function openForm(sku: string) {
  editing.value = sku;
  await nextTick();
  reasonInput.value?.[0]?.focus();
}

function cancel(sku: string) {
  delete reasons[sku];
  editing.value = undefined;
}

async function submit(sku: string) {
  const reason = reasons[sku]?.trim();
  if (!reason || !(await requestRecount(sku, reason))) return;
  delete reasons[sku];
  if (editing.value === sku) editing.value = undefined;
}
</script>

<template>
  <section class="stock" :aria-label="say('Magazyn', 'Stock')">
    <div class="find">
      <input v-model="sought" type="search" :placeholder="say('Szukaj po nazwie, SKU lub kategorii', 'Search by name, SKU or category')" :aria-label="say('Szukaj w magazynie', 'Search the stock')" />
      <small role="status">{{ say(`produkty: ${items.length}`, `${items.length} products`) }}</small>
    </div>
    <p v-if="!backOffice.loaded" class="waits" role="status">{{ say("Wczytuję…", "Loading…") }}</p>
    <p v-else-if="backOffice.stock.length === 0" class="quiet">{{ say("Nie wczytano danych magazynu.", "No stock data loaded.") }}</p>
    <p v-else-if="items.length === 0" class="quiet">{{ say("Żaden produkt nie pasuje.", "No product matches.") }}</p>
    <table v-else class="lines">
      <thead>
        <tr>
          <th>{{ say("Produkt", "Product") }}</th>
          <th>{{ say("Dostępne", "Available") }}</th>
          <th>{{ say("Na stanie", "On hand") }}</th>
          <th>{{ say("Zarezerwowane", "Reserved") }}</th>
          <th>{{ say("Dostawa", "Restock") }}</th>
          <th>{{ say("Ostatnio liczone", "Last counted") }}</th>
          <th>{{ say("Cena netto", "Net price") }}</th>
          <th><span class="vh">{{ say("Działania", "Actions") }}</span></th>
        </tr>
      </thead>
      <tbody>
        <template v-for="item in items" :key="item.sku">
          <tr>
            <td>
              <b>{{ productName(item) }}</b>
              <small>{{ item.sku }}{{ otherName(item) ? `, ${otherName(item)}` : "" }}</small>
            </td>
            <td class="num" :data-label="say('Dostępne', 'Available')"><b v-if="item.available > 0">{{ item.available }}</b><span v-else class="tag bad">{{ say("brak", "out") }}</span></td>
            <td class="num" :data-label="say('Na stanie', 'On hand')">{{ item.onHand }}</td>
            <td class="num" :data-label="say('Zarezerwowane', 'Reserved')">{{ item.reserved }}<small v-if="item.shortfall > 0" class="short">{{ say(`brakuje ${item.shortfall}`, `short ${item.shortfall}`) }}</small></td>
            <td class="num" :data-label="say('Dostawa', 'Restock')">
              <template v-if="item.restock">{{ date(item.restock.date) }}<small>{{ item.restock.quantity }} {{ say("szt.", "units") }}</small></template>
              <small v-else>{{ say("nie zaplanowano", "none planned") }}</small>
            </td>
            <td class="num" :data-label="say('Ostatnio liczone', 'Last counted')">{{ date(item.lastCountedAt) }}<small v-if="isStaleCount(item.lastCountedAt)" class="late">{{ say("ponad 90 dni", "over 90 days") }}</small></td>
            <td :data-label="say('Cena netto', 'Net price')"><template v-if="item.unitPrice !== undefined">{{ money(item.unitPrice) }}</template><small>{{ unitLabel(item) }}</small></td>
            <td class="act">
              <span v-if="requested.has(item.sku)" class="tag warn">{{ say("zgłoszono przeliczenie", "recount requested") }}</span>
              <button v-else-if="editing !== item.sku" type="button" class="s" :aria-label="say(`Zgłoś przeliczenie: ${productName(item)}`, `Request recount: ${productName(item)}`)" @click="openForm(item.sku)">{{ say("Zgłoś przeliczenie", "Request recount") }}</button>
            </td>
          </tr>
          <tr v-if="editing === item.sku" class="asking">
            <td colspan="8">
              <form @submit.prevent="submit(item.sku)">
                <label class="f">
                  {{ say(`Dlaczego trzeba przeliczyć ${item.sku}?`, `Why should ${item.sku} be recounted?`) }}
                  <input ref="reasonInput" v-model="reasons[item.sku]" required maxlength="300" :placeholder="say('np. półka wygląda na pustą, a system pokazuje 40', 'e.g. shelf looks empty but the system shows 40')" @keydown.esc="editing = undefined" />
                </label>
                <button type="submit" class="main" :disabled="!reasons[item.sku]?.trim() || isSending(item.sku)">{{ isSending(item.sku) ? say("Wysyłanie…", "Sending…") : say("Wyślij zgłoszenie", "Send request") }}</button>
                <button type="button" @click="cancel(item.sku)">{{ say("Anuluj", "Cancel") }}</button>
              </form>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.stock { flex: 1; min-height: 0; overflow: auto; padding: 0 16px 24px; }
.stock > * { max-width: 1280px; margin-inline: auto; }
.find { display: flex; align-items: center; gap: 14px; padding: 12px 0; }
.find input { max-width: 420px; }
.find small { flex: none; }
thead th { position: sticky; top: 0; z-index: 1; background: var(--bg); vertical-align: bottom; }
td:first-child { min-width: 220px; overflow-wrap: anywhere; }
td b { font-weight: 600; }
.short { color: var(--bad); font-weight: 600; }
.late { color: var(--warn); font-weight: 600; }
.asking td { padding: 12px; background: var(--side); text-align: left; }
form { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; }
form label { flex: 1 1 260px; }
@media (max-width: 900px) {
  .lines, .lines tbody { display: block; }
  .lines thead { display: none; }
  .lines tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 12px; padding: 12px 0; border-bottom: 1px solid var(--line); }
  .lines td { padding: 0; border: 0; text-align: left; white-space: normal; }
  .lines :is(td:first-child, .act) { grid-column: 1 / -1; }
  .lines td[data-label]::before { content: attr(data-label); display: block; color: var(--soft); font-size: var(--t1); font-weight: 400; }
  .lines .asking { padding: 12px; background: var(--side); }
}
</style>
