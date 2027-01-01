import type { AgentTools, Customer, CustomerRef } from "../../../shared/types.ts";
import { englishStem, fold, polishStem } from "./catalogueText.ts";

const CANDIDATE_LIMIT = 5;

export type Identifiers = AgentTools["identifyCustomer"]["input"];
export type Identification = AgentTools["identifyCustomer"]["output"];

export function toCustomerRef(customer: Customer): CustomerRef {
  return { id: customer.id, company: customer.company, city: customer.city };
}

/** With what the confirmation card has to say about the account: no tax id means a receipt. */
export function toChatCustomer(customer: Customer): CustomerRef {
  return { ...toCustomerRef(customer), ...(!customer.taxId.trim() && { withoutTaxId: true as const }) };
}

export function normalizeTaxId(value: string): string {
  return value
    .toUpperCase()
    .replace(/[\s\-.]/g, "")
    .replace(/^PL/, "");
}

export function normalizeEmail(value: string): string {
  return value.replace(/\s+/g, "").toLowerCase();
}

// A Polish tax id is public (on every invoice, in the VAT register, CEIDG and KRS), so it can say which
// account a customer means but never that they may act for it. The registered e-mail is the only proof;
// in a real system it would be where a one-time code is sent.
export function proofMatches(customer: Customer, proof: string): boolean {
  const given = normalizeEmail(proof);
  return given.includes("@") && given === normalizeEmail(customer.contact.email);
}

function companyWords(text: string): string[] {
  return fold(text)
    .replace(/\bsp\.?\s*z\s*o\.?\s*o\.?/g, " spzoo ")
    .replace(/\bsp\.?\s*k\.?(?![a-z])/g, " spk ")
    .replace(/\bs\.?\s*a\.?(?![a-z])/g, " sa ")
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 2)
    .map(englishStem);
}

function personName(text: string): string {
  return fold(text)
    .split(/[^a-z]+/)
    .filter(Boolean)
    .sort()
    .join(" ");
}

// Words customers put in front of a company name to say what kind of place it is ("Kancelaria
// Copperline", "przedszkole Stork Meadow"). The registered names are English, so these never match and
// would otherwise make a known company "not found".
const GENERIC = new Set(
  [
    "kancelaria notarialna adwokacka prawna biuro rachunkowe podatkowe firma hotel przedszkole szkola jezykowa",
    "sklep gabinet weterynaryjny stomatologiczny klinika przychodnia studio spolka agencja turystyczna",
    "wydawnictwo pracownia architektoniczna company firm the",
  ]
    .join(" ")
    .split(" ")
    .map((word) => polishStem(word)),
);

function significantWords(text: string): string[] {
  return companyWords(text).filter((word) => !GENERIC.has(polishStem(word)));
}

const LEGAL_FORMS = new Set(["spzoo", "spk", "sa"]);

// "dla kwiaciarni Stokrotka", "dla Jana Nowaka": a Polish sentence inflects the name.
function sameInflected(a: string, b: string): boolean {
  if (a === b) return true;
  let shared = 0;
  while (shared < a.length && a[shared] === b[shared]) shared += 1;
  return shared >= Math.max(3, Math.min(a.length, b.length) - 2) && Math.max(a.length, b.length) - shared <= 3;
}

/**
 * Whether a text names the company, in any Polish case: every word of its name except the legal form and words
 * such as "firma", which count only when the name has no others ("Biuro Rachunkowe").
 */
export function namesCompany(text: string, company: string): boolean {
  const all = companyWords(company).filter((word) => !LEGAL_FORMS.has(word));
  const significant = all.filter((word) => !GENERIC.has(polishStem(word)));
  const written = companyWords(text);
  const wanted = significant.length ? significant : all;
  return wanted.length > 0 && wanted.every((word) => written.some((candidate) => sameInflected(word, candidate)));
}

/** The company name in a customer's text that an account has, without its legal form; e-mail addresses do not count. */
export function companyNamedIn(text: string, customers: Customer[]): string | undefined {
  const said = text.replace(/\S+@\S+/g, " ");
  return customers
    .filter((customer) => namesCompany(said, customer.company))
    .map((customer) => significantWords(customer.company).filter((word) => !LEGAL_FORMS.has(word)).join(" "))
    .sort((a, b) => b.length - a.length)[0];
}

/** The same name apart from the legal form, word order and words such as "firma" or "kancelaria". */
export function sameCompanyName(a: string, b: string): boolean {
  const key = (name: string) =>
    [...new Set(significantWords(name).filter((word) => !LEGAL_FORMS.has(word)))].sort().join(" ");
  return key(a) !== "" && key(a) === key(b);
}

// A company name matches every account whose name contains all the words given, so "Baltic Print"
// is two accounts and the legal form ("Sp. z o.o.") can tell them apart.
function matchCompany(customers: Customer[], company: string): Set<string> | undefined {
  const asked = significantWords(company);
  if (!asked.length) return undefined;
  return new Set(
    customers
      .filter((customer) => {
        const words = companyWords(customer.company);
        return asked.every((word) => words.includes(word));
      })
      .map((customer) => customer.id),
  );
}

type Match = { strong: boolean; proof?: boolean; ids: Set<string> };

// A tax id or registered e-mail identifies one account by itself; a company or contact name given with
// it only must not point somewhere else. Without either, every identifier given must point at the same
// accounts. Only the registered e-mail makes it "verified".
export function identifyCustomer(customers: Customer[], identifiers: Identifiers): Identification {
  const sets: Match[] = [];
  if (identifiers.company?.trim()) {
    const ids = matchCompany(customers, identifiers.company);
    if (ids) sets.push({ strong: false, ids });
  }
  if (identifiers.contactName?.trim()) {
    const name = personName(identifiers.contactName);
    sets.push({
      strong: false,
      ids: new Set(customers.filter((customer) => name && personName(customer.contact.name) === name).map(({ id }) => id)),
    });
  }
  if (identifiers.taxId?.trim()) {
    const taxId = normalizeTaxId(identifiers.taxId);
    sets.push({
      strong: true,
      ids: new Set(customers.filter((customer) => taxId && normalizeTaxId(customer.taxId) === taxId).map(({ id }) => id)),
    });
  }
  if (identifiers.email?.trim()) {
    const email = normalizeEmail(identifiers.email);
    const ids = new Set(customers.filter((customer) => normalizeEmail(customer.contact.email) === email).map(({ id }) => id));
    // Anyone may order with an e-mail of their own: one registered on no account proves nothing, but must not
    // hide the company it came with, or the assistant could not ask whether that company is theirs.
    if (ids.size) sets.push({ strong: true, proof: true, ids });
  }

  const strong = sets.filter((set) => set.strong);
  const weak = sets.filter((set) => !set.strong);
  if (strong.length) {
    const account = customers.find((customer) => strong.every((set) => set.ids.has(customer.id)));
    if (!account) return { status: "not_found" };
    if (weak.some((set) => set.ids.size > 0 && !set.ids.has(account.id))) return { status: "not_found" };
    const verified = strong.some((set) => set.proof);
    return { status: verified ? "verified" : "identified", customer: toChatCustomer(account) };
  }

  const [first, ...rest] = weak;
  if (!first) return { status: "not_found" };
  const common = customers.filter((customer) => first.ids.has(customer.id) && rest.every((set) => set.ids.has(customer.id)));
  const [only] = common;
  if (!only) return { status: "not_found" };
  if (common.length > 1) {
    return { status: "ambiguous", candidates: common.slice(0, CANDIDATE_LIMIT).map(toCustomerRef) };
  }
  return { status: "identified", customer: toChatCustomer(only) };
}
