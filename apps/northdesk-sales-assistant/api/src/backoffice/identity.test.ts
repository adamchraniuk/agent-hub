import { describe, expect, test } from "bun:test";
import type { Customer } from "../../../shared/types.ts";
import { CUSTOMERS as REAL_CUSTOMERS } from "../data.ts";
import { identifyCustomer, normalizeEmail, normalizeTaxId, proofMatches } from "./identity.ts";

function customer(id: string, company: string, city: string, name: string, taxId: string, email: string): Customer {
  return { id, company, taxId, city, contact: { name, email, phone: "+48 555 010 100" }, customerSince: "2020-01-01" };
}

const CUSTOMERS: Customer[] = [
  customer("CUS-0001", "Baltic Print Sp. z o.o.", "Gdańsk", "Piotr Sokolik", "0077611539", "piotr.sokolik@baltic-print.example.com"),
  customer("CUS-0002", "Baltic Print Services", "Gdynia", "Joanna Lipiec", "0013666149", "joanna.lipiec@baltic-print-services.example.com"),
  customer("CUS-0003", "Nordic Office Solutions Sp. z o.o.", "Warszawa", "Tomasz Szafran", "0089552133", "tomasz@nordic.example.com"),
  customer("CUS-0004", "Nordic Office Sp. k.", "Poznań", "Anna Jawor", "0026847195", "anna@nordic-office.example.com"),
  customer("CUS-0009", "Tatra Ridge Engineering", "Kraków", "Piotr Sokolik", "0061885688", "piotr.sokolik@tatra.example.com"),
];

const ref = (id: string) => {
  const found = CUSTOMERS.find((item) => item.id === id);
  if (!found) throw new Error(`fixture has ${id}`);
  return { id: found.id, company: found.company, city: found.city };
};

describe("normalisation", () => {
  test("tax ids ignore spaces, dashes, dots, case and the PL prefix", () => {
    expect(normalizeTaxId("PL 007-761-15-39")).toBe("0077611539");
    expect(normalizeTaxId("pl0077611539")).toBe("0077611539");
    expect(normalizeTaxId("007.761.15.39")).toBe("0077611539");
  });

  test("e-mails ignore case and surrounding spaces", () => {
    expect(normalizeEmail("  Piotr.Sokolik@Baltic-Print.Example.com ")).toBe("piotr.sokolik@baltic-print.example.com");
  });
});

describe("identifyCustomer", () => {
  const identify = (input: Parameters<typeof identifyCustomer>[1]) => identifyCustomer(CUSTOMERS, input);

  test("one identifier that fits one account identifies it", () => {
    expect(identify({ company: "Tatra Ridge" })).toEqual({ status: "identified", customer: ref("CUS-0009") });
    expect(identify({ taxId: "PL 0077611539" })).toEqual({ status: "identified", customer: ref("CUS-0001") });
    expect(identify({ email: " TOMASZ@nordic.example.com " })).toEqual({ status: "verified", customer: ref("CUS-0003") });
    expect(identify({ contactName: "joanna lipiec" })).toEqual({ status: "identified", customer: ref("CUS-0002") });
  });

  test("only the registered e-mail verifies; a tax id, public as it is, only identifies", () => {
    expect(identify({ company: "Baltic Print", taxId: "007-761-15-39" })).toEqual({ status: "identified", customer: ref("CUS-0001") });
    expect(identify({ contactName: "Piotr Sokolik", taxId: "0061885688" })).toEqual({ status: "identified", customer: ref("CUS-0009") });
    expect(identify({ contactName: "Sokolik Piotr", email: "piotr.sokolik@tatra.example.com" })).toEqual({
      status: "verified",
      customer: ref("CUS-0009"),
    });
    expect(identify({ taxId: "0026847195", email: "anna@nordic-office.example.com" })).toEqual({
      status: "verified",
      customer: ref("CUS-0004"),
    });
  });

  test("two weak identifiers agreeing only identify", () => {
    expect(identify({ company: "Baltic Print", contactName: "Piotr Sokolik" })).toEqual({
      status: "identified",
      customer: ref("CUS-0001"),
    });
  });

  test("identifiers that fit several accounts are ambiguous, with company and city only", () => {
    expect(identify({ company: "Baltic Print" })).toEqual({ status: "ambiguous", candidates: [ref("CUS-0001"), ref("CUS-0002")] });
    expect(identify({ contactName: "Piotr Sokolik" })).toEqual({ status: "ambiguous", candidates: [ref("CUS-0001"), ref("CUS-0009")] });
    expect(identify({ company: "Nordic Office" }).candidates).toHaveLength(2);
  });

  test("the legal form tells similar company names apart", () => {
    expect(identify({ company: "Nordic Office Sp. k." })).toEqual({ status: "identified", customer: ref("CUS-0004") });
    expect(identify({ company: "baltic print sp z o o" })).toEqual({ status: "identified", customer: ref("CUS-0001") });
    expect(identify({ company: "Baltic Print Services" })).toEqual({ status: "identified", customer: ref("CUS-0002") });
  });

  test("identifiers that disagree, or fit nothing, find nothing", () => {
    expect(identify({ company: "Tatra Ridge", taxId: "0077611539" })).toEqual({ status: "not_found" });
    expect(identify({ company: "Nordwind" })).toEqual({ status: "not_found" });
    expect(identify({ taxId: "0077611" })).toEqual({ status: "not_found" });
    expect(identify({ email: "piotr.sokolik@baltic-print.example" })).toEqual({ status: "not_found" });
    expect(identify({ contactName: "Sokolik" })).toEqual({ status: "not_found" });
    expect(identify({})).toEqual({ status: "not_found" });
  });

  test("the output never carries contact details or tax ids", () => {
    const outputs = [
      identify({ company: "Baltic Print" }),
      identify({ taxId: "0077611539", company: "Baltic" }),
      identify({ contactName: "Piotr Sokolik" }),
    ];
    for (const output of outputs) {
      expect(JSON.stringify(output)).not.toMatch(/taxId|email|contact|phone|0077611539|sokolik@/i);
    }
  });

  test("a tax id or registered e-mail decides on its own; other words only must not point to another account", () => {
    // The company words match no account at all: no contradiction, so the tax id alone identifies.
    expect(identify({ company: "Zupełnie Inna Firma", taxId: "0077611539" })).toEqual({ status: "identified", customer: ref("CUS-0001") });
    // The company words point to a different account: stop.
    expect(identify({ company: "Tatra Ridge", taxId: "0077611539" })).toEqual({ status: "not_found" });
    // They match several accounts, including this one: agreeing.
    expect(identify({ company: "Baltic Print", email: "piotr.sokolik@baltic-print.example.com" })).toEqual({
      status: "verified",
      customer: ref("CUS-0001"),
    });
    // A contact name shared by two accounts agrees with the one the e-mail names.
    expect(identify({ contactName: "Piotr Sokolik", email: "piotr.sokolik@tatra.example.com" })).toEqual({
      status: "verified",
      customer: ref("CUS-0009"),
    });
    // Two secrets for two different accounts: stop.
    expect(identify({ taxId: "0077611539", email: "tomasz@nordic.example.com" })).toEqual({ status: "not_found" });
  });

  test("an e-mail registered on no account neither verifies nor hides the company it came with", () => {
    expect(identify({ company: "Tatra Ridge", email: "zakupy@tatra-nowa.example.com" })).toEqual({
      status: "identified",
      customer: ref("CUS-0009"),
    });
    expect(identify({ taxId: "0077611539", email: "zakupy@baltic.example.com" })).toEqual({
      status: "identified",
      customer: ref("CUS-0001"),
    });
    expect(identify({ company: "Baltic Print", email: "zakupy@baltic.example.com" })).toMatchObject({ status: "ambiguous" });
    expect(identify({ company: "Lipowa Studio", email: "jan@lipowa.example.com" })).toEqual({ status: "not_found" });
  });

  test("words that say what kind of place a company is are ignored", () => {
    expect(identify({ company: "Kancelaria Tatra Ridge" })).toEqual({ status: "identified", customer: ref("CUS-0009") });
    expect(identify({ company: "firma" })).toEqual({ status: "not_found" });
    expect(identify({ company: "biuro", taxId: "0013666149" })).toEqual({ status: "identified", customer: ref("CUS-0002") });
  });

  test("role-play regressions on the generated customers", () => {
    const real = (input: Parameters<typeof identifyCustomer>[1]) => identifyCustomer(REAL_CUSTOMERS, input);
    expect(real({ company: "przedszkole Stork Meadow", taxId: "006-788-91-96" })).toEqual({
      status: "identified",
      customer: { id: "CUS-0018", company: "Stork Meadow Kindergarten", city: "Bydgoszcz" },
    });
    expect(real({ company: "Kancelaria Copperline" })).toEqual({
      status: "identified",
      customer: { id: "CUS-0008", company: "Copperline Law Partners", city: "Warszawa" },
    });
    expect(real({ company: "Hotel Cedar Court" })).toMatchObject({ status: "identified", customer: { id: "CUS-0025" } });
  });

  test("works on the generated customers", () => {
    expect(identifyCustomer(REAL_CUSTOMERS, { company: "Wilk Consulting", taxId: "0000000017" })).toEqual({
      status: "identified",
      customer: { id: "CUS-0000", company: "Wilk Consulting", city: "Warszawa" },
    });
    expect(identifyCustomer(REAL_CUSTOMERS, { email: "Tomasz.Szafran@nordic-office-solutions.example.com" })).toEqual({
      status: "verified",
      customer: { id: "CUS-0003", company: "Nordic Office Solutions Sp. z o.o.", city: "Warszawa" },
    });
  });
});

describe("proofMatches", () => {
  const account = CUSTOMERS[0] as Customer;

  test("accepts the registered e-mail whatever its case and spacing", () => {
    expect(proofMatches(account, " Piotr.Sokolik@BALTIC-print.example.com")).toBe(true);
    expect(proofMatches(account, "piotr.sokolik @baltic-print.example.com")).toBe(true);
  });

  test("never accepts the tax id: it is printed on invoices and listed in public registers", () => {
    expect(proofMatches(account, "0077611539")).toBe(false);
    expect(proofMatches(account, "PL 007-761-15-39")).toBe(false);
  });

  test("refuses anything else", () => {
    expect(proofMatches(account, "Baltic Print Sp. z o.o.")).toBe(false);
    expect(proofMatches(account, "Piotr Sokolik")).toBe(false);
    expect(proofMatches(account, "+48 555 010 100")).toBe(false);
    expect(proofMatches(account, "007761153")).toBe(false);
    expect(proofMatches(account, "0013666149")).toBe(false);
    expect(proofMatches(account, "piotr.sokolik@tatra.example.com")).toBe(false);
    expect(proofMatches(account, "  ")).toBe(false);
    expect(proofMatches(account, "PL")).toBe(false);
  });
});
