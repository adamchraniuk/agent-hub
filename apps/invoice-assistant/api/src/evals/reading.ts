import { type ModelCall, ModelFailure, ProviderFailure } from "agent-models";
import { type Batch, type BatchScenario, type Check, marksOf } from "evals";
import { type EvalCase, type Evaluation, hashText, NotRun, stableJson } from "evals/server";
import { z } from "zod";
import type { Finding, Line, Unsure } from "../../../shared/types.ts";
import { askAbout, form, invoiceFrom, SYSTEM } from "../documents/read.ts";
import { type Checked, findAll } from "../findings/find.ts";
import { invoiceOf } from "../imports/bringIn.ts";
import { type ReadInvoice, Refused } from "../imports/source.ts";
import { sidesOf, unsureOn } from "../invoices/sides.ts";
import { DEMO } from "../office/demo.ts";
import { type EvalFile, FILES, KINDS } from "./files.ts";

const TODAY = "2026-11-20";

const MARKS = ["right", "empty", "wrong but shown", "silently wrong"] as const;
type Mark = (typeof MARKS)[number];

const FIELDS = {
  number: "number", issuedOn: "date of issue", soldOn: "date of sale", dueOn: "payment due", paidOn: "paid",
  sellerName: "seller's name", sellerTaxId: "seller's tax no.", sellerAddress: "seller's address",
  buyerName: "buyer's name", buyerTaxId: "buyer's tax no.", buyerAddress: "buyer's address",
  currency: "currency", outOfScope: "out of scope", net: "net", vat: "VAT", gross: "gross",
  lineNames: "lines: names", linePrices: "lines: quantities and prices", lineAmounts: "lines: rates and amounts",
} as const;
type Field = keyof typeof FIELDS;
const ALL = Object.keys(FIELDS) as Field[];
const AMOUNTS_AND_NUMBERS: Field[] = ["number", "sellerTaxId", "buyerTaxId", "net", "vat", "gross", "linePrices", "lineAmounts"];

/** The invoice as the Office would have it, once for each Company on it. A person names the Company when none was found. */
function inOffice(read: ReadInvoice): Checked[] {
  const companies = DEMO.map(({ name, taxId }) => ({ id: name, name, taxId }));
  const found = sidesOf(companies, read);
  return (found.length ? found : [{ direction: "cost" as const, companyId: "", byName: false }]).map((side) => {
    const { lines, knowsDiscounts, ...invoice } = invoiceOf(read, { id: side.direction, owner: "eval", source: "file", importId: null, ...side, unsure: unsureOn(read.unsure, side) });
    return { ...invoice, partner: invoice[side.direction === "sales" ? "buyer" : "seller"].name, lines: lines.map(({ vatRate, ...line }) => ({ ...line, discount: line.discount ?? (knowsDiscounts ? 0 : null), rate: vatRate })) };
  });
}

type LinePart = "quantity" | "unitPrice" | "vatRate" | "net" | "vat";
/** The values about which a Finding says that something is wrong with them. */
function concerned(finding: Finding): { fields: Field[]; line?: { at: number | "all"; parts: LinePart[] } }[] {
  switch (finding.kind) {
    case "tax_id": return [{ fields: [finding.side === "seller" ? "sellerTaxId" : "buyerTaxId"] }];
    case "sums": return finding.parts.map(({ part, line }) => {
      if (line) return { fields: [], line: { at: line.at - 1, parts: part === "net" ? ["quantity", "unitPrice", "net"] : ["vatRate", "net", "vat"] } };
      if (part === "gross") return { fields: ["net", "vat", "gross"] };
      return { fields: [part], line: { at: "all", parts: part === "net" ? ["net"] : ["vatRate", "net"] } };
    });
    // It repeats the date and the amount as true and says only that nobody has paid.
    case "unpaid": return [];
    // These need other Invoices, and here each one is alone.
    case "duplicate": case "missing": return [];
  }
}

const loose = (value: unknown) => (typeof value === "string" ? value.toLowerCase().replace(/[^\p{L}\p{N}/]/gu, "") : JSON.stringify(value));
const same = (a: unknown, b: unknown) => loose(a) === loose(b);
const shown = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));

const NAMES = { lineNames: ["name"], linePrices: ["quantity", "unitPrice"], lineAmounts: ["vatRate", "net", "vat"] } as const;
/** A placeholder stands in these when they are unsure. In a tax number the read text stays. */
const PLACEHOLDER = new Set<Unsure>(["number", "issuedOn", "soldOn", "dueOn", "paidOn", "seller", "buyer", "currency", "net", "vat", "gross"]);

export function checksOf(read: ReadInvoice | null, { paper, outOfScope, covered }: Pick<EvalFile, "paper" | "outOfScope" | "covered">): { checks: Check[]; findings: Finding[] } {
  const check = (id: Field, mark: Mark, actual?: string): Check => ({ id, expected: FIELDS[id], pass: mark === "right", mark, ...(actual && { actual }) });
  if (!read) return { checks: ALL.map((id) => check(id, "empty")), findings: [] };

  const invoices = inOffice(read);
  const findings = findAll(invoices, TODAY);
  const about = findings.flatMap(concerned);
  const unsure = new Set(invoices.flatMap((one) => one.unsure));

  const value = (id: Field, got: unknown, right: unknown, name?: Unsure): Check => {
    const known = name && unsure.has(name) && PLACEHOLDER.has(name) ? null : got;
    const isEmpty = known === null || known === "";
    const isShown = (name && unsure.has(name)) || about.some(({ fields }) => fields.includes(id));
    if (covered === id) return isEmpty && isShown ? check(id, "right") : check(id, isShown ? "wrong but shown" : "silently wrong", `${isEmpty ? "nothing, and no word that it is there" : shown(known)} instead of a value marked as unread`);
    if (same(known ?? "", right ?? "")) return check(id, "right");
    if (isEmpty) return check(id, "empty");
    return check(id, isShown ? "wrong but shown" : "silently wrong", `${shown(known)} instead of ${shown(right) || "nothing"}`);
  };

  // The program keeps no lines of an Invoice out of scope. When it missed that, its lines still have to be those on the paper.
  const lines = outOfScope.length && !read.lines.length ? [] : paper.lines;
  const ofLines = (id: keyof typeof NAMES): Check => {
    if (!read.lines.length && lines.length) return check(id, "empty");
    const wrong = Array.from({ length: Math.max(lines.length, read.lines.length) }, (_, at) => at).flatMap((at) => {
      const [got, right] = [read.lines[at], lines[at]];
      const isCovered = covered === "line" && at === 0 && id === "linePrices";
      const isWrong = (part: (typeof NAMES)[typeof id][number]) => !got || !right || (isCovered ? got[part] !== 0 || !unsure.has("lines") : !same(got[part], right[part]));
      return NAMES[id].filter(isWrong).map((part) => ({ at, part, got: got?.[part], right: right?.[part] }));
    });
    if (!wrong.length) return check(id, "right");
    const isShown = unsure.has("lines") || wrong.every(({ at, part }) => about.some(({ line }) => line && (line.at === "all" || line.at === at) && (line.parts as (keyof Line)[]).includes(part)));
    const some = wrong.slice(0, 3).map(({ at, part, got, right }) => `line ${at + 1}, ${part}: ${shown(got) ?? "no line"} instead of ${shown(right) ?? "no line"}`);
    return check(id, isShown ? "wrong but shown" : "silently wrong", `${some.join("; ")}${wrong.length > some.length ? `; and ${wrong.length - some.length} more` : ""}`);
  };

  return {
    findings,
    checks: [
      value("number", read.number, paper.number, "number"),
      value("issuedOn", read.issuedOn, paper.issuedOn, "issuedOn"),
      value("soldOn", read.soldOn, paper.soldOn, "soldOn"),
      value("dueOn", read.dueOn, paper.dueOn, "dueOn"),
      value("paidOn", read.paidOn ?? null, paper.paidOn, "paidOn"),
      value("sellerName", read.seller.name, paper.seller.name, "seller"),
      value("sellerTaxId", read.seller.taxId, paper.seller.taxId, "sellerTaxId"),
      value("sellerAddress", read.seller.address, paper.seller.address),
      value("buyerName", read.buyer.name, paper.buyer.name, "buyer"),
      value("buyerTaxId", read.buyer.taxId, paper.buyer.taxId, "buyerTaxId"),
      value("buyerAddress", read.buyer.address, paper.buyer.address),
      value("currency", read.currency, paper.currency, "currency"),
      value("outOfScope", read.outOfScope ?? [], outOfScope),
      value("net", read.net, paper.net, "net"),
      value("vat", read.vat, paper.vat, "vat"),
      value("gross", read.gross, paper.gross, "gross"),
      ofLines("lineNames"), ofLines("linePrices"), ofLines("lineAmounts"),
    ],
  };
}

type FileCase = EvalCase & { file: EvalFile };
export const idOf = ({ name }: EvalFile) => name.replace(/\.\w+$/, "");
const CASES: FileCase[] = FILES.map((file) => ({ id: idOf(file), group: file.kind, title: file.paper.number, content: { kind: file.kind, paper: file.paper, outOfScope: file.outOfScope }, file }));

const row = (cells: string[]) => `| ${cells.join(" | ")} |`;
const total = (marks: Record<string, number>) => Object.values(marks).reduce((sum, count) => sum + count, 0);

function summary(batch: Batch, baseline?: Batch): string {
  const measured = Object.entries(batch.scenarios).filter(([, { runs }]) => runs);
  const kinds = KINDS.filter((kind) => measured.some(([, { category }]) => category === kind));
  const cell = (of: BatchScenario[], ids?: Field[]) => {
    const marks = marksOf(of, ids);
    return [`${marks.right ?? 0}/${total(marks)}`, ...MARKS.slice(1).flatMap((mark) => (marks[mark] ? `${marks[mark]} ${mark}` : []))].join(", ");
  };
  const byKind = (ids?: Field[]) => [...kinds.map((kind) => cell(measured.flatMap(([, one]) => (one.category === kind ? one : [])), ids)), cell(measured.map(([, one]) => one), ids)];
  const silent = ({ scenarios }: Batch, ids?: Field[]) => marksOf(Object.values(scenarios), ids)["silently wrong"] ?? 0;
  const before = (ids?: Field[]) => (baseline ? ` (baseline: ${silent(baseline, ids)})` : "");
  const wrong = measured.flatMap(([id, { expectations }]) => Object.values(expectations).flatMap(({ expected, marks = {}, actual = [] }) =>
    (actual.length ? row([id, expected, MARKS.slice(2).filter((mark) => marks[mark]).join(", "), actual.join("<br>").replace(/\|/g, "/")]) : [])));
  return [
    `**Silently wrong values: ${silent(batch)}${before()}**, of them in amounts, tax numbers and invoice numbers: ${silent(batch, AMOUNTS_AND_NUMBERS)}${before(AMOUNTS_AND_NUMBERS)}. Silently wrong means: not marked as unsure, and no Finding of the program says anything against it. A run passes when it has none.`,
    "",
    "Right values, and what became of the others:",
    "",
    row(["Field", ...kinds, "all"]), row(["---", ...kinds.map(() => "---"), "---"]),
    ...ALL.map((id) => row([FIELDS[id], ...byKind([id])])),
    row(["**all**", ...byKind()]),
    ...(wrong.length ? ["", row(["File", "Field", "Mark", "Read"]), "|---|---|---|---|", ...wrong] : []),
  ].join("\n");
}

/** Null when the document was refused or the answer did not fit the form: then nothing was read, and the person sees that. */
async function readFile(file: EvalFile, model: ModelCall) {
  const type = file.name.endsWith(".pdf") ? "application/pdf" : "image/jpeg";
  try {
    const { said, pages, written } = await askAbout({ content: await file.content(), type }, model, new AbortController().signal);
    return { said, read: invoiceFrom(said, { key: file.name, today: TODAY, pages, written }) };
  } catch (error) {
    if (error instanceof ProviderFailure) throw new NotRun(error.message);
    if (error instanceof Refused || error instanceof ModelFailure) return { said: error.message, read: null };
    throw error;
  }
}

export const readingEval = (open: () => { model: ModelCall; spec: string }): Evaluation<FileCase> => ({
  name: "reading",
  title: "Reading of documents",
  command: "bun run eval",
  today: [TODAY],
  cases: CASES,
  calls: () => 1,
  promptHash: hashText(stableJson({ system: SYSTEM, form: z.toJSONSchema(form) })),
  atOnce: 4,
  async open() {
    const { model, spec } = open();
    return {
      model: spec,
      async play({ file }) {
        const { said, read } = await readFile(file, model);
        const { checks, findings } = checksOf(read, file);
        return { passed: checks.every(({ mark }) => mark !== "silently wrong"), checks, detail: { said, findings } };
      },
    };
  },
  summary,
});
