import { createRequire } from "node:module";
import PDFDocument from "pdfkit";
import type { Line, Party, VatRate } from "../../../shared/types.ts";

const require = createRequire(import.meta.url);
export const [FONT, BOLD, PEN] = ["DejaVuSans", "DejaVuSans-Bold", "DejaVuSerif-Italic"].map((name) => require.resolve(`dejavu-fonts-ttf/ttf/${name}.ttf`)) as [string, string, string];

export const LAYOUTS = ["classic", "modern", "dense"] as const;

/** What stands on a made-up document. A value that is null is not printed. */
export interface Paper {
  layout: (typeof LAYOUTS)[number];
  title: string;
  number: string;
  issuedOn: string;
  soldOn: string | null;
  dueOn: string | null;
  paidOn: string | null;
  currency: string;
  seller: Party;
  buyer: Party;
  lines: Line[];
  net: number;
  vat: number;
  gross: number;
  /** Printed under the sums. */
  note?: string;
}

const grouped = (whole: string, by: string) => whole.replace(/\B(?=(\d{3})+$)/g, by);
export function printed(grosze: number, layout: Paper["layout"]): string {
  const [whole, part] = (Math.abs(grosze) / 100).toFixed(2).split(".") as [string, string];
  const text = { classic: `${grouped(whole, " ")},${part}`, modern: `${grouped(whole, " ")},${part}`, dense: `${grouped(whole, ".")},${part}` }[layout];
  return grosze < 0 ? `-${text}` : text;
}
export const rateOf = (rate: VatRate) => (rate === "exempt" ? "zw." : `${rate}%`);
const taxIdOf = (taxId: string, layout: Paper["layout"]) => (layout === "modern" ? taxId.replace(/^(\d{3})(\d{3})(\d{2})(\d{2})$/, "$1-$2-$3-$4") : taxId);
function dayOf(iso: string, layout: Paper["layout"]): string {
  const [year, month, day] = iso.split("-") as [string, string, string];
  return { classic: iso, modern: `${day}.${month}.${year} r.`, dense: `${day}/${month}/${year}` }[layout];
}

export function pdfOf(paper: Paper, userPassword?: string): Promise<Uint8Array<ArrayBuffer>> {
  const { layout } = paper;
  // The date of making would change the bytes each time.
  const pdf = new PDFDocument({ size: "A4", margin: 45, userPassword, info: { CreationDate: new Date(0) } });
  const parts: Buffer[] = [];
  const done = new Promise<Uint8Array<ArrayBuffer>>((resolve, fail) => pdf.on("data", (part: Buffer) => parts.push(part)).on("end", () => resolve(new Uint8Array(Buffer.concat(parts)))).on("error", fail));
  const [left, right] = [45, 550];
  const size = layout === "dense" ? 8 : 9.5;
  const accent = { classic: "#000000", modern: "#1f4e79", dense: "#333333" }[layout];
  const money = (grosze: number) => printed(grosze, layout);
  const write = (text: string, x: number, y: number, options: PDFKit.Mixins.TextOptions = {}, bold = false, points = size, color = "#111111") =>
    pdf.font(bold ? BOLD : FONT).fontSize(points).fillColor(color).text(text, x, y, options);

  const days: [string, string][] = [
    ["Data wystawienia", dayOf(paper.issuedOn, layout)],
    ...(paper.soldOn ? [["Data sprzedaży", dayOf(paper.soldOn, layout)] as [string, string]] : []),
    ...(paper.dueOn ? [["Termin płatności", dayOf(paper.dueOn, layout)] as [string, string]] : []),
    ...(paper.paidOn ? [["Zapłacono", dayOf(paper.paidOn, layout)] as [string, string]] : []),
  ];
  const side = (name: string, { name: who, address, taxId }: Party, x: number, y: number) => {
    write(name, x, y, { width: 235 }, true, size, accent);
    write([who, address, ...(taxId ? [`NIP: ${taxIdOf(taxId, layout)}`] : [])].join("\n"), x, pdf.y + 3, { width: 235, lineGap: 2 });
    return pdf.y;
  };

  let y: number;
  if (layout === "classic") {
    write(`${paper.title} nr ${paper.number}`, left, 50, { width: right - left, align: "center" }, true, 15);
    y = pdf.y + 12;
    for (const [name, day] of days) { write(`${name}: ${day}`, left, y, { width: right - left, align: "right" }); y = pdf.y + 2; }
    y = Math.max(side("Sprzedawca", paper.seller, left, y + 12), side("Nabywca", paper.buyer, 310, y + 12)) + 20;
  } else if (layout === "modern") {
    pdf.rect(0, 0, 596, 22).fill(accent);
    write(paper.seller.name, left, 45, { width: 260 }, true, 13, accent);
    write(paper.title.toUpperCase(), 310, 45, { width: 240, align: "right" }, true, 13, accent);
    write(paper.number, 310, pdf.y + 2, { width: 240, align: "right" }, false, 11);
    const top = pdf.y + 25;
    y = top;
    for (const [name, day] of days) { write(name, 370, y, { width: 95 }); write(day, 465, y, { width: 85, align: "right" }); y += 15; }
    y = Math.max(y, side("Wystawca", paper.seller, left, top)) + 14;
    y = side("Wystawiono dla", paper.buyer, left, y) + 20;
  } else {
    write(`${paper.title}  ${paper.number}`, left, 45, {}, true, 11);
    write(days.map(([name, day]) => `${name}: ${day}`).join("   "), left, pdf.y + 6, { width: right - left });
    y = pdf.y + 10;
    y = Math.max(side("Nabywca:", paper.buyer, left, y), side("Sprzedawca:", paper.seller, 310, y)) + 12;
  }

  const columns: [name: string, x: number, width: number, align: "left" | "right", of: (line: Line, at: number) => string][] = [
    ["Lp.", left, 22, "left", (_, at) => `${at + 1}`],
    [layout === "modern" ? "Opis" : "Nazwa towaru lub usługi", 68, 152, "left", ({ name }) => name],
    ["Ilość", 222, 42, "right", ({ quantity }) => String(quantity).replace(".", ",")],
    ["J.m.", 268, 36, "left", ({ unit }) => unit],
    ["Cena netto", 304, 56, "right", ({ unitPrice }) => money(unitPrice)],
    ["VAT", 362, 30, "right", ({ vatRate }) => rateOf(vatRate)],
    ["Netto", 394, 52, "right", ({ net }) => money(net)],
    ["Kwota VAT", 447, 48, "right", ({ vat }) => money(vat)],
    ["Brutto", 496, 54, "right", ({ gross }) => money(gross)],
  ];
  const small = size - 1.5;
  const head = () => {
    if (layout === "modern") pdf.rect(left - 4, y - 5, right - left + 8, 24).fill("#dce6f1");
    for (const [name, x, width, align] of columns) write(name, x, y, { width, align }, true, small - 0.5);
    y += 24;
  };
  head();
  paper.lines.forEach((line, at) => {
    if (y > 740) { pdf.addPage(); y = 50; head(); }
    let bottom = y;
    for (const [, x, width, align, of] of columns) { write(of(line, at), x, y, { width, align }, false, small); bottom = Math.max(bottom, pdf.y); }
    y = bottom + (layout === "dense" ? 3 : 7);
    if (layout !== "dense") pdf.moveTo(left, y - 4).lineTo(right, y - 4).lineWidth(0.4).strokeColor("#999999").stroke();
  });
  if (y > 660) { pdf.addPage(); y = 50; }

  y += 12;
  for (const [name, value] of [["Razem netto", paper.net], ["Razem VAT", paper.vat], [layout === "modern" ? "DO ZAPŁATY" : "Razem brutto", paper.gross]] as const) {
    const last = value === paper.gross && name !== "Razem netto";
    write(name, 310, y, { width: 110 }, last, last ? size + 2 : size);
    write(`${money(value)} ${paper.currency}`, 420, y, { width: 130, align: "right" }, last, last ? size + 2 : size);
    y += last ? 24 : 17;
  }
  if (paper.note) write(paper.note, left, y + 14, { width: right - left });
  pdf.end();
  return done;
}
