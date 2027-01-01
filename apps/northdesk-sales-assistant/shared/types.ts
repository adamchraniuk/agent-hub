import type { AgentGraph, GraphHop } from "agent-graph";
export type AppConfig = {
  chatAvailable: boolean;
  acceptsSkills?: boolean;
};

export type Product = {
  sku: string;
  name: string;
  /** Polish name, as customers say it. */
  namePl: string;
  /** Extra search words in Polish and English: synonyms and everyday names. */
  keywords: string[];
  category: string;
  /** What one unit of quantity is, e.g. "ream", "box of 50", "piece". */
  unit: string;
  /** The same unit in Polish, e.g. "ryza (500 ark.)". */
  unitPl: string;
  /** Net price per unit in PLN. */
  unitPrice: number;
  /** For toners, inks and drums: the manufacturer's cartridge code this product is or replaces. */
  cartridgeCode?: string;
  /** For toners, inks and drums: `original` is the device maker's own cartridge, `compatible` a replacement by another maker. */
  cartridgeType?: "original" | "compatible";
  /**
   * A consumable that works only with a matching device: the device kind and the code or size that must match
   * (printer/TN-2420, stapler/24/6, laminator/A4 80 mic). For cartridges `code` equals `cartridgeCode`.
   */
  fitsDevice?: { kind: DeviceKind; code: string };
  /** Used up and bought again (paper, toner, staples); absent on equipment, which is never offered for reordering. */
  consumable?: boolean;
};

export type StockRecord = {
  sku: string;
  /** Units physically in the warehouse at the last count. */
  onHand: number;
  /** Units already promised to open orders. */
  reserved: number;
  lastCountedAt: string;
  restock?: { date: string; quantity: number };
};

export type StockItem = Product &
  StockRecord & {
    /** What a sales rep may promise: onHand minus reserved, never below zero. */
    available: number;
    /** Reserved units that the last count does not cover; zero when stock covers reservations. */
    shortfall: number;
  };

export type StockRequest = {
  id: string;
  sku: string;
  productName: string;
  reason: string;
  status: "open" | "resolved";
  createdAt: string;
  resolution?: { previousOnHand: number; countedOnHand: number; resolvedAt: string };
};

export type Customer = {
  id: string;
  company: string;
  /** Empty for an account created in the chat without one; such a customer gets receipts, not invoices. */
  taxId: string;
  city: string;
  /** The company's registered address; `city` above is the same city. Absent on an account created in the chat. */
  address?: { street: string; postalCode: string };
  contact: { name: string; email: string; phone: string };
  customerSince: string;
  /** Set on an account created in the chat when someone without one sent an order request; when it was created. */
  createdFromChat?: string;
};

export type OrderStatus = "processing" | "packed" | "shipped" | "delivered" | "cancelled";

/** `namePl` is filled in by the chat tools from the catalogue; stored orders carry only the English name. */
export type OrderLine = { sku: string; name: string; namePl?: string; quantity: number; unitPrice: number };

export type Order = {
  id: string;
  customerId: string;
  placedAt: string;
  status: OrderStatus;
  lines: OrderLine[];
  /** Net total in PLN. */
  total: number;
};

/** What a customer may see of a product: no physical count, reservations, count dates or shortfall. */
export type CatalogueItem = {
  sku: string;
  name: string;
  namePl: string;
  category: string;
  unit: string;
  unitPl: string;
  /** Pieces in one unit when the unit is a pack ("pudełko (50 szt.)" → 50); absent when a unit is one piece or one ream. */
  piecesPerUnit?: number;
  /** For toners, inks and drums: the manufacturer's cartridge code this product is or replaces, e.g. "TN-2420". */
  cartridgeCode?: string;
  /** For toners, inks and drums: `original` is the device maker's own cartridge, `compatible` a replacement by another maker. */
  cartridgeType?: "original" | "compatible";
  /**
   * A consumable that works only with a matching device: the device kind and the code or size that must match
   * (printer/TN-2420, stapler/24/6, laminator/A4 80 mic). For cartridges `code` equals `cartridgeCode`.
   */
  fitsDevice?: { kind: DeviceKind; code: string };
  /** Net price per unit in PLN. */
  unitPrice: number;
  /** The same price with VAT. */
  unitPriceGross: number;
  /** Units that can be sold today. */
  available: number;
  /** The next delivery to the warehouse; `date` is the first working day it can ship from. */
  restock?: { date: string; quantity: number };
};

/** How a product can be ordered from its supplier when stock does not cover a request. */
export type SupplyTerms = {
  sku: string;
  orderable: boolean;
  /** Working days from ordering to arrival at the warehouse. */
  leadTimeDays: number;
  /** Supplier orders come in multiples of this many units. */
  orderMultiple: number;
};

export type OrderOption = {
  /** Units to bring in: the missing quantity rounded up to the supplier's multiple. */
  quantity: number;
  /** `planned_restock`: a delivery already on its way covers it. `supplier_order`: a new order is needed. */
  source: "planned_restock" | "supplier_order";
  /** The day the whole requested quantity can ship. */
  expectedDate: string;
};

/** A customer-safe refusal: `message` is Polish and ready to show; `code` is for the UI and for tests. */
export type ToolRefusal = {
  code:
    | "proof_required"
    | "unknown_product"
    | "cannot_supply"
    | "invalid_request"
    | "not_found"
    | "confirmation_required"
    | "account_exists";
  message: string;
};

export type AvailabilityResult = {
  /**
   * `available`: stock covers the request. `partial`: some of it. `out_of_stock`: none of it.
   * `ambiguous`: the words match several different products; `candidates` lists them.
   * `not_found`: nothing in the catalogue matches. When the kind of product exists but not in the size,
   * colour or type asked for, `candidates` lists what there is of that kind.
   */
  status: "available" | "partial" | "out_of_stock" | "ambiguous" | "not_found";
  requestedQuantity?: number;
  product?: CatalogueItem;
  availableNow?: number;
  missing?: number;
  /** Net total in PLN for the requested quantity. */
  total?: number;
  totalGross?: number;
  /** VAT rate applied, e.g. 0.23. */
  vatRate?: number;
  /** The working day the whole requested quantity can leave the warehouse. */
  shipDate?: string;
  /** The working day the courier normally delivers it: the one after `shipDate`. */
  deliveryDate?: string;
  /** Present when stock does not cover the request and the rest can be brought in. */
  orderOption?: OrderOption;
  /** Similar products that cover the whole quantity today. */
  alternatives?: CatalogueItem[];
  candidates?: CatalogueItem[];
  /**
   * The request is for a consumable that must fit a device (toner, ink, drum, staples, laminating pouches, binding
   * combs, labels for a label printer) but names no device model and no code or size ("toner do drukarki", "zszywki").
   * Whatever the status, ask for the device model or the code/size on the current consumable and use `findCompatible`
   * before naming a product.
   */
  needsDevice?: boolean;
  /** The device kind the requested consumable must fit; set whenever `needsDevice` is set or the product has `fitsDevice`. */
  deviceKind?: DeviceKind;
};

export type CustomerRef = {
  id: string;
  company: string;
  city: string;
  /** Set in tool results: orders of this account get a receipt, not a VAT invoice. */
  withoutTaxId?: true;
};

/**
 * What someone without an account gives to send an order request; the e-mail is the request's `proof`.
 * Without a tax id the customer gets a receipt instead of a VAT invoice.
 */
export type NewCustomer = {
  company: string;
  taxId?: string;
  city: string;
  contactName: string;
  phone?: string;
  /** The customer said that the account with the same company name is not theirs. */
  separateCompany?: boolean;
};

export type OrderRequestLine = {
  sku: string;
  name: string;
  namePl: string;
  unitPl: string;
  piecesPerUnit?: number;
  quantity: number;
  unitPrice: number;
  fromStock: number;
  toOrder: number;
  /** Where `toOrder` comes from: a delivery already on its way, or a new order from the supplier. */
  toOrderSource?: "planned_restock" | "supplier_order";
  /** Set on lines added after the request was sent, e.g. an add-on the customer accepted; staff see what changed. */
  addedAt?: string;
};

/**
 * How the person who sent a request was tied to its account, for staff:
 * `registered_email`: the e-mail they gave is the one registered on the account;
 * `customer_confirmed`: the account matched their company, tax id or name and they confirmed in the chat that it is
 * theirs, but their e-mail is not the registered one;
 * `new_customer`: no account was theirs, so the request created one.
 */
export type RequestVerification = "registered_email" | "customer_confirmed" | "new_customer";

/** Where a request is delivered. Independent of the account: a customer may order for someone else, elsewhere. */
export type DeliveryAddress = { recipient: string; street: string; postalCode: string; city: string; phone?: string };

/** The person who sent the request, as they gave themselves in the chat. */
export type RequestContact = { name?: string; email: string; phone?: string };

/** What the customer confirmed in the chat. Staff turn it into an order; the assistant never places one itself. */
export type OrderRequest = {
  id: string;
  customer: CustomerRef;
  contact: RequestContact;
  verification: RequestVerification;
  delivery: DeliveryAddress;
  /**
   * The delivery address was taken from the account ("na adres firmy"), not typed by the customer. In what the chat
   * tools return, such a request's `delivery.street` and `delivery.postalCode` are empty unless the caller proved the
   * account with its registered e-mail, so the company's address reaches no one else; staff routes show it whole.
   * A new address typed later replaces it and clears this flag.
   */
  deliveryFromAccount?: true;
  /** Staff issue a receipt (paragon) instead of a VAT invoice: the customer asked for one, or the account has no tax id. */
  receipt?: true;
  lines: OrderRequestLine[];
  /** Net total in PLN. */
  total: number;
  totalGross: number;
  /** The working day everything can ship. */
  expectedDate: string;
  /** The working day the courier normally delivers it. */
  deliveryDate: string;
  /** `cancelled`: withdrawn by the customer in the chat before staff decided. */
  status: "open" | "accepted" | "rejected" | "cancelled";
  createdAt: string;
  /** The earlier order the customer asked to ship this with, when they topped up an order already placed. */
  relatedOrderId?: string;
  /** The last time the request was changed in the chat; `expectedDate`, `deliveryDate` and totals already include added lines. */
  amendedAt?: string;
  /** The last time the customer changed the delivery address after sending; `delivery` is the new one. */
  deliveryChangedAt?: string;
  /** The e-mail of whoever gave the new address: the sender or the account's owner. Absent on requests changed before it was kept. */
  deliveryChangedBy?: string;
  decidedAt?: string;
  /** Goes up with every change, so staff cannot decide on a request that is no longer the one they saw. Absent on one never changed. */
  version?: number;
  /** The customer's click this request came from; the same click delivered again makes no other one. */
  click?: string;
};

/** An order request for its sender or an admin, without who sent it and where it goes. */
export type OrderState = Pick<OrderRequest, "id" | "status" | "createdAt" | "amendedAt" | "decidedAt" | "receipt" | "total" | "totalGross"> & {
  company: string;
  lines: Pick<OrderRequestLine, "name" | "namePl" | "unitPl" | "quantity" | "unitPrice">[];
};

export type InvoiceParty = { name: string; taxId: string; address: string };

/** The sales Invoice of an accepted order request. All amounts are in PLN. */
export type SalesInvoice = {
  requestId: string;
  number: string;
  /** The day of the decision in Poland, YYYY-MM-DD. */
  issuedOn: string;
  dueOn: string;
  seller: InvoiceParty;
  buyer: InvoiceParty;
  /** `unitPrice` is net; `vatRate` is, for example, 0.23. */
  lines: { name: string; unit: string; quantity: number; unitPrice: number; vatRate: number; net: number; vat: number; gross: number }[];
  /** VAT is counted once, on the total, so it may differ by a few grosze from the sum of the lines. */
  net: number;
  vat: number;
  gross: number;
};

/**
 * A request as the chat gives it back. Its sender and the account's owner may both manage it, and neither sees what
 * the other one wrote: `contact` is left out then, and of the delivery only the city stays.
 */
export type ChatOrderRequest = Omit<OrderRequest, "contact" | "deliveryChangedBy" | "version" | "click"> & { contact?: RequestContact };

/** One account as the staff see it; orders and requests are newest first. */
/** A part of a list from the newest to the oldest. `next`, sent as `after`, brings the part that follows; absent on the last one. */
export type Page<Item> = { items: Item[]; next?: string };

/** `nextRequests`: there are older requests, as in `Page`. */
export type CustomerDetail = { customer: Customer; orders: Order[]; orderRequests: OrderRequest[]; nextRequests?: string };

/**
 * `matched`: the device or the cartridge code is in Northdesk's compatibility table.
 * `suggested`: the device is not in the table; a language model named the cartridge code it usually takes and
 * `products` carry that code. Unverified: the customer must check the code printed on their current cartridge.
 * `device_unknown`: neither the table nor the model could name a code; ask for the code on the old cartridge.
 * `no_product`: the code is known, but Northdesk sells nothing with it.
 */
/** Devices whose consumables must match them. */
export type DeviceKind = "printer" | "stapler" | "laminator" | "binding_machine" | "label_printer";

export type CompatibilityResult = {
  status: "matched" | "suggested" | "device_unknown" | "no_product";
  /** What kind of device the request is about; absent only when nothing could be recognised. */
  deviceKind?: DeviceKind;
  /** The device as the table names it, or as the customer wrote it when it is not in the table. */
  device?: string;
  cartridgeCodes: string[];
  /** Codes the device takes that Northdesk does not sell (e.g. the black toner of a colour printer), so the assistant can say so. */
  notCarried: string[];
  source?: "catalogue" | "model_hint";
  /** The code the customer gave, when the table does not list it for their device; the rest is then about the device. */
  codeOfAnotherDevice?: string;
  products: CatalogueItem[];
};

/** Input and output of each sales-assistant tool, as the chat UI receives them in tool parts. */
export type AgentTools = {
  findProducts: { input: { query: string }; output: { matches: CatalogueItem[] } };
  /** Toners, inks and drums for a device model or a cartridge code; give at least one of the two. */
  findCompatible: {
    /**
     * `device`: the model of the customer's device (printer, stapler, laminator…). `code`: the code or size printed on the
     * consumable they use now (TN-2420, 24/6, "A4 125 mic"). `cartridgeCode` is the older name of `code`, still accepted.
     */
    input: {
      device?: string;
      code?: string;
      cartridgeCode?: string;
      kind?: "toner" | "ink" | "drum" | "staples" | "pouches" | "binding_combs" | "labels";
    };
    output: CompatibilityResult;
  };
  checkAvailability: { input: { product: string; quantity?: number }; output: AvailabilityResult };
  identifyCustomer: {
    input: { company?: string; contactName?: string; taxId?: string; email?: string };
    output: {
      /**
       * `verified`: the registered e-mail matched. `identified`: the account is known (by name, contact or tax id) but not proven.
       * A tax id identifies and never proves: it is printed on every invoice and listed in public registers.
       */
      status: "verified" | "identified" | "ambiguous" | "not_found";
      customer?: CustomerRef;
      candidates?: CustomerRef[];
    };
  };
  getRecentOrders: {
    /** `proof` is the e-mail address registered on the account; without a match the tool refuses. */
    input: { customerId: string; proof: string; limit?: number };
    /** `openRequests`: the customer's order requests from the chat that staff have not decided yet — the ones lines can still be added to. */
    output: { customer: CustomerRef; orders: Order[]; openRequests: ChatOrderRequest[] };
  };
  suggestAddOns: {
    /**
     * `skus`: the basket — one product being discussed, or every line of a request just sent. It may be empty only
     * with a matched proof: then only `reorder_due` is returned, which answers "what do we need to restock?".
     * `exclude`: products already offered or declined in this conversation, so an offer is never repeated.
     */
    input: { skus: string[]; customerId?: string; proof?: string; exclude?: string[]; afterRequestId?: string };
    output: {
      /** `after_order` when called with `afterRequestId` of the customer's request; `product` otherwise. */
      context: "after_order" | "product";
      basket: { sku: string; name: string; namePl: string }[];
      /** Present only when the proof matched, because habits and reorder timing are that customer's history. */
      customer?: CustomerRef;
      /**
       * `used`: the proof matched and the customer's own history shaped the suggestions.
       * `no_proof`: no proof was given. `proof_rejected`: a proof was given but is not the registered e-mail
       * (a tax id, for example); suggestions then come from all customers only.
       */
      customerHistory: "used" | "no_proof" | "proof_rejected";
      /** Strongest first, at most 3, never a product in the basket or in `exclude`, only products available today. */
      suggestions: AddOnSuggestion[];
    };
  };
  /**
   * Needs the customer's approval in the chat before it runs. Sends a request under an existing account (`customerId`) or, for someone without one, under a new account
   * created from `newCustomer`; give exactly one of the two. `proof` is the e-mail the customer gave in this
   * conversation. Under an existing account it must be the registered e-mail, unless `customerConfirmed` says the
   * customer confirmed in the chat that the account is their company. `relatedOrderId`: an earlier order (ORD-…) the
   * customer wants this shipped with; staff see the link; it needs the registered e-mail.
   */
  requestOrder: {
    input: {
      customerId?: string;
      customerConfirmed?: boolean;
      newCustomer?: NewCustomer;
      proof: string;
      lines: { sku: string; quantity: number }[];
      /**
       * Where to deliver: an address the customer wrote, or `{ accountAddress: true }` when they asked for the company's
       * own address. The account's address is shown to the customer only when they proved the account with its
       * registered e-mail; otherwise the result names just the city, and staff see the full address.
       */
      delivery: DeliveryAddress | { accountAddress: true; recipient?: string; phone?: string };
      /** The customer asked for a receipt instead of a VAT invoice; an account without a tax id always gets one. */
      receipt?: boolean;
      relatedOrderId?: string;
      /** The customer was told that the same request is already open, and wants another one just like it. */
      secondRequest?: boolean;
    };
    /**
     * `createdCustomer`: the account this request created. `alreadyOpen`: nothing was sent, and `request` is the
     * sender's own open request that asks for the same.
     */
    output: { request: ChatOrderRequest; createdCustomer?: CustomerRef; alreadyOpen?: true };
  };
  /**
   * Adds lines to the customer's own open request (e.g. an add-on accepted after sending) or changes where it is delivered. Needs the customer's
   * approval in the chat and, as proof, the account's registered e-mail or the e-mail the request was sent with;
   * refused for a request staff already decided.
   */
  amendOrderRequest: {
    /** New lines, a new delivery address, or both. */
    input: { requestId: string; proof: string; lines?: { sku: string; quantity: number }[]; delivery?: DeliveryAddress };
    /** `previousExpectedDate` lets the assistant say plainly when the whole request now ships later. */
    output: { request: ChatOrderRequest; previousExpectedDate: string };
  };
  /** Withdraws an open order request of that customer, with the same proof as amendOrderRequest; to change one, the customer cancels it and sends a new one. */
  cancelOrderRequest: {
    input: { requestId: string; proof: string };
    output: { request: ChatOrderRequest };
  };
};

/**
 * Why a product is suggested, strongest reason first:
 * `customer_habit`: this customer bought it together with a basket product on several earlier orders;
 * `fits_device`: it is the consumable a device in the basket takes (`anchorSku` is that device), e.g. 24/6 staples for a stapler;
 * `reorder_due`: this customer buys it regularly and the usual interval since the last purchase has passed;
 * `bought_together`: across all customers it often sits on the same order as a basket product.
 */
export type AddOnReason = "customer_habit" | "fits_device" | "reorder_due" | "bought_together";

export type AddOnSuggestion = {
  product: CatalogueItem;
  reason: AddOnReason;
  /** The basket product it pairs with; absent for `reorder_due`. */
  anchorSku?: string;
  /** Orders, across all customers, containing the anchor. */
  ordersWithAnchor?: number;
  /** Orders, across all customers, containing both the anchor and this product. */
  boughtTogether?: number;
  /** boughtTogether divided by ordersWithAnchor. */
  share?: number;
  /** The verified customer's own orders containing both; present only with a matched proof. */
  customerBoughtTogether?: number;
  /** For `reorder_due`: the customer's last purchase of it and their usual interval between purchases. */
  lastBoughtAt?: string;
  usualIntervalDays?: number;
  /**
   * Only for `fits_device` when the consumable is not on the shelf today but can be brought in: the first day
   * it can ship. Every other suggestion is available today and has no `shipDate`.
   */
  shipDate?: string;
};

/** A customer talking to the sales assistant; stored on conversations and rules so that other kinds can follow. */
export type ConversationKind = "customer_chat";

export type ConversationTurn =
  | { type: "message"; speaker: "customer" | "assistant"; text: string }
  /** What a tool returned is evidence for rules such as "figures come only from tool results". */
  | {
      type: "tool";
      tool: string;
      input: unknown;
      output?: unknown;
      error?: string;
      /** The customer confirmed this call on the card in the chat before it ran. */
      approvedByCustomer?: true;
      /** The call never ran: the customer declined its card, or the app stopped it before showing one. */
      notRun?: "customer_declined" | "app_stopped";
    };

export type ConversationMark = { value: "good" | "bad"; note?: string };

export type Conversation = {
  id: string;
  kind: ConversationKind;
  title: string;
  startedAt: string;
  /** `sample` conversations ship with the repo; `chat` ones are recorded while the app runs. */
  source: "sample" | "chat";
  turns: ConversationTurn[];
  /** The login identity of the person whose chat it is; absent on samples and on chats recorded before it was kept. */
  owner?: string;
  /** A reviewer's overall impression; input for rule suggestions. */
  mark?: ConversationMark;
};

export type GoldenRule = {
  id: string;
  kind: ConversationKind;
  title: string;
  /** The rule as a person states it to a new colleague. */
  statement: string;
  /** What the judge is asked. Written so that "kept" means the rule was followed. */
  question: string;
  /** One short excerpt that keeps the rule and one that breaks it, shown to the judge next to the question. */
  examples?: { kept: string; broken: string };
  status: "draft" | "active" | "disabled";
  /** Goes up whenever statement or question changes; verdicts and labels belong to one version. */
  version: number;
  origin: "manual" | "suggested";
  /** Present on suggested rules: why the model proposed it and from which conversations. */
  suggestion?: { rationale: string; conversationIds: string[] };
  updatedAt: string;
};

export type RuleOutcome = "kept" | "broken" | "not_applicable";

export type RuleVerdict = {
  ruleId: string;
  ruleVersion: number;
  /** `uncertain`: the judge answered below the threshold. `not_judged`: the judge gave no answer. */
  outcome: RuleOutcome | "uncertain" | "not_judged";
  probability: number | null;
  /** Written before the verdict by judges that can explain themselves; a decision model such as Jev returns none. */
  reasoning?: string;
  /** Numbers of the turns the verdict rests on, counted from 1 as the judge saw them; empty or absent when the judge named none. */
  evidenceTurns?: number[];
  latencyMs: number;
};

export type Evaluation = {
  id: string;
  conversationId: string;
  judge: { provider: string; model: string };
  threshold: number;
  judgedAt: string;
  verdicts: RuleVerdict[];
  /** kept / (kept + broken); null when no rule was judged kept or broken. */
  score: number | null;
};

export type RuleLabel = {
  conversationId: string;
  ruleId: string;
  ruleVersion: number;
  label: RuleOutcome;
  /** `by_construction`: the sample conversation was written to keep or break this rule. */
  source: "reviewer" | "by_construction";
  labelledAt: string;
};

/** A conversation without what was said. */
export type ConversationHead = Pick<Conversation, "id" | "kind" | "title" | "startedAt" | "source" | "mark"> & { turns: number };

export type ConversationSummary = ConversationHead & {
  labels: number;
  latestEvaluation?: Pick<Evaluation, "id" | "judge" | "judgedAt" | "score"> & { broken: number };
};

export type ConversationDetail = {
  conversation: Conversation;
  evaluations: Evaluation[];
  labels: RuleLabel[];
};

/** How often one judge's verdict equals the label, per rule, over conversations that have both. */
export type AgreementRow = {
  judge: { provider: string; model: string };
  ruleId: string;
  ruleVersion: number;
  compared: number;
  agreed: number;
  /** Verdicts that were `uncertain` or `not_judged`; counted in `compared`, never in `agreed`. */
  undecided: number;
};

export type QualityConfig = {
  judges: { provider: string; model: string }[];
  suggestionsAvailable: boolean;
};

export type FlowHop = GraphHop;

export type FlowStep = {
  title: string;
  detail?: string;
  tone?: "ok" | "error" | "denied";
  hops: FlowHop[];
  /** Index of the conversation turn this step shows. */
  turn?: number;
  input?: unknown;
  output?: unknown;
  error?: string;
};

export type FlowPreset = { id: string; label: string; description: string; steps: FlowStep[] };

export type FlowGraph = AgentGraph & { presets: FlowPreset[] };

export type FlowReplay = {
  conversation: Pick<Conversation, "id" | "title" | "source" | "startedAt" | "turns">;
  steps: FlowStep[];
};

export type Me = {
  /** The address of the login service. */
  login: string;
  who: { name: string; role: "guest" | "user" | "admin" } | null;
};
