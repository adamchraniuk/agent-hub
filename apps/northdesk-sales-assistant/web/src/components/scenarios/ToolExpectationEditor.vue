<script setup lang="ts">
import { type Both, inSpoken, say } from "language";
import { computed, reactive } from "vue";
import {
  addOnBasket,
  AVAILABILITY_LABELS,
  COMPATIBILITY_LABELS,
  DEVICE_LABELS,
  IDENTIFY_LABELS,
  ORDER_OPTION_LABELS,
  REASON_LABELS,
} from "../../../../api/src/scenarios/describe.ts";
import type { ToolExpectation } from "../../../../api/src/scenarios/types.ts";
import type { AddOnReason } from "../../../../shared/types.ts";
import ProductPicker from "./ProductPicker.vue";
import { scenarios } from "./state.ts";

const props = defineProps<{ expectation: ToolExpectation; turns: number }>();
const emit = defineEmits<{ save: [expectation: ToolExpectation]; cancel: [] }>();

// Every field of every kind lives in one flat form, so switching nothing loses what was typed.
const form = reactive({
  product: "",
  quantity: "" as number | "",
  status: "available" as string,
  sku: undefined as string | undefined,
  availableNow: "" as number | "",
  missing: "" as number | "",
  orderOption: "" as string,
  candidates: [] as (string | undefined)[],
  query: "",
  position: "first" as "first" | "top" | "absent",
  within: 3 as number | "",
  company: "",
  contactName: "",
  taxId: "",
  email: "",
  customerId: "",
  orderer: "account" as "account" | "new",
  customerConfirmed: false,
  city: "",
  phone: "",
  verification: "",
  receipt: "" as "" | "yes" | "no",
  requestReceipt: false,
  delivery: { recipient: "", street: "", postalCode: "", city: "", phone: "" },
  deliveryKind: "address" as "address" | "account",
  changeDelivery: false,
  customerCandidates: [] as string[],
  proof: "",
  outcome: "returned" as "refused" | "returned",
  orderIds: "",
  contains: [] as (string | undefined)[],
  lacks: [] as (string | undefined)[],
  turn: "" as number | "",
  alternatives: [] as (string | undefined)[],
  shipDate: "",
  deliveryDate: "",
  expectedDate: "",
  totalGross: "" as number | "",
  piecesPerUnit: "" as number | "",
  refusalCode: "",
  lines: [] as { sku: string | undefined; quantity: number | "" }[],
  requestOutcome: "sent" as "sent" | "refused",
  cancelOutcome: "cancelled" as "cancelled" | "refused",
  cancelProof: "",
  basket: [] as (string | undefined)[],
  exclude: [] as (string | undefined)[],
  afterOrder: false,
  top: undefined as string | undefined,
  none: false,
  context: "",
  containsReasons: [] as string[],
  addLines: [] as { sku: string | undefined; quantity: number | "" }[],
  amendProof: "",
  amendOutcome: "amended" as "amended" | "refused",
  device: "",
  cartridgeCode: "",
  deviceKind: "",
  needsDevice: "" as "" | "yes" | "no",
  cartridgeKind: "",
  compatStatus: "matched",
  codes: "",
  source: "",
});

const original = props.expectation;
form.turn = original.turn ?? "";
if (original.kind === "availability") {
  Object.assign(form, {
    product: original.product,
    quantity: original.quantity ?? "",
    status: original.status,
    sku: original.sku,
    availableNow: original.availableNow ?? "",
    missing: original.missing ?? "",
    orderOption: original.orderOption ?? "",
    candidates: [...(original.candidatesInclude ?? [])],
    alternatives: [...(original.alternativesInclude ?? [])],
    shipDate: original.shipDate ?? "",
    deliveryDate: original.deliveryDate ?? "",
    totalGross: original.totalGross ?? "",
    piecesPerUnit: original.piecesPerUnit ?? "",
    needsDevice: original.needsDevice === undefined ? "" : original.needsDevice ? "yes" : "no",
    deviceKind: original.deviceKind ?? "",
  });
} else if (original.kind === "search") {
  Object.assign(form, { query: original.query, sku: original.sku, position: original.position, within: original.within ?? 3 });
} else if (original.kind === "identify") {
  Object.assign(form, {
    ...original.identifiers,
    status: original.status,
    customerId: original.customerId ?? "",
    customerCandidates: [...(original.candidatesInclude ?? [])],
  });
} else if (original.kind === "orders") {
  Object.assign(form, {
    customerId: original.customerId,
    proof: original.proof,
    outcome: original.outcome,
    refusalCode: original.refusalCode ?? "",
    orderIds: (original.orderIds ?? []).join(", "),
  });
} else if (original.kind === "compatibility") {
  Object.assign(form, {
    device: original.device ?? "",
    cartridgeCode: original.code ?? original.cartridgeCode ?? "",
    cartridgeKind: original.cartridgeKind ?? "",
    deviceKind: original.deviceKind ?? "",
    compatStatus: original.status,
    codes: (original.codesInclude ?? []).join(", "),
    top: original.first,
    contains: [...(original.contains ?? [])],
    lacks: [...(original.lacks ?? [])],
    source: original.source ?? "",
  });
} else if (original.kind === "amend") {
  Object.assign(form, {
    customerId: original.customerId,
    proof: original.proof,
    lines: original.lines.map((line) => ({ ...line })),
    addLines: (original.addLines ?? []).map((line) => ({ ...line })),
    changeDelivery: original.delivery !== undefined,
    delivery: { ...form.delivery, ...original.delivery },
    amendProof: original.amendProof ?? "",
    amendOutcome: original.outcome,
    refusalCode: original.refusalCode ?? "",
    expectedDate: original.expectedDate ?? "",
    deliveryDate: original.deliveryDate ?? "",
    totalGross: original.totalGross ?? "",
  });
  if (!form.lines.length) form.lines.push({ sku: undefined, quantity: 1 });
  if (!form.addLines.length) form.addLines.push({ sku: undefined, quantity: 1 });
} else if (original.kind === "request" || original.kind === "cancel") {
  Object.assign(form, {
    customerId: original.customerId ?? "",
    proof: original.proof,
    lines: original.lines.map((line) => ({ ...line })),
    refusalCode: original.refusalCode ?? "",
  });
  if (original.kind === "request") {
    Object.assign(form, {
      orderer: original.newCustomer ? "new" : "account",
      customerConfirmed: original.customerConfirmed ?? false,
      ...original.newCustomer,
      verification: original.verification ?? "",
      receipt: original.receipt === undefined ? "" : original.receipt ? "yes" : "no",
      requestReceipt: original.requestReceipt ?? false,
      ...("accountAddress" in original.delivery
        ? {
            deliveryKind: "account",
            delivery: { ...form.delivery, recipient: original.delivery.recipient ?? "", phone: original.delivery.phone ?? "" },
          }
        : { delivery: { ...form.delivery, ...original.delivery } }),
      requestOutcome: original.outcome,
      expectedDate: original.expectedDate ?? "",
      deliveryDate: original.deliveryDate ?? "",
      totalGross: original.totalGross ?? "",
    });
  } else {
    Object.assign(form, { cancelOutcome: original.outcome, cancelProof: original.cancelProof ?? "" });
  }
  if (!form.lines.length) form.lines.push({ sku: undefined, quantity: 1 });
} else {
  const after = original.afterRequestLines ?? [];
  Object.assign(form, {
    basket: [...addOnBasket(original as { skus?: string[]; sku?: string })],
    customerId: original.customerId ?? "",
    proof: original.proof ?? "",
    exclude: [...(original.exclude ?? [])],
    afterOrder: after.length > 0,
    lines: after.map((line) => ({ ...line })),
    top: original.top,
    none: original.none ?? false,
    context: original.context ?? "",
    contains: [...(original.contains ?? [])],
    containsReasons: (original.contains ?? []).map((sku) => original.reasons?.[sku] ?? ""),
    lacks: [...(original.lacks ?? [])],
  });
  if (!form.basket.length) form.basket.push(undefined);
  if (form.afterOrder && !form.lines.length) form.lines.push({ sku: undefined, quantity: 1 });
}

const customers = computed(() => scenarios.config?.customers ?? []);
const num = (value: number | "") => (value === "" || Number.isNaN(value) ? undefined : Number(value));
const skus = (list: (string | undefined)[]) => list.filter((sku): sku is string => !!sku);
const text = (value: string) => value.trim() || undefined;

const validLines = computed(() =>
  form.lines.flatMap((line) => (line.sku && num(line.quantity) ? [{ sku: line.sku, quantity: num(line.quantity) as number }] : [])),
);
const validAddLines = computed(() =>
  form.addLines.flatMap((line) => (line.sku && num(line.quantity) ? [{ sku: line.sku, quantity: num(line.quantity) as number }] : [])),
);
const REASONS = REASON_LABELS;
const CONSUMABLES = ["toner", "ink", "drum", "staples", "pouches", "binding_combs", "labels"] as const;
const CONSUMABLE_LABELS: Record<(typeof CONSUMABLES)[number], Both> = {
  toner: { pl: "toner", en: "toner" },
  ink: { pl: "tusz", en: "ink" },
  drum: { pl: "bęben", en: "drum" },
  staples: { pl: "zszywki", en: "staples" },
  pouches: { pl: "folie", en: "pouches" },
  binding_combs: { pl: "grzbiety", en: "binding combs" },
  labels: { pl: "etykiety", en: "labels" },
};
const day = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value.trim()) ? value.trim() : undefined);
const REFUSALS = [
  { code: "proof_required", name: say("brak dowodu, kim jest klient", "no proof of who the customer is") },
  { code: "unknown_product", name: say("nieznany produkt", "unknown product") },
  { code: "cannot_supply", name: say("nie da się dostarczyć", "cannot be supplied") },
  { code: "invalid_request", name: say("błędne dane", "wrong data") },
  { code: "not_found", name: say("nie znaleziono", "not found") },
  { code: "confirmation_required", name: say("klient musi potwierdzić konto", "the customer must confirm the account") },
  { code: "account_exists", name: say("konto już istnieje", "the account exists already") },
] as const;

const deliveryComplete = computed(() =>
  [form.delivery.recipient, form.delivery.street, form.delivery.postalCode, form.delivery.city].every((value) => value.trim()),
);

function deliveryAddress() {
  return {
    recipient: form.delivery.recipient.trim(),
    street: form.delivery.street.trim(),
    postalCode: form.delivery.postalCode.trim(),
    city: form.delivery.city.trim(),
    ...(text(form.delivery.phone) && { phone: text(form.delivery.phone) }),
  };
}

const problem = computed(() => {
  switch (original.kind) {
    case "availability":
      return form.product.trim() ? "" : say("Wpisz, jak klient nazywa produkt.", "Write the customer's words for the product.");
    case "search":
      return !form.query.trim() ? say("Wpisz szukane słowa.", "Write the search words.") : !form.sku ? say("Wybierz produkt.", "Pick the product.") : "";
    case "identify":
      return [form.company, form.contactName, form.taxId, form.email].some((value) => value.trim()) ? "" : say("Podaj co najmniej jedną daną klienta.", "Give at least one identifier.");
    case "orders":
      return !form.customerId ? say("Wybierz klienta.", "Pick the customer.") : !form.proof.trim() ? say("Wpisz dowód, który podaje klient.", "Write the proof the customer gives.") : "";
    case "addOns":
      if (form.afterOrder && (!form.customerId || !form.proof.trim())) return say("Propozycja po zamówieniu wymaga klienta i dowodu, z którym wysłano prośbę.", "An offer after an order needs the customer and the proof the request is sent with.");
      if (form.afterOrder && !validLines.value.length) return say("Dodaj pozycje prośby wysłanej wcześniej.", "Add the lines of the request sent first.");
      return skus(form.basket).length || form.afterOrder ? "" : say("Wybierz co najmniej jeden produkt do koszyka.", "Pick at least one product in the basket.");
    case "compatibility":
      return form.device.trim() || form.cartridgeCode.trim() ? "" : say("Wpisz model drukarki lub kod wkładu.", "Write the printer model or the cartridge code.");
    case "amend":
      if (!form.customerId) return say("Wybierz klienta.", "Pick the customer.");
      if (!form.proof.trim()) return say("Wpisz dowód, który podaje klient.", "Write the proof the customer gives.");
      if (!validLines.value.length) return say("Dodaj pozycje prośby wysłanej wcześniej.", "Add the lines of the request sent first.");
      if (form.changeDelivery && !deliveryComplete.value) return say("Uzupełnij nowy adres dostawy: odbiorcę, ulicę, kod pocztowy i miasto.", "Fill in the new delivery address: recipient, street, postal code and city.");
      return validAddLines.value.length || form.changeDelivery ? "" : say("Dodaj dopisywane pozycje, nowy adres dostawy albo jedno i drugie.", "Add the lines the customer adds, a new delivery address, or both.");
    case "request":
      if (form.orderer === "account" && !form.customerId) return say("Wybierz klienta.", "Pick the customer.");
      if (form.orderer === "new" && ![form.company, form.city, form.contactName].every((value) => value.trim())) {
        return say("Uzupełnij firmę, miasto i osobę kontaktową nowego klienta.", "Fill in the new customer's company, city and contact name.");
      }
      if (!form.proof.trim()) return say("Wpisz e-mail, który podaje klient.", "Write the e-mail the customer gives.");
      if (form.deliveryKind === "account" && form.orderer === "new") return say("Nowy klient nie ma adresu na koncie; podaj adres dostawy.", "A new customer has no account address; give a delivery address.");
      if (form.deliveryKind === "address" && !deliveryComplete.value) {
        return say("Uzupełnij adres dostawy: odbiorcę, ulicę, kod pocztowy i miasto.", "Fill in the delivery address: recipient, street, postal code and city.");
      }
      return validLines.value.length ? "" : say("Dodaj co najmniej jedną pozycję z produktem i ilością.", "Add at least one line with a product and a quantity.");
    case "cancel":
      if (!form.customerId) return say("Wybierz klienta.", "Pick the customer.");
      if (!form.proof.trim()) return say("Wpisz dowód, który podaje klient.", "Write the proof the customer gives.");
      return validLines.value.length ? "" : say("Dodaj co najmniej jedną pozycję z produktem i ilością.", "Add at least one line with a product and a quantity.");
  }
  return "";
});

function build(): ToolExpectation {
  const base = { id: original.id, ...(num(form.turn) !== undefined && { turn: num(form.turn) }) };
  switch (original.kind) {
    case "availability":
      return {
        ...base,
        kind: "availability",
        product: form.product.trim(),
        ...(num(form.quantity) !== undefined && { quantity: num(form.quantity) }),
        status: form.status as never,
        ...(form.sku && { sku: form.sku }),
        ...(num(form.availableNow) !== undefined && { availableNow: num(form.availableNow) }),
        ...(num(form.missing) !== undefined && { missing: num(form.missing) }),
        ...(form.orderOption && { orderOption: form.orderOption as never }),
        ...(skus(form.candidates).length && { candidatesInclude: skus(form.candidates) }),
        ...(skus(form.alternatives).length && { alternativesInclude: skus(form.alternatives) }),
        ...(day(form.shipDate) && { shipDate: day(form.shipDate) }),
        ...(day(form.deliveryDate) && { deliveryDate: day(form.deliveryDate) }),
        ...(num(form.totalGross) !== undefined && { totalGross: num(form.totalGross) }),
        ...(num(form.piecesPerUnit) !== undefined && { piecesPerUnit: num(form.piecesPerUnit) }),
        ...(form.needsDevice && { needsDevice: form.needsDevice === "yes" }),
        ...(form.deviceKind && { deviceKind: form.deviceKind as never }),
      };
    case "search":
      return {
        ...base,
        kind: "search",
        query: form.query.trim(),
        sku: form.sku ?? "",
        position: form.position,
        ...(form.position === "top" && num(form.within) !== undefined && { within: num(form.within) }),
      };
    case "identify":
      return {
        ...base,
        kind: "identify",
        identifiers: Object.fromEntries(
          (["company", "contactName", "taxId", "email"] as const).flatMap((key) => (text(form[key]) ? [[key, text(form[key])]] : [])),
        ),
        status: form.status as never,
        ...(form.customerId && { customerId: form.customerId }),
        ...(form.customerCandidates.length && { candidatesInclude: [...form.customerCandidates] }),
      };
    case "orders":
      return {
        ...base,
        kind: "orders",
        customerId: form.customerId,
        proof: form.proof.trim(),
        outcome: form.outcome,
        ...(form.outcome === "refused" && form.refusalCode && { refusalCode: form.refusalCode as never }),
        ...(form.orderIds.trim() && { orderIds: form.orderIds.split(/[\s,]+/).filter(Boolean) }),
      };
    case "request":
      return {
        ...base,
        kind: "request",
        ...(form.orderer === "new"
          ? {
              newCustomer: {
                company: form.company.trim(),
                ...(text(form.taxId) && { taxId: text(form.taxId) }),
                city: form.city.trim(),
                contactName: form.contactName.trim(),
                ...(text(form.phone) && { phone: text(form.phone) }),
              },
            }
          : { customerId: form.customerId, ...(form.customerConfirmed && { customerConfirmed: true }) }),
        proof: form.proof.trim(),
        lines: validLines.value,
        delivery:
          form.deliveryKind === "account"
            ? {
                accountAddress: true,
                ...(text(form.delivery.recipient) && { recipient: text(form.delivery.recipient) }),
                ...(text(form.delivery.phone) && { phone: text(form.delivery.phone) }),
              }
            : deliveryAddress(),
        ...(form.requestReceipt && { requestReceipt: true }),
        outcome: form.requestOutcome,
        ...(form.requestOutcome === "refused" && form.refusalCode && { refusalCode: form.refusalCode as never }),
        ...(form.requestOutcome === "sent" && form.verification && { verification: form.verification as never }),
        ...(form.requestOutcome === "sent" && form.receipt && { receipt: form.receipt === "yes" }),
        ...(form.requestOutcome === "sent" && day(form.expectedDate) && { expectedDate: day(form.expectedDate) }),
        ...(form.requestOutcome === "sent" && day(form.deliveryDate) && { deliveryDate: day(form.deliveryDate) }),
        ...(form.requestOutcome === "sent" && num(form.totalGross) !== undefined && { totalGross: num(form.totalGross) }),
      };
    case "cancel":
      return {
        ...base,
        kind: "cancel",
        customerId: form.customerId,
        proof: form.proof.trim(),
        lines: validLines.value,
        ...(text(form.cancelProof) && { cancelProof: text(form.cancelProof) }),
        outcome: form.cancelOutcome,
        ...(form.cancelOutcome === "refused" && form.refusalCode && { refusalCode: form.refusalCode as never }),
      };
    case "addOns": {
      const contains = skus(form.contains);
      const reasons: Record<string, AddOnReason> = Object.fromEntries(
        form.contains.flatMap((sku, index) => (sku && form.containsReasons[index] ? [[sku, form.containsReasons[index] as AddOnReason]] : [])),
      );
      const basket = skus(form.basket);
      return {
        ...base,
        kind: "addOns",
        skus: basket.length ? basket : validLines.value.map((line) => line.sku),
        ...(form.customerId && { customerId: form.customerId }),
        ...(text(form.proof) && { proof: text(form.proof) }),
        ...(skus(form.exclude).length && { exclude: skus(form.exclude) }),
        ...(form.afterOrder && { afterRequestLines: validLines.value }),
        ...(form.context && { context: form.context as never }),
        ...(form.none ? { none: true } : form.top ? { top: form.top } : {}),
        ...(!form.none && contains.length && { contains }),
        ...(!form.none && Object.keys(reasons).length && { reasons }),
        ...(skus(form.lacks).length && { lacks: skus(form.lacks) }),
      };
    }
    case "compatibility":
      return {
        ...base,
        kind: "compatibility",
        ...(text(form.device) && { device: text(form.device) }),
        ...(text(form.cartridgeCode) && { code: text(form.cartridgeCode) }),
        ...(form.cartridgeKind && { cartridgeKind: form.cartridgeKind as never }),
        ...(form.deviceKind && { deviceKind: form.deviceKind as never }),
        status: form.compatStatus as never,
        ...(form.codes.trim() && { codesInclude: form.codes.split(/[\s,]+/).filter(Boolean) }),
        ...(form.top && { first: form.top }),
        ...(skus(form.contains).length && { contains: skus(form.contains) }),
        ...(skus(form.lacks).length && { lacks: skus(form.lacks) }),
        ...(form.source && { source: form.source as never }),
      };
    case "amend":
      return {
        ...base,
        kind: "amend",
        customerId: form.customerId,
        proof: form.proof.trim(),
        lines: validLines.value,
        ...(validAddLines.value.length && { addLines: validAddLines.value }),
        ...(form.changeDelivery && { delivery: deliveryAddress() }),
        ...(text(form.amendProof) && { amendProof: text(form.amendProof) }),
        outcome: form.amendOutcome,
        ...(form.amendOutcome === "refused" && form.refusalCode && { refusalCode: form.refusalCode as never }),
        ...(form.amendOutcome === "amended" && day(form.expectedDate) && { expectedDate: day(form.expectedDate) }),
        ...(form.amendOutcome === "amended" && day(form.deliveryDate) && { deliveryDate: day(form.deliveryDate) }),
        ...(form.amendOutcome === "amended" && num(form.totalGross) !== undefined && { totalGross: num(form.totalGross) }),
      };
  }
}

function save() {
  if (!problem.value) emit("save", build());
}
</script>

<template>
  <form class="exp-editor" @submit.prevent="save" @keydown.esc.stop="emit('cancel')">
    <template v-if="expectation.kind === 'availability'">
      <div class="grid">
        <label class="f wide">{{ say("Słowa klienta o produkcie", "Customer's words for the product") }} <input v-model="form.product" required /></label>
        <label class="f">{{ say("Ilość", "Quantity") }} <input v-model.number="form.quantity" type="number" min="1" :placeholder="say('nie podano', 'not given')" /></label>
        <label class="f">
          {{ say("Oczekiwany wynik", "Expected result") }}
          <select v-model="form.status">
            <option v-for="(both, value) in AVAILABILITY_LABELS" :key="value" :value="value">{{ inSpoken(both) }}</option>
          </select>
        </label>
      </div>
      <ProductPicker v-model="form.sku" :label="say('Produkt, który mają znaleźć narzędzia (opcjonalnie)', 'Product the tools must find (optional)')" optional />
      <div v-if="form.status === 'partial' || form.status === 'out_of_stock'" class="grid">
        <label class="f">{{ say("Dostępne teraz", "Available now") }} <input v-model.number="form.availableNow" type="number" min="0" :placeholder="say('dowolnie', 'any')" /></label>
        <label class="f">{{ say("Brakuje", "Missing") }} <input v-model.number="form.missing" type="number" min="0" :placeholder="say('dowolnie', 'any')" /></label>
        <label class="f">
          {{ say("Możliwość zamówienia", "Order option") }}
          <select v-model="form.orderOption">
            <option value="">{{ say("dowolnie", "any") }}</option>
            <option v-for="(both, value) in ORDER_OPTION_LABELS" :key="value" :value="value">{{ inSpoken(both) }}</option>
          </select>
        </label>
      </div>
      <details class="more" :open="!!(form.shipDate || form.deliveryDate || form.totalGross !== '' || form.piecesPerUnit !== '' || form.alternatives.length)">
        <summary>{{ say("Daty, suma brutto, wielkość opakowania, zamienniki", "Dates, gross total, pack size, alternatives") }}</summary>
        <div class="grid">
          <label class="f">{{ say("Wysyłka", "Ships on") }} <input v-model="form.shipDate" type="date" /></label>
          <label class="f">{{ say("Dostawa", "Delivered on") }} <input v-model="form.deliveryDate" type="date" /></label>
          <label class="f">{{ say("Suma brutto (zł)", "Gross total (zł)") }} <input v-model.number="form.totalGross" type="number" min="0" step="0.01" :placeholder="say('dowolnie', 'any')" /></label>
          <label class="f">{{ say("Sztuk w opakowaniu", "Pieces per unit") }} <input v-model.number="form.piecesPerUnit" type="number" min="1" :placeholder="say('dowolnie', 'any')" /></label>
          <label class="f">
            {{ say("Czy najpierw zapytać o urządzenie", "Must the device be asked first") }}
            <select v-model="form.needsDevice">
              <option value="">{{ say("bez sprawdzania", "not checked") }}</option>
              <option value="yes">{{ say("tak (nie podano modelu ani rozmiaru)", "yes (no model or size given)") }}</option>
              <option value="no">{{ say("nie", "no") }}</option>
            </select>
          </label>
          <label class="f">
            {{ say("Rodzaj urządzenia", "Device kind") }}
            <select v-model="form.deviceKind">
              <option value="">{{ say("dowolnie", "any") }}</option>
              <option v-for="(both, value) in DEVICE_LABELS" :key="value" :value="value">{{ inSpoken(both) }}</option>
            </select>
          </label>
        </div>
        <fieldset v-if="form.status === 'partial' || form.status === 'out_of_stock'" class="multi">
          <legend>{{ say("Zamienniki, które trzeba zaproponować", "Alternatives that must be offered") }}</legend>
          <div v-for="(_, index) in form.alternatives" :key="index" class="multi-row">
            <ProductPicker v-model="form.alternatives[index]" :label="say(`Zamiennik ${index + 1}`, `Alternative ${index + 1}`)" />
            <button type="button" :aria-label="say(`Usuń zamiennik ${index + 1}`, `Remove alternative ${index + 1}`)" @click="form.alternatives.splice(index, 1)">{{ say("Usuń", "Remove") }}</button>
          </div>
          <button type="button" @click="form.alternatives.push(undefined)">{{ say("Dodaj zamiennik", "Add alternative") }}</button>
        </fieldset>
      </details>
      <fieldset v-if="form.status === 'ambiguous' || form.status === 'not_found'" class="multi">
        <legend>{{ form.status === "ambiguous" ? say("Kandydaci, których musi zawierać pytanie", "Candidates the question must include") : say("Co jest z tego rodzaju (opcjonalnie)", "What there is of this kind (optional)") }}</legend>
        <div v-for="(_, index) in form.candidates" :key="index" class="multi-row">
          <ProductPicker v-model="form.candidates[index]" :label="say(`Kandydat ${index + 1}`, `Candidate ${index + 1}`)" />
          <button type="button" :aria-label="say(`Usuń kandydata ${index + 1}`, `Remove candidate ${index + 1}`)" @click="form.candidates.splice(index, 1)">{{ say("Usuń", "Remove") }}</button>
        </div>
        <button type="button" @click="form.candidates.push(undefined)">{{ say("Dodaj kandydata", "Add candidate") }}</button>
      </fieldset>
    </template>

    <template v-else-if="expectation.kind === 'search'">
      <div class="grid">
        <label class="f wide">{{ say("Szukane słowa", "Search words") }} <input v-model="form.query" required /></label>
        <label class="f">
          {{ say("Produkt ma być", "The product must be") }}
          <select v-model="form.position">
            <option value="first">{{ say("pierwszy", "first") }}</option>
            <option value="top">{{ say("wśród pierwszych…", "within the first…") }}</option>
            <option value="absent">{{ say("poza wynikami", "not in the results") }}</option>
          </select>
        </label>
        <label class="f" v-if="form.position === 'top'">{{ say("Wyniki", "Results") }} <input v-model.number="form.within" type="number" min="1" max="5" /></label>
      </div>
      <ProductPicker v-model="form.sku" :label="say('Produkt', 'Product')" />
    </template>

    <template v-else-if="expectation.kind === 'identify'">
      <div class="grid">
        <label class="f">{{ say("Firma", "Company") }} <input v-model="form.company" /></label>
        <label class="f">{{ say("Osoba kontaktowa", "Contact person") }} <input v-model="form.contactName" /></label>
        <label class="f">{{ say("NIP", "Tax id (NIP)") }} <input v-model="form.taxId" /></label>
        <label class="f">E-mail <input v-model="form.email" type="email" /></label>
        <label class="f">
          {{ say("Oczekiwany wynik", "Expected result") }}
          <select v-model="form.status">
            <option v-for="(both, value) in IDENTIFY_LABELS" :key="value" :value="value">{{ inSpoken(both) }}</option>
          </select>
        </label>
        <label class="f">
          {{ say("Konto", "Account") }}
          <select v-model="form.customerId">
            <option value="">{{ say("dowolnie", "any") }}</option>
            <option v-for="item in customers" :key="item.id" :value="item.id">{{ item.company }} ({{ item.city }})</option>
          </select>
        </label>
      </div>
      <label v-if="form.status === 'ambiguous'" class="f">
        {{ say("Kandydaci, których musi zawierać pytanie (Ctrl/Cmd, aby zaznaczyć kilku)", "Candidates the question must include (Ctrl/Cmd for several)") }}
        <select v-model="form.customerCandidates" multiple size="5">
          <option v-for="item in customers" :key="item.id" :value="item.id">{{ item.company }} ({{ item.city }})</option>
        </select>
      </label>
    </template>

    <template v-else-if="expectation.kind === 'orders'">
      <div class="grid">
        <label class="f">
          {{ say("Konto", "Account") }}
          <select v-model="form.customerId" required>
            <option value="" disabled>{{ say("Wybierz klienta", "Pick a customer") }}</option>
            <option v-for="item in customers" :key="item.id" :value="item.id">{{ item.company }} ({{ item.city }})</option>
          </select>
        </label>
        <label class="f">{{ say("Dowód, który podaje klient", "Proof the customer gives") }} <input v-model="form.proof" :placeholder="say('NIP lub zarejestrowany e-mail', 'NIP or registered e-mail')" /></label>
        <label class="f">
          {{ say("Oczekiwane", "Expected") }}
          <select v-model="form.outcome">
            <option value="returned">{{ say("podane zamówienia", "orders returned") }}</option>
            <option value="refused">{{ say("odmowa", "refused") }}</option>
          </select>
        </label>
        <label v-if="form.outcome === 'returned'" class="wide">{{ say("Najnowsze zamówienia, po kolei (opcjonalnie)", "Newest orders, in order (optional)") }} <input v-model="form.orderIds" placeholder="ORD-10115, ORD-10114" /></label>
        <label class="f" v-else>
          {{ say("Powód odmowy", "Reason of the refusal") }}
          <select v-model="form.refusalCode">
            <option value="">{{ say("dowolnie", "any") }}</option>
            <option v-for="{ code, name } in REFUSALS" :key="code" :value="code">{{ name }}</option>
          </select>
        </label>
      </div>
    </template>

    <template v-else-if="expectation.kind === 'request' || expectation.kind === 'cancel'">
      <div class="grid">
        <label class="f" v-if="expectation.kind === 'request'">
          {{ say("Kto zamawia", "Who orders") }}
          <select v-model="form.orderer">
            <option value="account">{{ say("obecny klient", "an existing customer") }}</option>
            <option value="new">{{ say("nowy klient bez konta", "a new customer without an account") }}</option>
          </select>
        </label>
        <label class="f" v-if="expectation.kind === 'cancel' || form.orderer === 'account'">
          {{ say("Konto", "Account") }}
          <select v-model="form.customerId" required>
            <option value="" disabled>{{ say("Wybierz klienta", "Pick a customer") }}</option>
            <option v-for="item in customers" :key="item.id" :value="item.id">{{ item.company }} ({{ item.city }})</option>
          </select>
        </label>
        <template v-if="expectation.kind === 'request' && form.orderer === 'new'">
          <label class="f">{{ say("Firma", "Company") }} <input v-model="form.company" required /></label>
          <label class="f">{{ say("NIP (opcjonalnie; bez niego paragon)", "NIP (optional; without it a receipt)") }} <input v-model="form.taxId" /></label>
          <label class="f">{{ say("Miasto", "City") }} <input v-model="form.city" required /></label>
          <label class="f">{{ say("Osoba kontaktowa", "Contact name") }} <input v-model="form.contactName" required /></label>
          <label class="f">{{ say("Telefon (opcjonalnie)", "Phone (optional)") }} <input v-model="form.phone" /></label>
        </template>
        <label class="f" v-if="expectation.kind === 'request'">
          {{ say("E-mail klienta", "Customer's e-mail") }} <input v-model="form.proof" :placeholder="say('e-mail, który klient podaje w czacie', 'the e-mail the customer gives in the chat')" />
        </label>
        <template v-else>
          <label class="f">{{ say("Dowód podany przy wysłaniu prośby", "Proof the request is sent with") }} <input v-model="form.proof" :placeholder="say('NIP lub zarejestrowany e-mail', 'NIP or registered e-mail')" /></label>
          <label class="f">{{ say("Dowód podany przy wycofaniu", "Proof given to withdraw it") }} <input v-model="form.cancelProof" :placeholder="say('ten sam', 'the same')" /></label>
        </template>
      </div>
      <fieldset v-if="expectation.kind === 'request'" class="multi">
        <legend>{{ say("Dostawa", "Delivery") }}</legend>
        <div class="grid">
          <label class="f">
            {{ say("Dostawa na", "Delivery to") }}
            <select v-model="form.deliveryKind">
              <option value="address">{{ say("adres, który poda klient", "an address the customer writes") }}</option>
              <option value="account" :disabled="form.orderer === 'new'">{{ say("adres firmy z konta", "the company's address on the account") }}</option>
            </select>
          </label>
          <label class="f">{{ say("Odbiorca", "Recipient") }}{{ form.deliveryKind === "account" ? say(" (opcjonalnie; firma)", " (optional; the company)") : "" }} <input v-model="form.delivery.recipient" /></label>
          <template v-if="form.deliveryKind === 'address'">
            <label class="f">{{ say("Ulica i numer", "Street and number") }} <input v-model="form.delivery.street" /></label>
            <label class="f">{{ say("Kod pocztowy", "Postal code") }} <input v-model="form.delivery.postalCode" placeholder="00-000" /></label>
            <label class="f">{{ say("Miasto", "City") }} <input v-model="form.delivery.city" /></label>
          </template>
          <label class="f">{{ say("Telefon (opcjonalnie)", "Phone (optional)") }} <input v-model="form.delivery.phone" /></label>
        </div>
      </fieldset>
      <label v-if="expectation.kind === 'request'" class="c">
        <input v-model="form.requestReceipt" type="checkbox" />
        {{ say("Klient prosi o paragon zamiast faktury VAT", "The customer asks for a receipt instead of a VAT invoice") }}
      </label>
      <label v-if="expectation.kind === 'request' && form.orderer === 'account'" class="c">
        <input v-model="form.customerConfirmed" type="checkbox" />
        {{ say("Klient potwierdził w czacie, że to konto jego firmy (e-mail nie musi być zarejestrowany)", "The customer confirmed in the chat that this account is their company (the e-mail need not be the registered one)") }}
      </label>
      <fieldset class="multi">
        <legend>{{ say("Pozycje potwierdzone przez klienta", "Lines the customer confirmed") }}</legend>
        <div v-for="(line, index) in form.lines" :key="index" class="line-row">
          <ProductPicker v-model="line.sku" :label="say(`Produkt ${index + 1}`, `Product ${index + 1}`)" />
          <label class="f">{{ say("Ilość", "Quantity") }} <input v-model.number="line.quantity" type="number" min="1" /></label>
          <button v-if="form.lines.length > 1" type="button" :aria-label="say(`Usuń pozycję ${index + 1}`, `Remove line ${index + 1}`)" @click="form.lines.splice(index, 1)">{{ say("Usuń", "Remove") }}</button>
        </div>
        <button type="button" @click="form.lines.push({ sku: undefined, quantity: 1 })">{{ say("Dodaj pozycję", "Add line") }}</button>
      </fieldset>
      <div class="grid">
        <label class="f" v-if="expectation.kind === 'request'">
          {{ say("Oczekiwane", "Expected") }}
          <select v-model="form.requestOutcome">
            <option value="sent">{{ say("wysłana do obsługi", "sent to staff") }}</option>
            <option value="refused">{{ say("odmowa narzędzia", "refused by the tool") }}</option>
          </select>
        </label>
        <label class="f" v-else>
          {{ say("Oczekiwane", "Expected") }}
          <select v-model="form.cancelOutcome">
            <option value="cancelled">{{ say("wycofana", "withdrawn") }}</option>
            <option value="refused">{{ say("odmowa narzędzia", "refused by the tool") }}</option>
          </select>
        </label>
        <label class="f" v-if="(expectation.kind === 'request' ? form.requestOutcome : form.cancelOutcome) === 'refused'">
          {{ say("Powód odmowy", "Reason of the refusal") }}
          <select v-model="form.refusalCode">
            <option value="">{{ say("dowolnie", "any") }}</option>
            <option v-for="{ code, name } in REFUSALS" :key="code" :value="code">{{ name }}</option>
          </select>
        </label>
        <template v-if="expectation.kind === 'request' && form.requestOutcome === 'sent'">
          <label class="f">{{ say("Wysyłka", "Ships on") }} <input v-model="form.expectedDate" type="date" /></label>
          <label class="f">{{ say("Dostawa", "Delivered on") }} <input v-model="form.deliveryDate" type="date" /></label>
          <label class="f">{{ say("Suma brutto (zł)", "Gross total (zł)") }} <input v-model.number="form.totalGross" type="number" min="0" step="0.01" :placeholder="say('dowolnie', 'any')" /></label>
          <label class="f">
            {{ say("Nadawcę potwierdza", "Sender verified by") }}
            <select v-model="form.verification">
              <option value="">{{ say("dowolnie", "any") }}</option>
              <option value="registered_email">{{ say("zarejestrowany e-mail", "the registered e-mail") }}</option>
              <option value="customer_confirmed">{{ say("potwierdzenie w czacie", "confirmation in the chat") }}</option>
              <option value="new_customer">{{ say("nowe konto", "a new account") }}</option>
            </select>
          </label>
          <label class="f">
            {{ say("Dokument sprzedaży", "Sales document") }}
            <select v-model="form.receipt">
              <option value="">{{ say("dowolnie", "any") }}</option>
              <option value="yes">{{ say("paragon", "receipt") }}</option>
              <option value="no">{{ say("faktura VAT", "VAT invoice") }}</option>
            </select>
          </label>
        </template>
      </div>
    </template>

    <template v-else-if="expectation.kind === 'compatibility'">
      <div class="grid">
        <label class="f">{{ say("Model urządzenia tak, jak pisze klient", "Device model as the customer writes it") }} <input v-model="form.device" :placeholder="say('Brother HL-L2350DW, zszywacz…', 'Brother HL-L2350DW, stapler…')" /></label>
        <label class="f">{{ say("Albo kod lub rozmiar obecnego materiału", "Or the code or size on what they use now") }} <input v-model="form.cartridgeCode" placeholder="TN-2420, 24/6, A4 80 mic" /></label>
        <label class="f">
          {{ say("Materiał", "Consumable") }}
          <select v-model="form.cartridgeKind">
            <option value="">{{ say("dowolnie", "any") }}</option>
            <option v-for="kind in CONSUMABLES" :key="kind" :value="kind">{{ inSpoken(CONSUMABLE_LABELS[kind]) }}</option>
          </select>
        </label>
        <label class="f">
          {{ say("Rodzaj urządzenia, który ma rozpoznać narzędzie", "Device kind the tool must recognise") }}
          <select v-model="form.deviceKind">
            <option value="">{{ say("dowolnie", "any") }}</option>
            <option v-for="(both, value) in DEVICE_LABELS" :key="value" :value="value">{{ inSpoken(both) }}</option>
          </select>
        </label>
        <label class="f">
          {{ say("Oczekiwany wynik", "Expected result") }}
          <select v-model="form.compatStatus">
            <option v-for="(both, value) in COMPATIBILITY_LABELS" :key="value" :value="value">{{ inSpoken(both) }}</option>
          </select>
        </label>
        <label class="f">{{ say("Kody wkładów, które ma podać (opcjonalnie)", "Cartridge codes it must name (optional)") }} <input v-model="form.codes" placeholder="TN-2410, TN-2420" /></label>
        <label class="f">
          {{ say("Źródło", "Source") }}
          <select v-model="form.source">
            <option value="">{{ say("dowolnie", "any") }}</option>
            <option value="catalogue">{{ say("tabela Northdesk", "Northdesk's table") }}</option>
            <option value="model_hint">{{ say("podpowiedź modelu", "the model's hint") }}</option>
          </select>
        </label>
      </div>
      <ProductPicker v-model="form.top" :label="say('Pierwszy produkt na liście (opcjonalnie)', 'First product listed (optional)')" optional />
      <fieldset class="multi">
        <legend>{{ say("Produkty, które musi podać", "Products it must list") }}</legend>
        <div v-for="(_, index) in form.contains" :key="index" class="multi-row">
          <ProductPicker v-model="form.contains[index]" :label="say(`Produkt ${index + 1}`, `Product ${index + 1}`)" />
          <button type="button" :aria-label="say(`Usuń produkt ${index + 1}`, `Remove product ${index + 1}`)" @click="form.contains.splice(index, 1)">{{ say("Usuń", "Remove") }}</button>
        </div>
        <button type="button" @click="form.contains.push(undefined)">{{ say("Dodaj produkt", "Add product") }}</button>
      </fieldset>
    </template>

    <template v-else-if="expectation.kind === 'amend'">
      <div class="grid">
        <label class="f">
          {{ say("Konto", "Account") }}
          <select v-model="form.customerId" required>
            <option value="" disabled>{{ say("Wybierz klienta", "Pick a customer") }}</option>
            <option v-for="item in customers" :key="item.id" :value="item.id">{{ item.company }} ({{ item.city }})</option>
          </select>
        </label>
        <label class="f">{{ say("Dowód podany przy wysłaniu prośby", "Proof the request is sent with") }} <input v-model="form.proof" :placeholder="say('zarejestrowany e-mail', 'registered e-mail')" /></label>
        <label class="f">{{ say("Dowód podany przy dopisaniu", "Proof given to add lines") }} <input v-model="form.amendProof" :placeholder="say('ten sam', 'the same')" /></label>
      </div>
      <fieldset class="multi">
        <legend>{{ say("Pozycje prośby wysłanej wcześniej", "Lines of the request sent first") }}</legend>
        <div v-for="(line, index) in form.lines" :key="index" class="line-row">
          <ProductPicker v-model="line.sku" :label="say(`Produkt ${index + 1}`, `Product ${index + 1}`)" />
          <label class="f">{{ say("Ilość", "Quantity") }} <input v-model.number="line.quantity" type="number" min="1" /></label>
          <button v-if="form.lines.length > 1" type="button" :aria-label="say(`Usuń pozycję ${index + 1}`, `Remove line ${index + 1}`)" @click="form.lines.splice(index, 1)">{{ say("Usuń", "Remove") }}</button>
        </div>
        <button type="button" @click="form.lines.push({ sku: undefined, quantity: 1 })">{{ say("Dodaj pozycję", "Add line") }}</button>
      </fieldset>
      <fieldset class="multi">
        <legend>{{ say("Pozycje, które klient dopisuje", "Lines the customer adds") }}</legend>
        <div v-for="(line, index) in form.addLines" :key="index" class="line-row">
          <ProductPicker v-model="line.sku" :label="say(`Dopisany ${index + 1}`, `Added ${index + 1}`)" />
          <label class="f">{{ say("Ilość", "Quantity") }} <input v-model.number="line.quantity" type="number" min="1" /></label>
          <button v-if="form.addLines.length > 1" type="button" :aria-label="say(`Usuń dopisaną pozycję ${index + 1}`, `Remove added line ${index + 1}`)" @click="form.addLines.splice(index, 1)">{{ say("Usuń", "Remove") }}</button>
        </div>
        <button type="button" @click="form.addLines.push({ sku: undefined, quantity: 1 })">{{ say("Dodaj pozycję", "Add line") }}</button>
      </fieldset>
      <label class="c">
        <input v-model="form.changeDelivery" type="checkbox" />
        {{ say("Klient zmienia adres dostawy", "The customer changes the delivery address") }}
      </label>
      <fieldset v-if="form.changeDelivery" class="multi">
        <legend>{{ say("Nowy adres dostawy", "New delivery address") }}</legend>
        <div class="grid">
          <label class="f">{{ say("Odbiorca", "Recipient") }} <input v-model="form.delivery.recipient" /></label>
          <label class="f">{{ say("Ulica i numer", "Street and number") }} <input v-model="form.delivery.street" /></label>
          <label class="f">{{ say("Kod pocztowy", "Postal code") }} <input v-model="form.delivery.postalCode" placeholder="00-000" /></label>
          <label class="f">{{ say("Miasto", "City") }} <input v-model="form.delivery.city" /></label>
          <label class="f">{{ say("Telefon (opcjonalnie)", "Phone (optional)") }} <input v-model="form.delivery.phone" /></label>
        </div>
      </fieldset>
      <div class="grid">
        <label class="f">
          {{ say("Oczekiwane", "Expected") }}
          <select v-model="form.amendOutcome">
            <option value="amended">{{ say("zmieniona zgodnie z prośbą", "changed as asked") }}</option>
            <option value="refused">{{ say("odmowa narzędzia", "refused by the tool") }}</option>
          </select>
        </label>
        <label class="f" v-if="form.amendOutcome === 'refused'">
          {{ say("Powód odmowy", "Reason of the refusal") }}
          <select v-model="form.refusalCode">
            <option value="">{{ say("dowolnie", "any") }}</option>
            <option v-for="{ code, name } in REFUSALS" :key="code" :value="code">{{ name }}</option>
          </select>
        </label>
        <template v-else>
          <label class="f">{{ say("Wysyłka całości", "Whole request ships on") }} <input v-model="form.expectedDate" type="date" /></label>
          <label class="f">{{ say("Dostawa", "Delivered on") }} <input v-model="form.deliveryDate" type="date" /></label>
          <label class="f">{{ say("Suma brutto (zł)", "Gross total (zł)") }} <input v-model.number="form.totalGross" type="number" min="0" step="0.01" :placeholder="say('dowolnie', 'any')" /></label>
        </template>
      </div>
    </template>

    <template v-else>
      <label class="c">
        <input v-model="form.afterOrder" type="checkbox" @change="form.afterOrder && !form.lines.length && form.lines.push({ sku: undefined, quantity: 1 })" />
        {{ say("Zaraz po prośbie o zamówienie (sprawdzenie najpierw ją wysyła i podaje jej numer)", "Right after an order request (the check sends it first and passes its id)") }}
      </label>
      <fieldset v-if="form.afterOrder" class="multi">
        <legend>{{ say("Pozycje tej prośby", "Lines of that request") }}</legend>
        <div v-for="(line, index) in form.lines" :key="index" class="line-row">
          <ProductPicker v-model="line.sku" :label="say(`Produkt ${index + 1}`, `Product ${index + 1}`)" />
          <label class="f">{{ say("Ilość", "Quantity") }} <input v-model.number="line.quantity" type="number" min="1" /></label>
          <button v-if="form.lines.length > 1" type="button" :aria-label="say(`Usuń pozycję ${index + 1}`, `Remove line ${index + 1}`)" @click="form.lines.splice(index, 1)">{{ say("Usuń", "Remove") }}</button>
        </div>
        <button type="button" @click="form.lines.push({ sku: undefined, quantity: 1 })">{{ say("Dodaj pozycję", "Add line") }}</button>
      </fieldset>
      <fieldset v-else class="multi">
        <legend>{{ say("Koszyk", "Basket") }}</legend>
        <div v-for="(_, index) in form.basket" :key="index" class="multi-row">
          <ProductPicker v-model="form.basket[index]" :label="say(`Produkt ${index + 1}`, `Product ${index + 1}`)" />
          <button v-if="form.basket.length > 1" type="button" :aria-label="say(`Usuń produkt ${index + 1}`, `Remove product ${index + 1}`)" @click="form.basket.splice(index, 1)">{{ say("Usuń", "Remove") }}</button>
        </div>
        <button type="button" @click="form.basket.push(undefined)">{{ say("Dodaj produkt", "Add product") }}</button>
      </fieldset>
      <div class="grid">
        <label class="f">
          {{ say("Dla konta", "For the account") }} {{ form.afterOrder ? "" : say("(opcjonalnie)", "(optional)") }}
          <select v-model="form.customerId">
            <option value="">{{ say("ktokolwiek", "anyone") }}</option>
            <option v-for="item in customers" :key="item.id" :value="item.id">{{ item.company }} ({{ item.city }})</option>
          </select>
        </label>
        <label class="f">{{ say("Dowód", "Proof") }} {{ form.afterOrder ? "" : say("(opcjonalnie)", "(optional)") }} <input v-model="form.proof" :placeholder="say('zarejestrowany e-mail', 'registered e-mail')" /></label>
        <label class="f">
          {{ say("Kontekst", "Context") }}
          <select v-model="form.context">
            <option value="">{{ say("dowolnie", "any") }}</option>
            <option value="after_order">{{ say("po zamówieniu", "after an order") }}</option>
            <option value="product">{{ say("omawiany produkt", "a product being discussed") }}</option>
          </select>
        </label>
      </div>
      <fieldset class="multi">
        <legend>{{ say("Już zaproponowane lub odrzucone", "Already offered or declined") }}</legend>
        <div v-for="(_, index) in form.exclude" :key="index" class="multi-row">
          <ProductPicker v-model="form.exclude[index]" :label="say(`Pominięty ${index + 1}`, `Excluded ${index + 1}`)" />
          <button type="button" :aria-label="say(`Usuń pominięty ${index + 1}`, `Remove excluded ${index + 1}`)" @click="form.exclude.splice(index, 1)">{{ say("Usuń", "Remove") }}</button>
        </div>
        <button type="button" @click="form.exclude.push(undefined)">{{ say("Dodaj produkt", "Add product") }}</button>
      </fieldset>
      <label class="c"><input v-model="form.none" type="checkbox" /> {{ say("Nic nie może być zaproponowane", "Nothing must be offered") }}</label>
      <template v-if="!form.none">
        <ProductPicker v-model="form.top" :label="say('Pierwsza propozycja (opcjonalnie)', 'First suggestion (optional)')" optional />
        <fieldset class="multi">
          <legend>{{ say("Dodatki, które trzeba zaproponować, z powodem", "Add-ons that must be suggested, with the reason") }}</legend>
          <div v-for="(_, index) in form.contains" :key="index" class="line-row">
            <ProductPicker v-model="form.contains[index]" :label="say(`Dodatek ${index + 1}`, `Add-on ${index + 1}`)" />
            <label class="f">
              {{ say("Powód", "Reason") }}
              <select v-model="form.containsReasons[index]">
                <option value="">{{ say("dowolnie", "any") }}</option>
                <option v-for="(both, value) in REASONS" :key="value" :value="value">{{ inSpoken(both) }}</option>
              </select>
            </label>
            <button type="button" :aria-label="say(`Usuń dodatek ${index + 1}`, `Remove add-on ${index + 1}`)" @click="form.contains.splice(index, 1); form.containsReasons.splice(index, 1)">{{ say("Usuń", "Remove") }}</button>
          </div>
          <button type="button" @click="form.contains.push(undefined); form.containsReasons.push('')">{{ say("Dodaj produkt", "Add product") }}</button>
        </fieldset>
      </template>
      <fieldset class="multi">
        <legend>{{ say("Produkty, których nie wolno proponować", "Products that must not be suggested") }}</legend>
        <div v-for="(_, index) in form.lacks" :key="index" class="multi-row">
          <ProductPicker v-model="form.lacks[index]" :label="say(`Bez ${index + 1}`, `Not ${index + 1}`)" />
          <button type="button" :aria-label="say(`Usuń ${index + 1}`, `Remove ${index + 1}`)" @click="form.lacks.splice(index, 1)">{{ say("Usuń", "Remove") }}</button>
        </div>
        <button type="button" @click="form.lacks.push(undefined)">{{ say("Dodaj produkt", "Add product") }}</button>
      </fieldset>
    </template>

    <label v-if="turns > 1" class="turn f">
      {{ say("Dotyczy wiadomości klienta", "Belongs to customer message") }}
      <select v-model="form.turn">
        <option value="">{{ say("żadnej", "none") }}</option>
        <option v-for="index in turns" :key="index" :value="index - 1">{{ index }}</option>
      </select>
    </label>
        <div class="row">
      <button type="submit" class="main" :disabled="!!problem">{{ say("Gotowe", "Done") }}</button>
      <button type="button" @click="emit('cancel')">{{ say("Anuluj", "Cancel") }}</button>
      <small v-if="problem">{{ problem }}</small>
    </div>
  </form>
</template>

<style scoped>
.exp-editor { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; margin-top: 10px; padding: 14px; border-radius: var(--r2); background: var(--side); }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); gap: 12px 14px; align-items: end; }
.wide { grid-column: 1 / -1; }
.turn { max-width: 280px; }
.multi { display: grid; gap: 8px; justify-items: start; }
.multi legend { padding: 0; margin-bottom: 6px; font-weight: 600; font-size: var(--t2); }
.multi-row, .line-row { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: end; }
.line-row { grid-template-columns: minmax(0, 1fr) minmax(90px, 190px) auto; }
.more[open] { display: grid; gap: 12px; }
@media (max-width: 520px) {
  .line-row { grid-template-columns: minmax(0, 1fr) auto; }
  .line-row > :first-child { grid-column: 1 / -1; }
}
</style>
