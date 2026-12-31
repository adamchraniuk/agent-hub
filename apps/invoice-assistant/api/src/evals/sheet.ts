import PDFDocument from "pdfkit";
import type { Line, Party } from "../../../shared/types.ts";
import { BOLD, FONT, type Paper, PEN, printed, rateOf } from "./paper.ts";

export interface SheetLine extends Line {
  /** What stands in the column "Rabat". */
  discount?: number;
  /** The net price before the discount, when the price after it is printed too. */
  listPrice?: number;
  grossPrice?: number;
}

const COLUMNS = {
  at: ["Lp.", 20], name: ["Nazwa towaru lub usługi", 0], quantity: ["Ilość", 36], unit: ["J.m.", 30], listPrice: ["Cena kat. netto", 48], discount: ["Rabat", 34], unitPrice: ["Cena netto", 48],
  priceAfter: ["Cena po rabacie", 48], grossPrice: ["Cena brutto", 48], vatRate: ["VAT", 28], net: ["Wartość netto", 56], vat: ["Kwota VAT", 50], gross: ["Wartość brutto", 58],
} as const satisfies Record<string, [name: string, width: number]>;
export type Column = keyof typeof COLUMNS;

/** How many of the last characters of a value a spot of ink covers. */
const COVERED = { number: 4, dueOn: 2, sellerTaxId: 4 } as const;

/** An invoice with the things that make a real one hard to read. */
export interface Sheet extends Paper {
  lines: SheetLine[];
  columns: Column[];
  recipient?: Party;
  /** Other numbers and dates in the head, which are not those of the invoice. */
  others?: [name: string, value: string][];
  /** Stands in place of the payment date. */
  dueText?: string;
  byRate?: boolean;
  /** A sum at the end of a page, again at the start of the next one. */
  carried?: boolean;
  partPaid?: { amount: number; on: string };
  over?: "stamp" | "pen";
  /** Cannot be read. "line" is the quantity and the price of the first line. */
  covered?: keyof typeof COVERED | "line";
}

export function sheetPdf(sheet: Sheet): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = new PDFDocument({ size: "A4", margin: 30, info: { CreationDate: new Date(0) } });
  const parts: Buffer[] = [];
  const done = new Promise<Uint8Array<ArrayBuffer>>((resolve, fail) => pdf.on("data", (part: Buffer) => parts.push(part)).on("end", () => resolve(new Uint8Array(Buffer.concat(parts)))).on("error", fail));
  const [left, right] = [40, 555];
  const money = (grosze: number) => printed(grosze, "classic");
  const write = (text: string, x: number, y: number, options: PDFKit.Mixins.TextOptions = {}, bold = false, size = 8.5) => {
    pdf.font(bold ? BOLD : FONT).fontSize(size).fillColor("#111111").text(text, x, y, options);
    return pdf.y;
  };
  const spill = (what: keyof typeof COVERED, text: string, x: number, y: number, size: number) => {
    if (sheet.covered !== what) return;
    const from = x + pdf.widthOfString(text.slice(0, -COVERED[what]));
    const to = x + pdf.widthOfString(text);
    const [middle, half, high] = [y + size * 0.6, (to - from) / 2 + 3, size * 0.62];
    pdf.fillColor("#15131c");
    pdf.ellipse(from + half - 3, middle, half, high).fill();
    pdf.ellipse(from + half * 0.5, middle - 1, half * 0.55, high * 1.15).fill();
    pdf.ellipse(to - half * 0.3, middle + 1.5, half * 0.5, high * 1.1).fill();
    pdf.circle(to + 9, middle + 7, 1.6).fill();
    pdf.circle(from - 4, middle + 11, 1.1).fill();
  };

  const title = `${sheet.title} nr ${sheet.number}`;
  write(title, left, 36, {}, true, 13);
  spill("number", title, left, 36, 13);
  const days: [string, string][] = [["Data wystawienia", sheet.issuedOn], ...(sheet.soldOn ? [["Data sprzedaży", sheet.soldOn] as [string, string]] : []), ...(sheet.dueOn ?? sheet.dueText ? [["Termin płatności", (sheet.dueOn ?? sheet.dueText)!] as [string, string]] : [])];
  let y = 62;
  days.forEach(([name, value], at) => {
    write(`${name}: ${value}`, left, y + at * 13);
    if (name === "Termin płatności") spill("dueOn", `${name}: ${value}`, left, y + at * 13, 8.5);
  });
  sheet.others?.forEach(([name, value], at) => write(`${name}: ${value}`, 300, y + at * 13));
  y += Math.max(days.length, sheet.others?.length ?? 0) * 13 + 12;

  const sides: [string, Party][] = [["Sprzedawca", sheet.seller], ["Nabywca", sheet.buyer], ...(sheet.recipient ? [["Odbiorca", sheet.recipient] as [string, Party]] : [])];
  const width = (right - left) / sides.length;
  y = Math.max(...sides.map(([name, { name: who, address, taxId }], at) => {
    const x = left + at * width;
    const options = { width: width - 12 };
    let bottom = write(name, x, y, options, true);
    bottom = write(who, x, bottom + 3, options);
    bottom = write(address, x, bottom + 1, options);
    const [under, number] = [bottom + 1, `NIP: ${taxId}`];
    if (taxId) bottom = write(number, x, under, options);
    if (at === 0) spill("sellerTaxId", number, x, under, 8.5);
    return bottom;
  })) + 16;

  const free = right - left - sheet.columns.reduce((sum, name) => sum + COLUMNS[name][1], 0);
  let next = left;
  const columns = sheet.columns.map((name) => {
    const [title, fixed] = COLUMNS[name];
    const x = next;
    next += fixed || free;
    return { name, title, x, width: (fixed || free) - 4, align: ["at", "name", "unit"].includes(name) ? "left" as const : "right" as const };
  });
  const cell = (line: SheetLine, at: number): Record<Column, string> => ({
    at: `${at + 1}`, name: line.name, quantity: String(line.quantity).replace(".", ","), unit: line.unit, listPrice: money(line.listPrice ?? 0), discount: `${line.discount ?? 0}%`, unitPrice: money(line.unitPrice), priceAfter: money(line.unitPrice),
    grossPrice: money(line.grossPrice ?? 0), vatRate: rateOf(line.vatRate), net: money(line.net), vat: money(line.vat), gross: money(line.gross),
  });
  const rule = () => { pdf.moveTo(left, y - 3).lineTo(right, y - 3).lineWidth(0.4).strokeColor("#888888").stroke(); };
  const head = () => {
    y = Math.max(...columns.map(({ title, x, width, align }) => write(title, x, y, { width, align }, true, 6.5))) + 6;
    rule();
  };
  const sumOf = (lines: Line[]) => (["net", "vat", "gross"] as const).map((part) => [part, money(lines.reduce((sum, line) => sum + line[part], 0))] as const);
  const sums = (name: string, lines: Line[]) => {
    write(name, left, y, {}, true, 7);
    for (const [part, value] of sumOf(lines)) { const at = columns.find((one) => one.name === part); if (at) write(value, at.x, y, { width: at.width, align: "right" }, true, 7); }
    y += 15;
  };
  head();
  sheet.lines.forEach((line, at) => {
    if (y > 620) {
      if (sheet.carried) sums("Do przeniesienia", sheet.lines.slice(0, at));
      pdf.addPage();
      write(`${title}, strona 2`, left, 30, {}, false, 7);
      y = 50;
      head();
      if (sheet.carried) sums("Z przeniesienia", sheet.lines.slice(0, at));
    }
    const texts = cell(line, at);
    const top = y;
    const bottoms = columns.map(({ name, x, width, align }) => {
      const bottom = write(texts[name], x, top, { width, align }, false, 7.5);
      if (at === 0 && (name === "quantity" || name === "unitPrice") && sheet.covered === "line") {
        pdf.fillColor("#15131c").ellipse(x + width - 14, top + 4, 21, 8).fill();
        pdf.ellipse(x + width - 4, top + 6, 12, 7).fill();
      }
      return bottom;
    });
    y = Math.max(...bottoms) + 7;
    rule();
  });

  y += 10;
  if (sheet.byRate) {
    write("Zestawienie według stawek VAT", left, y, {}, true, 7.5);
    y += 13;
    const row = (cells: string[], bold = false) => {
      cells.forEach((text, at) => write(text, left + [0, 60, 130, 200][at]!, y, { width: at ? 65 : 55, align: at ? "right" : "left" }, bold, 7.5));
      y += 13;
    };
    row(["Stawka", "Netto", "VAT", "Brutto"], true);
    for (const rate of new Set(sheet.lines.map(({ vatRate }) => vatRate))) row([rateOf(rate), ...sumOf(sheet.lines.filter(({ vatRate }) => vatRate === rate)).map(([, value]) => value)]);
    row(["Razem", money(sheet.net), money(sheet.vat), money(sheet.gross)], true);
    y += 8;
  }
  const total = y;
  for (const [name, value] of [["Razem netto", sheet.net], ["Razem VAT", sheet.vat], ["Razem brutto", sheet.gross]] as const) { write(`${name}: ${money(value)} ${sheet.currency}`, left, y, {}, name === "Razem brutto", 10); y += 17; }
  if (sheet.partPaid) {
    write(`Zapłacono ${sheet.partPaid.on}: ${money(sheet.partPaid.amount)} ${sheet.currency}`, left, y);
    write(`Pozostaje do zapłaty: ${money(sheet.gross - sheet.partPaid.amount)} ${sheet.currency}`, left, y + 14, {}, true, 10);
    y += 34;
  }
  if (sheet.note) write(sheet.note, left, y + 10, { width: 420 });

  if (sheet.over === "stamp") {
    pdf.save().rotate(-9, { origin: [130, total + 28] }).opacity(0.6).lineWidth(2).strokeColor("#a3182b").rect(60, total + 4, 150, 48).stroke();
    pdf.font(BOLD).fontSize(14).fillColor("#a3182b").text("WPŁYNĘŁO", 60, total + 10, { width: 150, align: "center" }).fontSize(12).text("2026-11-19  L.dz. 884", 60, total + 30, { width: 150, align: "center" });
    pdf.restore();
  }
  if (sheet.over === "pen") {
    pdf.save().opacity(0.8).lineWidth(1.4).strokeColor("#1d2f8f");
    pdf.moveTo(38, total + 46).bezierCurveTo(70, total + 22, 90, total + 62, 120, total + 34).bezierCurveTo(140, total + 18, 150, total + 60, 185, total + 36).bezierCurveTo(200, total + 24, 215, total + 52, 260, total + 30).stroke();
    pdf.moveTo(60, 44).bezierCurveTo(130, 36, 190, 52, 270, 40).stroke();
    pdf.rotate(-6, { origin: [300, total + 10] }).font(PEN).fontSize(15).fillColor("#1d2f8f").text("konto 402-01, MPK 15", 290, total + 6).text("spr. 21.11  J.K.", 300, total + 28);
    pdf.restore();
  }
  pdf.end();
  return done;
}
