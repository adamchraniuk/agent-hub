import { expect, test } from "bun:test";
import type { ModelCall } from "agent-models";
import type { Invoice, Office } from "../../../shared/types.ts";
import { pdfOf } from "../evals/paper.ts";
import { openInvoices, SCREEN } from "../testing/app.ts";
import { answerOf, paper } from "../testing/papers.ts";

const { person, request, setToday } = await openInvoices({ today: "2026-11-20", model: (async ({ schema }) => ({ value: schema.parse({ ...answerOf(paper), issuedOn: null }), usage: { input: 0, output: 0 } })) as ModelCall });

const everything = async (who: ReturnType<typeof person>) => {
  const { invoices } = await who.list();
  return { office: await who.office(), invoices: await Promise.all(invoices.map(({ id }) => who.ask<Invoice>(`invoices/${id}`))) };
};

test("the first visit makes an Office with three Companies, one of them Northdesk", async () => {
  const { companies } = await person("ola").office();
  expect(companies.map(({ name }) => name)).toEqual(["Northdesk", "Kwarcowa Piekarnia", "Studio Trzmiel"]);
});

test("a page that asks for many things at its first visit gets one Office", async () => {
  const eva = person("eva");
  const [office, first, second] = await Promise.all([eva.office(), eva.list(), eva.list()]);
  expect(office.companies).toHaveLength(3);
  expect(first).toEqual(second);
  expect(await eva.list()).toEqual(first);
});

test("nobody sees or changes the data of another person", async () => {
  const [adam, basia] = [person("adam", "admin"), person("basia")];
  const [his, hers] = [await everything(adam), await everything(basia)];
  const ids = ({ office, invoices }: typeof his) => [...office.companies, ...invoices].map(({ id }) => id);
  expect(ids(his).filter((id) => ids(hers).includes(id))).toEqual([]);

  const missing = await request("invoices/00000000-0000-4000-8000-000000000000", basia.session);
  const foreign = await request(`invoices/${his.invoices[0]!.id}`, basia.session);
  expect([foreign.status, await foreign.json()]).toEqual([404, await missing.json()]);
  expect((await basia.list({ company: his.office.companies[0]!.id })).invoices).toEqual([]);

  setToday("2026-11-21");
  await basia.ask("office/restore", "POST");
  setToday("2026-11-20");
  expect(await everything(adam)).toEqual(his);
});

test("restoring gives the same data again", async () => {
  const celina = person("celina");
  const before = await everything(celina);
  expect(await celina.ask<Office>("office/restore", "POST")).toEqual(before.office);
  expect(await everything(celina)).toEqual(before);
});

test("restoring later moves the dates to that day, also over the end of a year", async () => {
  const darek = person("darek");
  const before = await everything(darek);
  // Findings follow the day also without a restore: a payment gets late.
  const lasting = ({ office, invoices }: typeof before) => ({ office, invoices: invoices.map(({ attention: _, findings: __, ifPaid: ___, ...rest }) => rest) });
  setToday("2027-01-02");
  expect(lasting(await everything(darek))).toEqual(lasting(before));
  const { months } = await darek.ask<Office>("office/restore", "POST");
  const after = await everything(darek);
  setToday("2026-11-20");
  expect(months).toEqual(["2027-01", "2026-12", "2026-11", "2026-10", "2026-09"]);
  expect(after.invoices).toHaveLength(before.invoices.length);
  expect(after.invoices[0]!.issuedOn).toBe("2027-01-02");
  const amounts = ({ invoices }: typeof before) => invoices.map(({ id, gross }) => `${id} ${gross}`).sort();
  expect(amounts(after)).toEqual(amounts(before));
});

test("many restores at the same time leave one whole Office", async () => {
  const filip = person("filip");
  const before = await everything(filip);
  await Promise.all(Array.from({ length: 5 }, () => filip.ask("office/restore", "POST")));
  expect(await everything(filip)).toEqual(before);
});

test("the data is for anybody with a session, also a guest in the hub's frame, and for nobody without one", async () => {
  const routes = [["GET", "office"], ["GET", "invoices"], ["GET", "invoices/x"], ["POST", "office/restore"]] as const;
  for (const [method, path] of routes) {
    expect([path, (await request(path, {}, method)).status]).toEqual([path, 401]);
    expect([401, 403]).not.toContain(await person("gosia", "guest").status(path, method));
  }
});

test("only the app's own screen may use a session, and another page or host may not", async () => {
  const { session } = person("ola");
  const status = async (headers: Record<string, string>) => (await request("office/restore", { ...session, ...headers }, "POST")).status;
  expect(await status({ origin: SCREEN, "sec-fetch-site": "same-origin" })).toBe(201);
  expect(await status({ origin: "http://127.0.0.1:3030", "sec-fetch-site": "same-site" })).toBe(403);
  expect(await status({ origin: "https://example.com" })).toBe(403);
  expect(await status({ host: "invoices.example.com" })).toBe(403);
});

test("errors are in the language of the person", async () => {
  const said = async (language: string) => (await (await request("invoices/x", { ...person("ola").session, "accept-language": language })).json()) as { error: string };
  expect([await said("pl"), await said("en")]).toEqual([{ error: "Nie ma takiej faktury." }, { error: "There is no such invoice." }]);
});

test("the Office of a guest moves to the account at sign-in, with everything that was done in it", async () => {
  const guest = person("gosc-1", "guest");
  // The address of the screen lets a guest in only through the hub, which asks for them.
  const before = await guest.list();
  const waiting = before.invoices.find(({ state, attention }) => state === "to_check" && !attention.length)!;
  await guest.send("invoices/decide", { ids: [waiting.id], state: "approved" });
  const account = person("hela", "user", ["gosc-1"]);
  const [office, list] = await Promise.all([account.office(), account.list()]);
  expect(office.companies).toHaveLength(3);
  expect(list.invoices.map(({ id }) => id)).toEqual(before.invoices.map(({ id }) => id));
  expect((await account.ask<Invoice>(`invoices/${waiting.id}`)).state).toBe("approved");
  await account.ask("office/restore", "POST");
  expect((await account.list()).invoices.map(({ id }) => id)).toEqual(before.invoices.map(({ id }) => id));
  // The same browser may be a guest again.
  expect((await guest.list()).invoices).toHaveLength(before.invoices.length);
});

test("an account that already has an Office keeps its own", async () => {
  const [mine, guests] = [await everything(person("igor")), await everything(person("gosc-2", "guest"))];
  const signedIn = person("igor", "user", ["gosc-2"]);
  expect(await everything(signedIn)).toEqual(mine);
  expect(await everything(person("gosc-2", "guest"))).toEqual(guests);
});

test("the day on which an Invoice without a read date was imported makes no month", async () => {
  const wera = person("wera");
  const { months } = await wera.office();
  setToday("2027-02-03");
  await wera.add("bez daty.pdf", await pdfOf(paper));
  expect(await wera.settled()).toMatchObject([{ state: "done" }]);
  expect((await wera.office()).months).toEqual(months);
  setToday("2026-11-20");
});
