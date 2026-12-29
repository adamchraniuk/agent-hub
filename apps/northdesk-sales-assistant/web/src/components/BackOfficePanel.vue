<script setup lang="ts">
import { say } from "language";
import { computed, reactive, ref } from "vue";
import type { OrderRequest } from "../../../shared/types.ts";
import {
  backOffice,
  decideOrderRequest,
  openStockRequests,
  requestRecount,
  resolveStockRequest,
  showMoreDecided,
} from "../backOffice.ts";
import { day, minute, plural } from "../format.ts";
import { money, otherName, productName } from "../localFormat.ts";
import StockTable from "./StockTable.vue";

const counts = reactive<Record<string, number | "">>({});
const filter = ref("");
const showDecided = ref(false);

const decidedOrders = computed(() => backOffice.decidedRequests.items);
const openOrders = computed(() =>
  [...backOffice.orderRequests].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
);
const resolvedStock = computed(() =>
  backOffice.stockRequests
    .filter((request) => request.status === "resolved")
    .sort((a, b) =>
      (b.resolution?.resolvedAt ?? "").localeCompare(a.resolution?.resolvedAt ?? ""),
    ),
);
const onHand = computed(() => new Map(backOffice.stock.map((item) => [item.sku, item.onHand])));
const nameOf = (request: { sku: string; productName: string }) => {
  const item = backOffice.stock.find(({ sku }) => sku === request.sku);
  return item ? productName(item) : request.productName;
};
const openRecountSkus = computed(() => openStockRequests.value.map((request) => request.sku));
const sendingRecounts = computed(() =>
  [...backOffice.pending].filter((key) => key.startsWith("recount:")).map((key) => key.slice(8)),
);

const filteredStock = computed(() => {
  const needle = filter.value.trim().toLowerCase();
  if (!needle) return backOffice.stock;
  return backOffice.stock.filter((item) =>
    [item.sku, item.name, item.namePl ?? "", item.category].some((field) =>
      field.toLowerCase().includes(needle),
    ),
  );
});

function toOrderUnits(request: OrderRequest) {
  return request.lines.reduce((sum, line) => sum + line.toOrder, 0);
}

const STATUS_LABELS = {
  open: say("otwarta", "open"),
  accepted: say("przyjęta", "accepted"),
  rejected: say("odrzucona", "rejected"),
  cancelled: say("wycofana", "cancelled"),
} as const;

const SOURCE_LABELS = {
  planned_restock: say("z dostawy w drodze", "from incoming delivery"),
  supplier_order: say("do zamówienia u dostawcy", "to order from supplier"),
  unknown: say("do zamówienia", "to order"),
} as const;

function toOrderBySource(request: OrderRequest) {
  const units = { planned_restock: 0, supplier_order: 0, unknown: 0 };
  for (const line of request.lines) units[line.toOrderSource ?? "unknown"] += line.toOrder;
  return (Object.keys(units) as (keyof typeof units)[])
    .filter((source) => units[source] > 0)
    .map((source) => ({ source, units: units[source], label: SOURCE_LABELS[source] }));
}

function submitCount(requestId: string) {
  const counted = counts[requestId];
  if (typeof counted !== "number" || !Number.isFinite(counted) || counted < 0) return;
  void resolveStockRequest(requestId, counted);
}
</script>

<template>
  <main class="stack back-office">
    <p v-if="backOffice.error" class="bo-error" role="alert">{{ backOffice.error }}</p>

    <section class="panel">
      <header class="section-head">
        <h2>{{ say("Prośby o zamówienie z czatu", "Order requests from the chat") }}</h2>
        <span class="tally">{{ say(`otwarte: ${openOrders.length}`, `${openOrders.length} open`) }}</span>
      </header>
      <p v-if="!backOffice.loaded" class="empty">{{ say("Wczytywanie…", "Loading…") }}</p>
      <p v-else-if="openOrders.length === 0" class="empty">
        {{ say("Brak otwartych próśb o zamówienie. Pojawiają się tutaj, gdy klient potwierdzi zamówienie w czacie.", "No open order requests. They appear here when a customer confirms an order in the chat.") }}
      </p>

      <article v-for="request in openOrders" :key="request.id" class="order-request">
        <header>
          <div>
            <strong class="company">{{ request.customer.company }}</strong>
            <span class="muted">{{ request.customer.city }} · {{ request.customer.id }}</span>
            <span v-if="request.verification === 'new_customer'" class="flag new-customer">
              {{ say("nowy klient · konto założone z czatu", "new customer · account created from the chat") }}
            </span>
            <span v-else-if="request.verification === 'customer_confirmed'" class="flag warn">
              {{ say("potwierdzone w czacie · e-maila nie ma na koncie", "confirmed in the chat · e-mail not on the account") }}
            </span>
            <span v-else-if="request.verification === 'registered_email'" class="muted">{{ say("zarejestrowany e-mail", "registered e-mail") }}</span>
            <span v-if="request.receipt" class="flag warn">{{ say("paragon, nie faktura VAT", "receipt, not VAT invoice") }}</span>
          </div>
          <span class="muted">
            {{ request.id }} · {{ minute(request.createdAt) }}
            <span v-if="request.amendedAt" class="flag amended">{{ say(`zmieniono ${minute(request.amendedAt)}`, `amended ${minute(request.amendedAt)}`) }}</span>
            <span v-if="request.relatedOrderId" class="flag related">{{ say(`dosłanie do ${request.relatedOrderId}`, `top-up of ${request.relatedOrderId}`) }}</span>
            <span v-if="request.deliveryChangedAt" class="flag warn">
              {{ say(`adres zmieniono ${minute(request.deliveryChangedAt)}`, `address changed ${minute(request.deliveryChangedAt)}`) }}
            </span>
          </span>
          <p v-if="request.contact" class="contact">
            <span v-if="request.contact.name">{{ request.contact.name }}</span>
            <a :href="`mailto:${request.contact.email}`">{{ request.contact.email }}</a>
            <span v-if="request.contact.phone">{{ request.contact.phone }}</span>
          </p>
          <p v-if="request.delivery" class="ship-to">
            <span class="label">{{ say("Adres wysyłki", "Ship to") }}</span>
            <strong>{{ request.delivery.recipient }}</strong>
            <span>{{ request.delivery.street }}, {{ request.delivery.postalCode }} {{ request.delivery.city }}</span>
            <span v-if="request.delivery.phone">{{ request.delivery.phone }}</span>
            <span v-if="request.deliveryFromAccount" class="muted">{{ say("z konta", "from account") }}</span>
          </p>
        </header>
        <div class="table-scroll">
          <table class="request-lines">
            <thead>
              <tr>
                <th>SKU</th>
                <th>{{ say("Produkt", "Product") }}</th>
                <th class="num">{{ say("Ilość", "Qty") }}</th>
                <th class="num">{{ say("Cena jedn.", "Unit price") }}</th>
                <th class="num">{{ say("Z magazynu", "From stock") }}</th>
                <th class="num">{{ say("Do zamówienia", "To order") }}</th>
                <th class="num">{{ say("Wartość", "Line total") }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="line in request.lines" :key="line.sku" :class="{ added: line.addedAt }">
                <td class="sku" data-label="SKU">{{ line.sku }}</td>
                <td class="product" :data-label="say('Produkt', 'Product')">
                  {{ productName(line) }}
                  <span v-if="otherName(line)" class="name-pl">{{ otherName(line) }}</span>
                  <span v-if="line.addedAt" class="flag amended">{{ say(`dodano później · ${minute(line.addedAt)}`, `added later · ${minute(line.addedAt)}`) }}</span>
                </td>
                <td class="num" :data-label="say('Ilość', 'Qty')">{{ line.quantity }}</td>
                <td class="num" :data-label="say('Cena jedn.', 'Unit price')">{{ money(line.unitPrice) }}</td>
                <td class="num" :data-label="say('Z magazynu', 'From stock')">{{ line.fromStock }}</td>
                <td class="num" :data-label="say('Do zamówienia', 'To order')">
                  <template v-if="line.toOrder > 0">
                    <span class="flag warn">{{ line.toOrder }}</span>
                    <span v-if="line.toOrderSource" class="source">
                      {{ SOURCE_LABELS[line.toOrderSource] }}
                    </span>
                  </template>
                  <template v-else>0</template>
                </td>
                <td class="num" :data-label="say('Wartość', 'Line total')">{{ money(line.quantity * line.unitPrice) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <footer>
          <dl class="facts-row">
            <div>
              <dt>{{ say("Razem netto", "Net total") }}</dt>
              <dd class="big">{{ money(request.total) }}</dd>
            </div>
            <div v-if="request.totalGross !== undefined">
              <dt>{{ say("Razem brutto", "Gross total") }}</dt>
              <dd>{{ money(request.totalGross) }}</dd>
            </div>
            <div>
              <dt>{{ say("Przewidywana wysyłka", "Expected ship date") }}</dt>
              <dd>
                {{ day(request.expectedDate) }}
                <span v-if="toOrderUnits(request) === 0" class="flag ok">{{ say("wszystko z magazynu", "all in stock") }}</span>
                <template v-else>
                  <span v-for="part in toOrderBySource(request)" :key="part.source" class="flag warn">
                    {{ part.units }} {{ say("szt.", part.units === 1 ? "unit" : "units") }} {{ part.label }}
                  </span>
                </template>
              </dd>
            </div>
            <div v-if="request.deliveryDate">
              <dt>{{ say("Dostawa", "Delivery") }}</dt>
              <dd>{{ day(request.deliveryDate) }}</dd>
            </div>
          </dl>
          <div class="decide">
            <button
              type="button"
              class="primary"
              :disabled="backOffice.pending.has(request.id)"
              @click="decideOrderRequest(request, 'accepted')"
            >
              {{ say("Przyjmij", "Accept") }}
            </button>
            <button
              type="button"
              class="reject"
              :disabled="backOffice.pending.has(request.id)"
              @click="decideOrderRequest(request, 'rejected')"
            >
              {{ say("Odrzuć", "Reject") }}
            </button>
          </div>
        </footer>
      </article>

      <template v-if="decidedOrders.length > 0">
        <button
          type="button"
          class="disclosure"
          :aria-expanded="showDecided"
          @click="showDecided = !showDecided"
        >
          {{ showDecided ? say("Ukryj", "Hide") : say("Pokaż", "Show") }} {{ say("rozpatrzone i wycofane prośby", "decided and cancelled requests") }} ({{ decidedOrders.length }}{{ backOffice.decidedRequests.next ? "+" : "" }})
        </button>
        <ul v-if="showDecided" class="decided">
          <li v-for="request in decidedOrders" :key="request.id">
            <span
              class="flag"
              :class="request.status === 'accepted' ? 'ok' : request.status === 'rejected' ? 'bad' : 'neutral'"
            >
              {{ STATUS_LABELS[request.status] }}
            </span>
            <span class="sku">{{ request.id }}</span>
            <span>{{ request.customer.company }}</span>
            <span class="muted">
              {{ request.lines.length }} {{ say(plural(request.lines.length, "pozycja", "pozycje", "pozycji"), request.lines.length === 1 ? "line" : "lines") }}
              <template v-if="request.amendedAt"> · {{ say("zmieniono", "amended") }} {{ minute(request.amendedAt) }}</template>
              <template v-if="request.relatedOrderId"> · {{ say("dosłanie do", "top-up of") }} {{ request.relatedOrderId }}</template>
            </span>
            <strong class="total">{{ money(request.total) }}</strong>
            <span class="muted when">
              {{ request.decidedAt ? minute(request.decidedAt) : minute(request.createdAt) }}
            </span>
          </li>
        </ul>
        <button v-if="showDecided && backOffice.decidedRequests.next" type="button" @click="showMoreDecided">{{ say("Pokaż więcej", "Show more") }}</button>
      </template>
    </section>

    <section class="panel">
      <header class="section-head">
        <h2>{{ say("Zgłoszenia przeliczenia stanu", "Stock recount requests") }}</h2>
        <span class="tally">{{ say(`otwarte: ${openStockRequests.length}`, `${openStockRequests.length} open`) }}</span>
      </header>
      <p v-if="backOffice.loaded && openStockRequests.length === 0" class="empty">
        {{ say("Brak otwartych zgłoszeń. Gdy stan wygląda na błędny, kliknij „Zgłoś przeliczenie” w wierszu produktu.", "No open recount requests. Use “Request recount” on a stock row when a level looks wrong.") }}
      </p>
      <article v-for="request in openStockRequests" :key="request.id" class="card open">
        <header>
          <strong>{{ request.sku }} · {{ nameOf(request) }}</strong>
          <span class="version">{{ request.id }} · {{ minute(request.createdAt) }}</span>
        </header>
        <blockquote>{{ request.reason }}</blockquote>
        <p>
          {{ say("Obecnie na stanie:", "Current on hand:") }}
          <strong>{{ onHand.get(request.sku) ?? say("nieznany", "unknown") }}</strong>
        </p>
        <form class="count" @submit.prevent="submitCount(request.id)">
          <label>
            {{ say("Policzona ilość", "Counted quantity") }}
            <input v-model.number="counts[request.id]" type="number" min="0" step="1" required />
          </label>
          <button class="primary" type="submit" :disabled="backOffice.pending.has(request.id)">
            {{ say("Zapisz wynik", "Record count") }}
          </button>
        </form>
      </article>

      <details v-if="resolvedStock.length > 0" class="resolved-list">
        <summary>{{ say(`Zakończone przeliczenia (${resolvedStock.length})`, `Resolved recounts (${resolvedStock.length})`) }}</summary>
        <article v-for="request in resolvedStock" :key="request.id" class="card resolved">
          <header>
            <strong>{{ request.sku }} · {{ nameOf(request) }}</strong>
            <span class="version">
              {{ request.id }}
              <template v-if="request.resolution">
                {{ say(`· policzono ${minute(request.resolution.resolvedAt)}`, `· counted ${minute(request.resolution.resolvedAt)}`) }}
              </template>
            </span>
          </header>
          <blockquote>{{ request.reason }}</blockquote>
          <p v-if="request.resolution" class="done">
            {{ say(`Na stanie ${request.resolution.previousOnHand} → ${request.resolution.countedOnHand}`, `On hand ${request.resolution.previousOnHand} → ${request.resolution.countedOnHand}`) }}
          </p>
        </article>
      </details>
    </section>

    <section class="panel">
      <header class="section-head">
        <h2>{{ say("Magazyn", "Stock") }}</h2>
        <span class="tally">{{ say(`produkty: ${backOffice.stock.length}`, `${backOffice.stock.length} products`) }}</span>
      </header>
      <input
        v-model="filter"
        class="filter"
        type="search"
         :placeholder="say('Filtruj po SKU, nazwie lub kategorii', 'Filter by SKU, name or category')"
         :aria-label="say('Filtruj magazyn', 'Filter stock')"
      />
      <p v-if="backOffice.stock.length === 0" class="empty">{{ say("Nie wczytano danych magazynu.", "No stock data loaded.") }}</p>
      <p v-else-if="filteredStock.length === 0" class="empty">{{ say("Żaden produkt nie pasuje do filtra.", "No product matches the filter.") }}</p>
      <StockTable
        v-else
        :items="filteredStock"
        recountable
        :open-recounts="openRecountSkus"
        :sending="sendingRecounts"
        @recount="requestRecount"
      />
    </section>
  </main>
</template>

<style scoped>
.back-office {
  max-width: 1400px;
}

.section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}

.section-head h2 {
  margin: 0;
}

.tally,
.muted {
  color: var(--muted);
  font-size: 0.82rem;
}

.bo-error {
  margin: 0;
  color: var(--danger);
  border: 1px solid var(--danger);
  border-radius: 8px;
  padding: 0.5rem 0.75rem;
}

.order-request {
  border: 1px solid var(--line);
  border-left: 4px solid var(--gap-ink);
  border-radius: 10px;
  padding: 0.75rem 0.9rem;
  margin-bottom: 0.9rem;
  background: var(--bg);
}

.order-request > header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.25rem 1rem;
  margin-bottom: 0.4rem;
}

.order-request > header > div {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.1rem 0.6rem;
}

.company {
  font-size: 1.02rem;
}

.order-request table {
  background: var(--surface);
  border-radius: 6px;
}

.order-request > footer {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  justify-content: space-between;
  gap: 0.75rem;
  margin-top: 0.6rem;
}

.facts-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 2rem;
  margin: 0;
}

.facts-row div {
  display: grid;
  gap: 0.1rem;
}

.facts-row dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
}

.big {
  font-size: 1.15rem;
  font-weight: 700;
}

.decide {
  display: flex;
  gap: 0.5rem;
}

.decide button {
  min-width: 6.5rem;
  font-weight: 600;
}

button.reject {
  color: var(--danger);
  border-color: var(--danger);
  background: transparent;
}

button.disclosure {
  margin-top: 0.25rem;
  background: transparent;
  border-style: dashed;
  font-size: 0.85rem;
}

.decided {
  list-style: none;
  margin: 0.6rem 0 0;
  padding: 0;
}

.decided li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.2rem 0.8rem;
  padding: 0.4rem 0;
  border-bottom: 1px solid var(--line);
  font-size: 0.88rem;
}

.decided li:last-child {
  border-bottom: none;
}

.decided .flag.neutral {
  border: 1px solid var(--line);
  color: var(--muted);
}

.decided .flag {
  margin-left: 0;
  min-width: 4.8rem;
  text-align: center;
}

.decided .total {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 640px) {
  .request-lines thead {
    display: none;
  }

  .request-lines,
  .request-lines tbody,
  .request-lines tr,
  .request-lines td {
    display: block;
  }

  .request-lines tr {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    padding: 0.4rem 0.6rem;
    border-bottom: 1px solid var(--line);
  }

  .request-lines td {
    border: none;
    padding: 0.1rem 0;
    text-align: left;
    white-space: normal;
    min-width: 0;
  }

  .request-lines td.product {
    grid-column: 1 / -1;
    font-weight: 600;
  }

  .request-lines td.sku {
    grid-column: 1 / -1;
    order: -1;
  }

  .request-lines td.num::before {
    content: attr(data-label) ": ";
    color: var(--muted);
    font-size: 0.8rem;
  }
}

.flag.amended {
  margin-left: 0.4rem;
  color: var(--gap-ink);
  background: var(--gap);
  white-space: nowrap;
}

.flag.new-customer {
  border: 1px solid var(--accent);
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
}

.order-request > header > div > .flag {
  margin-left: 0;
}

.contact {
  flex-basis: 100%;
  display: flex;
  flex-wrap: wrap;
  gap: 0.1rem 0.9rem;
  margin: 0;
  font-size: 0.85rem;
}

.ship-to {
  flex-basis: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.1rem 0.75rem;
  margin: 0.35rem 0 0;
  padding: 0.4rem 0.6rem;
  border-radius: 6px;
  background: var(--surface);
  border: 1px solid var(--line);
}

.ship-to .label {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted);
}

.contact a {
  color: var(--accent);
}

.flag.related {
  margin-left: 0.4rem;
  border: 1px solid var(--line);
  color: var(--ink);
  white-space: nowrap;
}

.request-lines .flag.amended {
  display: inline-block;
  margin: 0.15rem 0 0;
}

.request-lines tr.added {
  background: color-mix(in srgb, var(--gap) 45%, transparent);
}

.request-lines .source {
  display: block;
  font-size: 0.72rem;
  color: var(--muted);
  white-space: nowrap;
}

.name-pl {
  display: block;
  font-size: 0.76rem;
  font-weight: 400;
  color: var(--muted);
}

.resolved-list summary {
  margin: 0.25rem 0 0.5rem;
}
</style>
