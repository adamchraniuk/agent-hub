import { afterAll, expect, test } from "bun:test";
import { openAuditLog } from "audit-log";
import { pdfOf } from "../evals/paper.ts";
import { openInvoices } from "../testing/app.ts";
import { modelThat } from "../testing/fakeModel.ts";
import { answerOf, paper } from "../testing/papers.ts";

const model = modelThat({ reads: () => answerOf(paper) }).call;
const api = await openInvoices({ today: "2026-12-30", model });
const log = openAuditLog("test", api.database);
afterAll(() => log.close());
const events = async (person: string) => (await log.list({ person })).toReversed().map(({ event, thing, detail }) => [event, thing, detail]);

test("each way to open, take, change or remove leaves an event, and none of them says what was in it", async () => {
  const ola = api.person("ola");
  await ola.add("private-name.pdf", await pdfOf(paper));
  const [file] = await ola.settled();
  const id = file!.invoices[0]!.id;
  const get = async (path: string) => { const response = await fetch(ola.address(path), { headers: ola.session }); await response.arrayBuffer(); return response.status; };
  for (const path of [`invoices/${id}`, `invoices/${id}`, `invoices/${id}/pages/1`, `invoices/${id}/pages/1`, `invoices/${id}/original`, "invoices/csv"]) expect(await get(path)).toBe(200);
  await ola.send("invoices/decide", { ids: [id], state: "rejected" });
  await ola.send("invoices/undo", { ids: [id] });
  await ola.ask("office/restore", "POST");
  expect(await events("ola")).toEqual([
    ["file-added", file!.id, "file"], ["sent-to-model", file!.id, "test:model"],
    ["invoice-opened", id, null], ["pages-seen", id, null], ["original-taken", id, null], ["csv-taken", null, null],
    ["rejected", id, null], ["decision-undone", id, null], ["office-restored", null, null],
  ]);
  const all = JSON.stringify(await log.list());
  for (const secret of ["private-name", paper.number, paper.seller.name, paper.seller.taxId, paper.buyer.name]) expect(all).not.toContain(secret);
});

test("a payment has its event, and what was refused or is somebody else's has none", async () => {
  const jan = api.person("jan");
  const { invoices } = await jan.list({ source: "ksef" });
  const cost = invoices.find(({ direction, state }) => direction === "cost" && state !== "rejected")!;
  const sale = (await jan.list()).invoices.find(({ direction }) => direction === "sales")!;
  await jan.send(`invoices/${cost.id}/paid`, { paid: true });
  expect((await jan.send(`invoices/${sale.id}/paid`, { paid: true }))[0]).toBe(409);
  const eva = api.person("eva");
  expect((await eva.send("invoices/decide", { ids: [cost.id], state: "rejected" }))[0]).toBe(404);
  expect(await eva.status(`invoices/${cost.id}`)).toBe(404);
  expect(await events("jan")).toEqual([["paid", cost.id, null]]);
  expect(await events("eva")).toEqual([]);
});
