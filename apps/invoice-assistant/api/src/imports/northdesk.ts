import { BadGatewayException, ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import { allows, type Identity } from "auth-client";
import { say } from "language";
import { z } from "zod";
import type { VatRate } from "../../../shared/types.ts";
import { invoiceKey } from "../invoices/save.ts";
import { refuse, type Source } from "./source.ts";

/** For all pages together. */
const TIMEOUT_MS = 10_000;
/** Of 50 orders each. An Office holds 200 imports, and files need room too. */
const MAX_PAGES = 3;

const day = z.iso.date();
const party = z.object({ name: z.string(), taxId: z.string(), address: z.string() });
const amounts = { net: z.number(), vat: z.number(), gross: z.number() };
/** Amounts are in PLN, with the grosze after the point. */
const salesInvoice = z.object({
  requestId: z.string().min(1), number: z.string().min(1), issuedOn: day, dueOn: day, seller: party, buyer: party,
  lines: z.array(z.object({ name: z.string(), unit: z.string(), quantity: z.number(), unitPrice: z.number(), vatRate: z.number(), ...amounts })).min(1),
  ...amounts,
});
const answer = z.object({ items: z.array(salesInvoice), next: z.string().optional() });

const RATES: Record<number, VatRate> = { 23: "23", 8: "8", 5: "5", 0: "0" };
const rateOf = (part: number): VatRate => RATES[Math.round(part * 100)] ?? refuse("Asystent nie obsługuje stawki VAT z tej faktury.", "The assistant does not handle the VAT rate of this invoice.");
const grosze = (zloty: number) => Math.round(zloty * 100);
const inGrosze = ({ net, vat, gross }: { net: number; vat: number; gross: number }) => ({ net: grosze(net), vat: grosze(vat), gross: grosze(gross) });

/** Orders hold what other people typed into them. */
export const seesOrders = (person: Identity) => allows(person, "admin");

async function ask(address: URL, headers: Headers): Promise<z.infer<typeof salesInvoice>[]> {
  const passed = ["cookie", "authorization", "accept-language"].flatMap((name) => (headers.has(name) ? [[name, headers.get(name)!] as [string, string]] : []));
  const away = (cause?: unknown) => new ServiceUnavailableException(say("Northdesk nie odpowiada, więc nic nie zostało dodane. Spróbuj za chwilę.", "Northdesk does not answer, so nothing was added. Try again in a moment."), { cause });
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const items: z.infer<typeof salesInvoice>[] = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL("/api/sales-invoices", address);
    if (after) url.searchParams.set("after", after);
    const response = await fetch(url, { headers: passed, redirect: "error", signal }).catch((cause: unknown) => { throw away(cause); });
    if (response.status === 401 || response.status === 403) throw new ForbiddenException(say("Northdesk nie wpuścił tego konta. Zaloguj się jeszcze raz.", "Northdesk did not let this account in. Sign in again."));
    if (!response.ok) throw away();
    const body = answer.safeParse(await response.json().catch(() => { if (signal.aborted) throw away(signal.reason); }));
    if (!body.success) throw new BadGatewayException(say("Northdesk odpowiedział w nieznany sposób, więc nic nie zostało dodane.", "Northdesk answered in an unknown way, so nothing was added."));
    items.push(...body.data.items);
    after = body.data.next;
    if (!after) break;
  }
  return items;
}

/** The sales Invoices of the orders accepted last in Northdesk. */
export const northdesk = (address: URL): Source => ({
  async collect({ person, headers }) {
    if (!seesOrders(person)) throw new ForbiddenException(say("Zamówienia z Northdesk importuje tylko administrator. Przygotowane faktury Northdesk są już w biurze.", "Only an admin imports the orders of Northdesk. The prepared invoices of Northdesk are already in the office."));
    const items = await ask(address, headers);
    return items.toReversed().map((invoice) => ({
      key: invoice.requestId, name: `${invoice.number.replaceAll("/", "-")}.json`, type: "application/json", content: new TextEncoder().encode(`${JSON.stringify(invoice, null, 2)}\n`),
    }));
  },
  async read({ content }) {
    const { number, issuedOn, dueOn, seller, buyer, lines, ...sums } = salesInvoice.parse(JSON.parse(new TextDecoder().decode(content)));
    return {
      key: invoiceKey({ seller, number }), number, issuedOn, soldOn: issuedOn, dueOn, seller, buyer, knowsDiscounts: true,
      lines: lines.map(({ name, unit, quantity, unitPrice, vatRate, ...line }) => ({ name, unit, quantity, unitPrice: grosze(unitPrice), vatRate: rateOf(vatRate), ...inGrosze(line) })),
      ...inGrosze(sums),
    };
  },
});
