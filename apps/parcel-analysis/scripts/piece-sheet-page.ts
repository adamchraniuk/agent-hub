import { garden3D } from "@/components/scene3d";
import { LookStudio } from "@/components/lookStudio";
import { showSpecies } from "@/lib/garden/catalogue";
import { buildPiece } from "@/lib/garden/pieces/build";
import { showPieces } from "@/lib/garden/pieces/known";
import { type Piece, placeOfSet } from "@/lib/garden/pieces/piece";
import { STARTER_PIECES } from "@/lib/garden/pieces/sets/rows";
import { SAMPLES } from "./piece-samples";
import type { LayoutElement } from "@/lib/types";
import { squareCard } from "@/testing/cards";

export interface Order { set: string; ids: string[]; turn?: number; columns: number; tile: number; eye: boolean; row: number }

/** In EPSG:2179. Without a real place the sun would stand in the north. */
const WARSAW: [number, number] = [7_500_000, 5_790_000];
const [PAD, FOOT, HEAD] = [10, 46, 40];
const ink = (on: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, bold = false, most?: number) => { on.fillStyle = "#1c2730"; on.font = `${bold ? "bold " : ""}${size}px Arial`; on.fillText(text, x, y, most); };

/** The Pieces in a row on the lawn before a hedge, seen by a person who stands in front of them. */
function atEye(pieces: Piece[], width: number, height: number): HTMLCanvasElement {
  const gap = 0.9;
  const long = pieces.reduce((sum, p) => sum + p.width + gap, -gap);
  let x = 20 - long / 2;
  const row = pieces.map((p): LayoutElement => {
    const element = { id: p.id, label: p.id, ...placeOfSet(p.set), piece: p.id, x: x + p.width / 2, y: 24 + p.depth / 2, width: p.width, depth: p.depth, height: p.height, rotation: 0 };
    x += p.width + gap;
    return element;
  });
  const hedge: LayoutElement = { id: "hedge", kind: "hedge", label: "hedge", x: 20, y: 34, width: 38, depth: 1, rotation: 0, plants: [{ name: "Tuja", count: 40, spread: 1, height: 2 }] };
  const canvas = document.createElement("canvas");
  Object.assign(canvas.style, { width: `${width}px`, height: `${height}px`, position: "absolute", left: "0", top: "0" });
  document.body.append(canvas);
  const tall = Math.max(...pieces.map((p) => p.height));
  const away = Math.max(3.2, (long / 2 + 0.6) / (Math.tan(Math.PI / 6) * (width / height)), tall * 1.2);
  const garden = garden3D(canvas, { ...squareCard(), origin: WARSAW }, [], { from: [20, 24 - away], to: [20, 24] });
  garden.show([hedge, ...row], { month: 6, hour: 11, years: 12 });
  const shot = garden.picture();
  const copy = Object.assign(document.createElement("canvas"), { width: shot.width, height: shot.height });
  copy.getContext("2d")!.drawImage(canvas, 0, 0);
  garden.dispose();
  canvas.remove();
  return copy;
}

declare global { interface Window { drawSheet: (order: Order) => string; pieceIds: (set: string) => string[] } }

window.pieceIds = (set) => STARTER_PIECES.filter((p) => p.set === set).map((p) => p.id);
window.drawSheet = ({ set, ids, turn, columns, tile, eye, row }) => {
  showSpecies([]);
  showPieces(STARTER_PIECES);
  const all = (SAMPLES[set] ?? STARTER_PIECES.filter((p) => p.set === set)).filter((p) => !ids.length || ids.includes(p.id));
  if (!all.length) throw new Error("There is no such Piece in this Set.");
  const wide = Math.min(columns, Math.max(all.length, 3));
  const rows = Math.ceil(all.length / wide);
  const width = PAD + wide * (tile + PAD);
  const long = eye ? Math.round((width - 2 * PAD) * 0.42) : 0;
  const canvas = Object.assign(document.createElement("canvas"), { width, height: HEAD + rows * (tile + FOOT + PAD) + (eye ? long + PAD : 0) });
  const on = canvas.getContext("2d")!;
  on.fillStyle = "#fff";
  on.fillRect(0, 0, canvas.width, canvas.height);
  ink(on, `${set}: ${all.length}`, PAD, 27, 22, true);
  const studio = new LookStudio();
  all.forEach((piece, i) => {
    const [x, y] = [PAD + (i % wide) * (tile + PAD), HEAD + Math.floor(i / wide) * (tile + FOOT + PAD)];
    on.drawImage(studio.picture({ piece, turn }, tile * 2, tile * 2), x, y, tile, tile);
    ink(on, piece.id, x, y + tile + 16, 14, true, tile);
    ink(on, `${piece.name.pl} · ${piece.width} × ${piece.depth} × ${piece.height} m · ${buildPiece(piece).triangles} tri`, x, y + tile + 34, 12, false, tile);
  });
  studio.dispose();
  if (eye) {
    const some = ids.length ? all.slice(0, row) : all.filter((_, i) => i % Math.ceil(all.length / row) === 0).slice(0, row);
    on.drawImage(atEye(some, width - 2 * PAD, long), PAD, canvas.height - long - PAD, width - 2 * PAD, long);
  }
  return canvas.toDataURL("image/png");
};
