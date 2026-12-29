import { expect, test } from "bun:test";
import type { ModelMessage } from "ai";
import type { AgentTools } from "../../../shared/types.ts";
import { createDeps } from "../scenarios/world.ts";
import { createOrderApproval } from "./orderApproval.ts";
import { createTools } from "./tools.ts";

const TODAY = new Date("2026-12-17T10:00:00Z");
const EMAIL = "zakupy@greenfield-architects.example.com";
const DETAILS = `20 segregatorów 7,5 cm, Greenfield Architects, Kraków, ${EMAIL}, dostawa ul. Długa 5, 31-147 Kraków`;
const DELIVERY = { recipient: "Greenfield Architects", street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" };
const NEW = { company: "Greenfield Architects", city: "Kraków", contactName: "Jan Nowak" };

type Input = AgentTools["requestOrder"]["input"];
const says = (role: "user" | "assistant", text: string) => ({ role, content: text }) as ModelMessage;
const binders = { proof: EMAIL, lines: [{ sku: "FIL-LA-A475", quantity: 20 }], delivery: DELIVERY };

function decide(input: Input, messages: ModelMessage[], deps = createDeps("2026-12-17")) {
  return createOrderApproval(deps, TODAY).requestOrder(input, { toolCallId: "call-1", messages });
}

test("a namesake of an account is stopped before the card, until the customer says it is another company", async () => {
  const deps = createDeps("2026-12-17");
  const accounts = (await deps.customers.list()).length;
  expect(await decide({ ...binders, newCustomer: NEW }, [says("user", DETAILS)], deps)).toMatchObject({
    type: "denied",
    reason: expect.stringContaining("account_exists"),
  });
  const asked = [says("user", DETAILS), says("assistant", "Czy zamawiają Państwo dla Greenfield Architects z Krakowa?")];
  const separate = { ...binders, newCustomer: { ...NEW, separateCompany: true } };
  expect(await decide(separate, [says("user", DETAILS)], deps)).toMatchObject({ type: "denied" });
  expect(await decide(separate, [...asked, says("user", "Nie, to inna firma.")], deps)).toBe("user-approval");
  expect(await deps.customers.list()).toHaveLength(accounts);
  expect(await deps.orderRequests.list()).toEqual([]);
});

test("a request the tool would refuse never shows a card, and leaves the step's card to the next call", async () => {
  const approval = createOrderApproval(createDeps("2026-12-17"), TODAY);
  const messages = [says("user", DETAILS), says("assistant", "Czy to Greenfield Architects z Krakowa?"), says("user", "Tak")];
  expect(await approval.requestOrder({ ...binders, customerId: "CUS-0007" }, { toolCallId: "call-1", messages })).toMatchObject({
    reason: expect.stringContaining("confirmation_required"),
  });
  expect(await approval.requestOrder({ ...binders, customerId: "CUS-0007", customerConfirmed: true }, { toolCallId: "call-2", messages })).toBe("user-approval");
});

test("packs are not requested for a customer who counted pieces and was not told how the product is sold", async () => {
  const pens: Input = { ...binders, customerId: "CUS-0007", customerConfirmed: true, lines: [{ sku: "WRI-BP-BLU", quantity: 1 }] };
  const asked = says("user", `10 długopisów niebieskich, ${DETAILS}`);
  const confirmed = [says("assistant", "Czy to Greenfield Architects z Krakowa?"), says("user", "Tak")];
  expect(await decide(pens, [asked, ...confirmed])).toMatchObject({ reason: expect.stringContaining("pudełko (50 szt.)") });
  expect(await decide(pens, [asked, ...confirmed, says("assistant", "Sprzedajemy je po 50 sztuk, za 39,00 zł netto."), says("user", "Dobrze, jedno.")])).toBe("user-approval");
  expect(await decide(pens, [says("user", `1 pudełko długopisów, ${DETAILS}`), ...confirmed])).toBe("user-approval");
});

test("the model sees no stock count when stock covers the request, and the catalogue when nothing matched", async () => {
  const tools = createTools(createDeps("2026-12-17"), undefined, TODAY);
  const check = async (input: AgentTools["checkAvailability"]["input"]) => {
    const output = await tools.checkAvailability.execute!(input, { toolCallId: "t", messages: [], context: {} });
    return JSON.stringify(tools.checkAvailability.toModelOutput({ input, output: output as AgentTools["checkAvailability"]["output"] }).value);
  };
  const enough = await check({ product: "segregator 7,5 cm", quantity: 20 });
  expect(enough).not.toContain("274");
  expect(enough).toContain('"total":178');
  expect(await check({ product: "segregator 7,5 cm", quantity: 500 })).toContain('"availableNow":274');
  expect(await check({ product: "mydło" })).toContain("DSK-PCH-30: Dziurkacz do 30 kartek");
  const otherSize = await check({ product: "zszywki 26/6", quantity: 5 });
  expect(otherSize).toContain("of another size do not fit");
  expect(otherSize).not.toContain("24/6");
  expect(await check({ product: "długopis zielony" })).toContain("whether one of them will do");
});

test("the model cannot confirm an account or choose the company's address for the customer", async () => {
  const confirmed: Input = { ...binders, customerId: "CUS-0007", customerConfirmed: true };
  const other = says("user", DETAILS.replace("Greenfield Architects", "Greenfield Projekt"));
  expect(await decide(confirmed, [other])).toMatchObject({ reason: expect.stringContaining("Greenfield Architects Sp. z o.o. (Kraków)") });
  expect(await decide(confirmed, [other, says("assistant", "Czy to Greenfield Architects z Krakowa?"), says("user", "Tak")])).toBe("user-approval");

  const registered = "katarzyna.borowik@greenfield-architects.example.com";
  const toAccount: Input = { ...binders, customerId: "CUS-0007", proof: registered, delivery: { accountAddress: true } };
  const order = says("user", `20 segregatorów 7,5 cm, ${registered}`);
  expect(await decide(toAccount, [order])).toMatchObject({ reason: expect.stringContaining("where to deliver") });
  expect(await decide(toAccount, [order, says("user", "Na adres firmy.")])).toBe("user-approval");
});

test("a quantity the customer neither gave nor heard is not sent", async () => {
  const files: Input = { ...binders, lines: [{ sku: "FIL-SF-A4", quantity: 3 }], newCustomer: { ...NEW, company: "Studio Kreska" } };
  const order = says("user", "4 pudełka teczek zawieszkowych, wysyłajcie od razu. Studio Kreska, " + DETAILS);
  expect(await decide(files, [order])).toMatchObject({ reason: expect.stringContaining("has not agreed to 3") });
  expect(await decide(files, [order, says("assistant", "Mamy 3 pudełka. Czy wysłać 3?"), says("user", "Tak")])).toBe("user-approval");
  expect(await decide(files, [says("user", "trzy pudełka teczek zawieszkowych. Studio Kreska, " + DETAILS)])).toBe("user-approval");
});

test("a printer model repeated as the cartridge code still finds the cartridge the printer takes", async () => {
  const tools = createTools(createDeps("2026-12-17"), undefined, TODAY);
  const output = await tools.findCompatible.execute!({ device: "HP LaserJet Pro M404dn", code: "M404dn", kind: "toner" }, { toolCallId: "t", messages: [], context: {} });
  expect(output).toMatchObject({ status: "no_product", notCarried: expect.arrayContaining([expect.stringContaining("CF259")]) });
});

test("label rolls are answered without asking for the printer, with the sheets we do sell", async () => {
  const tools = createTools(createDeps("2026-12-17"), undefined, TODAY);
  for (const input of [{ kind: "labels" as const }, { device: "drukarka termiczna", kind: "labels" as const }, { device: "etykieciarka Zebra ZD220" }]) {
    const output = (await tools.findCompatible.execute!(input, { toolCallId: "t", messages: [], context: {} })) as AgentTools["findCompatible"]["output"];
    expect(output).toMatchObject({ status: "no_product", deviceKind: "label_printer", products: [] });
    expect(JSON.stringify(tools.findCompatible.toModelOutput({ output }).value)).toContain("Etykiety adresowe A4, 24 na arkuszu");
  }
});

test("an e-mail address or address labels do not say where to deliver", async () => {
  const registered = "katarzyna.borowik@greenfield-architects.example.com";
  const toAccount: Input = { ...binders, customerId: "CUS-0007", proof: registered, delivery: { accountAddress: true } };
  const asked = [says("user", "20 segregatorów 7,5 cm"), says("assistant", "Proszę podać adres e-mail."), says("user", registered)];
  expect(await decide(toAccount, asked)).toMatchObject({ reason: expect.stringContaining("where to deliver") });
  expect(await decide(toAccount, [says("user", `20 segregatorów i etykiety adresowe, ${registered}`)])).toMatchObject({ reason: expect.stringContaining("where to deliver") });
  expect(await decide(toAccount, [...asked, says("assistant", "Na jaki adres dostawa?"), says("user", "do firmy")])).toBe("user-approval");
});

test("a company named in another case, or by a generic name only, counts as confirmed", async () => {
  for (const [company, question] of [
    ["Kwiaciarnia Stokrotka", "Czy zamawiają Państwo dla kwiaciarni Stokrotka z Krakowa?"],
    ["Jan Nowak", "Czy to zamówienie dla Jana Nowaka?"],
    ["Piekarnia Złoty Kłos", "Czy zamawiają Państwo dla Piekarni Złoty Kłos?"],
    ["Biuro Rachunkowe", "Czy zamawiają Państwo dla firmy Biuro Rachunkowe (Kraków)?"],
  ] as const) {
    const deps = createDeps("2026-12-17");
    const { id } = await deps.customers.add({ company, taxId: "", city: "Kraków", contact: { name: "A B", email: "a@b.example.com", phone: "" }, customerSince: "2026-12-01" });
    const order: Input = { ...binders, customerId: id, customerConfirmed: true };
    expect(await decide(order, [says("user", DETAILS), says("assistant", question), says("user", "Tak")], deps)).toBe("user-approval");
    expect(await decide(order, [says("user", DETAILS), says("assistant", "Czy to Państwa firma?"), says("user", "Tak")], deps)).toMatchObject({ type: "denied" });
  }
});

test("the quantity check reads the number given for the product, not dates, addresses or formats", async () => {
  const send = (text: string, sku: string, quantity: number) =>
    decide({ ...binders, newCustomer: { ...NEW, company: "Studio Kreska" }, lines: [{ sku, quantity }] }, [
      says("user", `${text}. Studio Kreska, Kraków, ${EMAIL}, dostawa ul. Długa 5, 31-147 Kraków`),
    ]);
  const stopped = { reason: expect.stringContaining("has not agreed to") };
  expect(await send("2 niszczarki", "EQP-SHR-CC", 1)).toMatchObject(stopped);
  expect(await send("Dwie niszczarki", "EQP-SHR-CC", 1)).toMatchObject(stopped);
  expect(await send("4 pudełka teczek zawieszkowych jak poprzednio", "FIL-SF-A4", 3)).toMatchObject(stopped);
  expect(await send("6 ryz papieru ksero A4, na 3 stycznia", "PAP-A4-080", 3)).toMatchObject(stopped);
  expect(await send("6 ryz papieru ksero A4", "PAP-A4-080", 5)).toMatchObject(stopped);

  expect(await send("Niszczarka", "EQP-SHR-CC", 1)).toBe("user-approval");
  expect(await send("5 ryz papieru i niszczarka", "EQP-SHR-CC", 1)).toBe("user-approval");
  expect(await send("Mieliśmy 2 niszczarki, teraz poproszę jedną", "EQP-SHR-CC", 1)).toBe("user-approval");
  expect(await send("Segregator 75 mm niebieski", "FIL-LA-A475", 1)).toBe("user-approval");
  expect(await send("Papier ksero A4 100 ryz", "PAP-A4-080", 100)).toBe("user-approval");
  expect(await send("Papier ksero A4, 1 000 ryz", "PAP-A4-080", 1000)).toBe("user-approval");
  expect(await send("Teczki zawieszkowe w pudełkach, tyle samo jak zwykle", "FIL-SF-A4", 3)).toBe("user-approval");
});

test("a cartridge code repeated in the device text is still used", async () => {
  const tools = createTools(createDeps("2026-12-17"), undefined, TODAY);
  const output = await tools.findCompatible.execute!({ device: "drukarka na toner TN-2420", code: "TN-2420", kind: "toner" }, { toolCallId: "t", messages: [], context: {} });
  expect(output).toMatchObject({ status: "matched", products: [expect.objectContaining({ sku: "TON-LJ-BLX" })] });
});

test("the model is told to ask about a recognised company, and to look again with what it left out", async () => {
  const { identifyCustomer } = createTools(createDeps("2026-12-17"), undefined, TODAY);
  const noteFor = async (input: AgentTools["identifyCustomer"]["input"], messages: ModelMessage[] = []) => {
    const output = (await identifyCustomer.execute!(input, { toolCallId: "t", messages, context: {} })) as AgentTools["identifyCustomer"]["output"];
    return JSON.stringify(identifyCustomer.toModelOutput({ input, output }).value);
  };
  expect(await noteFor({ company: "Greenfield Architects", email: EMAIL })).toContain("whether they order for Greenfield Architects Sp. z o.o. (Kraków)");
  expect(await noteFor({ email: EMAIL }, [says("user", `20 segregatorów, ${EMAIL}`)])).toContain("call identifyCustomer again now");
  expect(await noteFor({ email: EMAIL }, [says("user", DETAILS)])).toContain("whether they order for Greenfield Architects Sp. z o.o. (Kraków)");
  expect(await noteFor({ email: EMAIL }, [says("user", `Baltic Print, ${EMAIL}`)])).toContain('"status":"ambiguous"');
});

test("staples for the stapler just ordered are offered first, with the later shipping date", async () => {
  const { suggestAddOns } = createTools(createDeps("2026-12-17"), undefined, TODAY);
  const output = (await suggestAddOns.execute!({ skus: ["DSK-STP-25"] }, { toolCallId: "t", messages: [], context: {} })) as AgentTools["suggestAddOns"]["output"];
  const seen = JSON.stringify(suggestAddOns.toModelOutput({ output }).value);
  expect(seen).toContain("Offer Zszywki 24/6 (DSK-STA-246) first");
  expect(seen).toContain("It can ship on 2026-12-29");
});

test("the note on two open requests gives each one's id and products for add-ons", async () => {
  const { getRecentOrders } = createTools(createDeps("2026-12-17"), undefined, TODAY);
  const open = (id: string, sku: string) => ({ id, lines: [{ sku, quantity: 1 }] });
  const output = { customer: { id: "CUS-0003", company: "X", city: "Y" }, orders: [], openRequests: [open("OR-1", "FIL-LA-A475"), open("OR-2", "PAP-A4-080")] } as unknown as AgentTools["getRecentOrders"]["output"];
  expect(JSON.stringify(getRecentOrders.toModelOutput({ output }).value)).toContain("OR-1: FIL-LA-A475; OR-2: PAP-A4-080");
});

test("a card does not come up while the printer for a requested cartridge is still open", async () => {
  const { delivery, proof } = binders;
  const pencils: Input = { proof, delivery, newCustomer: { ...NEW, company: "Studio Kreska" }, lines: [{ sku: "WRI-PCL-HB", quantity: 1 }] };
  const start = [says("user", `Toner do drukarki i 1 pudełko ołówków HB. Studio Kreska, ${DETAILS}`), says("assistant", "Ołówki po 12 szt. Proszę podać model drukarki albo kod z tonera.")];
  expect(await decide(pencils, [...start, says("user", "HB będą ok")])).toMatchObject({ reason: expect.stringContaining("also asked for a cartridge") });
  expect(await decide(pencils, [...start, says("user", "jeśli nie ma uniwersalnego, to trudno")])).toBe("user-approval");
  expect(await decide(pencils, [...start, says("user", "HB"), says("assistant", "Czy wysłać bez tonera, czy podadzą Państwo model drukarki?"), says("user", "tak")])).toBe("user-approval");
  expect(await decide(pencils, [says("user", `1 pudełko ołówków HB. Studio Kreska, ${DETAILS}`), ...start.slice(1), says("user", "ok")])).toBe("user-approval");
});

test("each add-on carries whose habit it is", async () => {
  const { suggestAddOns } = createTools(createDeps("2026-12-17"), undefined, TODAY);
  const output = (await suggestAddOns.execute!({ skus: ["PAP-STK-76"] }, { toolCallId: "t", messages: [], context: {} })) as AgentTools["suggestAddOns"]["output"];
  expect(output.suggestions[0]?.reason).toBe("bought_together");
  expect(JSON.stringify(suggestAddOns.toModelOutput({ output }).value)).toContain("Other customers' habit, not this one's, with Karteczki samoprzylepne");
});
