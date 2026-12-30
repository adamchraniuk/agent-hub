import { parseArgs } from "node:util";
import { endUsage, evalUsage } from "model-usage";
import { openModel } from "../core/model.ts";
import { askAbout, invoiceFrom } from "../documents/read.ts";
import type { ReadInvoice } from "../imports/source.ts";
import { type EvalFile, FILES, type Kind, KINDS, some } from "./files.ts";

const { values } = parseArgs({ args: process.argv.slice(2), options: { files: { type: "string", default: String(FILES.length) }, model: { type: "string", default: process.env.MODEL ?? "" } } });
evalUsage();
const model = openModel(values.model);
const chosen = some(Number(values.files));
if (!model || !chosen.length) {
  console.error("Usage: bun run eval --model claude-code:haiku --files 12");
  process.exit(1);
}

type Mark = "right" | "empty" | "wrong";
const loose = (value: unknown) => (typeof value === "string" ? value.toLowerCase().replace(/[^\p{L}\p{N}/]/gu, "") : JSON.stringify(value));
const mark = (read: unknown, right: unknown): Mark => (loose(read) === loose(right) ? "right" : read === null || read === "" ? "empty" : "wrong");

function marksOf(read: ReadInvoice, { paper, outOfScope }: EvalFile): Record<string, Mark> {
  const unsure = new Set<string>(read.unsure);
  const found = <Value>(name: string, value: Value) => (unsure.has(name) ? null : value);
  const lines = outOfScope.length ? [] : paper.lines;
  const each = (of: (line: (typeof lines)[number]) => unknown) => mark(read.lines.map(of), lines.map(of));
  return {
    number: mark(found("number", read.number), paper.number),
    "date of issue": mark(found("issuedOn", read.issuedOn), paper.issuedOn),
    "date of sale": mark(found("soldOn", read.soldOn), paper.soldOn),
    "payment due": mark(found("dueOn", read.dueOn), paper.dueOn),
    paid: mark(read.paidOn ?? null, paper.paidOn),
    "seller's name": mark(read.seller.name, paper.seller.name),
    "seller's tax no.": mark(read.seller.taxId, paper.seller.taxId),
    "seller's address": mark(read.seller.address, paper.seller.address),
    "buyer's name": mark(read.buyer.name, paper.buyer.name),
    "buyer's tax no.": mark(read.buyer.taxId, paper.buyer.taxId),
    "buyer's address": mark(read.buyer.address, paper.buyer.address),
    currency: mark(found("currency", read.currency), paper.currency),
    "out of scope": mark(read.outOfScope, outOfScope),
    net: mark(found("net", read.net), paper.net),
    vat: mark(found("vat", read.vat), paper.vat),
    gross: mark(found("gross", read.gross), paper.gross),
    "lines: names": each(({ name }) => loose(name)),
    "lines: quantities and prices": each(({ quantity, unitPrice }) => [quantity, unitPrice]),
    "lines: rates and amounts": each(({ vatRate, net, vat }) => [vatRate, net, vat]),
  };
}

const results: { kind: Kind; marks: Record<string, Mark> }[] = [];
const failed: string[] = [];
await Promise.all(chosen.map(async (file) => {
  const began = Date.now();
  try {
    const type = file.name.endsWith(".pdf") ? "application/pdf" : "image/jpeg";
    const { said, pages } = await askAbout({ content: await file.content(), type }, model, new AbortController().signal);
    const marks = marksOf(invoiceFrom(said, { key: file.name, today: "2026-12-30", pages }), file);
    results.push({ kind: file.kind, marks });
    const bad = Object.entries(marks).filter(([, value]) => value !== "right").map(([name, value]) => `${name} (${value})`);
    console.log(`${file.name}  ${Math.round((Date.now() - began) / 1000)} s  ${bad.join(", ") || "all right"}`);
  } catch (error) {
    failed.push(file.name);
    console.log(`${file.name}  no answer: ${(error as Error).message}`);
  }
}));

const kinds = KINDS.filter((kind) => results.some((one) => one.kind === kind));
const cell = (of: typeof results, name: string) => {
  const count = (value: Mark) => of.filter(({ marks }) => marks[name] === value).length;
  return `${count("right")}/${of.length}${count("empty") ? `, ${count("empty")} empty` : ""}`;
};
const row = (cells: string[]) => `| ${cells.join(" | ")} |`;
console.log(`\n${values.model}, measured on ${results.length} of ${FILES.length} files${failed.length ? `, no answer for ${failed.length}` : ""}. Right values, and how many of the others were left empty:\n`);
console.log([
  row(["Field", ...kinds, "all"]), row(["---", ...kinds.map(() => "---"), "---"]),
  ...Object.keys(results[0]?.marks ?? {}).map((name) => row([name, ...kinds.map((kind) => cell(results.filter((one) => one.kind === kind), name)), cell(results, name)])),
].join("\n"));
await endUsage();
