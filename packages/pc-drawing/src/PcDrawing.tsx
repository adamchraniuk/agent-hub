import { useSay } from "language/react";
import type { ReactNode } from "react";
import { drawnOf, type PartKind, type PcLine } from "./index";

/** An unknown size is drawn as a typical one. */
const TYPICAL = { gpu: 290, cooler: 155, ram: 2 };
/** A cooler lower than this is a flat one. */
const TOWER = 100;
const between = (value: number, from: number, to: number) => Math.min(Math.max(value, from), to);
const range = (count: number) => Array.from({ length: count }, (_, at) => at);

function Fan({ x, y, r }: { x: number; y: number; r: number }) {
  return <><circle className="thin" cx={x} cy={y} r={r} /><circle className="thin" cx={x} cy={y} r={r * 0.24} /><path className="thin" d={range(4).map((at) => {
    const [cos, sin] = [Math.cos((at * Math.PI) / 2), Math.sin((at * Math.PI) / 2)];
    const turn = (a: number, b: number) => `${(x + (a * cos - b * sin) * r).toFixed(1)} ${(y + (a * sin + b * cos) * r).toFixed(1)}`;
    return `M${turn(0.24, 0)}C${turn(0.5, -0.45)} ${turn(0.85, -0.3)} ${turn(0.92, 0.08)}`;
  }).join("")} /></>;
}

type Draw = (line: PcLine) => ReactNode;
const DRAW: Record<PartKind, Draw> = {
  case: ({ shape }) => {
    const [x, y, width, height] = shape === "small" ? [250, 74, 176, 350] : [236, 40, 204, 404];
    return <><path className="body" d={`M${x} ${y}h${width}v${height}h-${width}z`} /><path className="thin" d={`M${x + 10} ${y + 10}h${width - 20}v${height - 20}h-${width - 20}zM${x + 10} ${y + height - 104}h${width - 20}M${x + 16} ${y + height}v12h30v-12M${x + width - 46} ${y + height}v12h30v-12`} /></>;
  },
  motherboard: ({ shape }) => {
    const height = shape === "Mini-ITX" ? 124 : shape === "Micro ATX" ? 172 : 206;
    return <><path className="body" d={`M272 92h126v${height}H272z`} /><path className="thin" d={`M296 112h36v36h-36zM350 106v66M358 106v66M366 106v66M374 106v66M286 190h92v9h-92z${height > 150 ? "M286 226h92v9h-92z" : ""}${height > 190 ? "M286 262h92v9h-92z" : ""}`} /></>;
  },
  cpu: ({ shape }) => <><path className="body" d="M62 42h68v68H62z" /><path className="thin" d="M75 55h42v42H75zM62 52h-7M62 67h-7M62 82h-7M62 97h-7M130 52h7M130 67h7M130 82h7M130 97h7" />{shape === "boxed" && <g><path className="guide" d="M96 110v24" /><circle className="body" cx="96" cy="178" r="42" /><Fan x={96} y={178} r={35} /></g>}</>,
  cooler: ({ size }) => ((size ?? TYPICAL.cooler) < TOWER
    ? <><path className="body" d="M46 168h100v34H46z" /><path className="thin" d="M56 168v34M66 168v34M76 168v34M86 168v34M96 168v34M106 168v34M116 168v34M126 168v34M136 168v34M76 202v10h40v-10" /></>
    : <><path className="body" d="M50 138h92v90H50z" /><path className="thin" d={`${range(8).map((at) => `M50 ${148 + at * 10}h92`).join("")}M76 228v12h40v-12M68 138v-8M96 138v-8M124 138v-8`} /></>),
  ram: ({ size }) => range(between(size ?? TYPICAL.ram, 1, 4)).map((at) => <g key={at}><path className="body" d={`M48 ${272 + at * 22}h96v15H48z`} /><path className="thin" d={range(4).map((chip) => `M${55 + chip * 21} ${276 + at * 22}h14v7h-14z`).join("")} /></g>),
  storage: ({ shape }) => (shape === "SATA"
    ? <><path className="body" d="M50 390h92v60H50z" /><path className="thin" d="M58 398h76v32H58zM64 450v6h34v-6" /></>
    : <><path className="body" d="M40 408h112v28H40z" /><path className="thin" d="M52 414h26v16H52zM86 414h26v16H86zM144 408v28M120 422h14" /></>),
  gpu: ({ size }) => {
    const length = between(size ?? TYPICAL.gpu, 150, 360) * 0.56;
    const fans = length > 150 ? 3 : 2;
    return <><path className="body" d={`M480 176h${length.toFixed(0)}v82H480z`} /><path className="thin" d="M480 166v102M494 258v8h62v-8" />{range(fans).map((at) => <Fan key={at} x={480 + (length * (at + 0.5)) / fans} y={217} r={Math.min(30, length / fans / 2 - 3)} />)}</>;
  },
  psu: ({ shape }) => {
    const [width, height] = shape === "SFX" ? [104, 70] : [132, 92];
    return <><path className="body" d={`M490 346h${width}v${height}H490z`} /><Fan x={490 + height / 2 + 4} y={346 + height / 2} r={height / 2 - 9} /><path className="thin" d={`M${490 + width - 24} 360h14v22h-14z`} /></>;
  },
};
/** From the back to the front. */
const ORDER: PartKind[] = ["case", "motherboard", "cpu", "cooler", "ram", "storage", "gpu", "psu"];
/** Where the number stands, and the line from the part to its place in the case. */
const PLACE: Record<PartKind, { at: [number, number]; line: string; small?: [number, number] }> = {
  cpu: { at: [178, 54], line: "M137 76H202L312 124" },
  cooler: { at: [178, 158], line: "M146 186H206L310 142" },
  ram: { at: [178, 272], line: "M144 300H206L352 166" },
  storage: { at: [184, 402], line: "M152 424H214L322 196" },
  motherboard: { at: [336, 330], line: "" },
  case: { at: [472, 62], line: "", small: [456, 88] },
  gpu: { at: [506, 140], line: "M480 217H440L380 195" },
  psu: { at: [650, 360], line: "M490 392H404" },
};

interface Props {
  lines: PcLine[];
  numbers: Map<string, number>;
  changed?: string[];
}

/** Made from facts of the parts, without a scale. */
export function PcDrawing({ lines, numbers, changed = [] }: Props) {
  const say = useSay();
  const drawn = drawnOf(lines);
  if (!drawn) return null;
  const parts = ORDER.flatMap((kind) => drawn.find(({ part }) => part === kind) ?? []);
  const fresh = (kind: string) => (changed.includes(kind) ? "new" : undefined);
  const named = [...parts].sort((a, b) => numbers.get(a.part)! - numbers.get(b.part)!).map(({ part, kind }) => `${numbers.get(part)} ${kind}${fresh(part) ? ` (${say("zmiana", "changed")})` : ""}`).join(", ");
  return (
    <svg className="pc-drawing" viewBox="0 0 690 474" role="img" aria-label={`${say("Rysunek montażowy, bez skali", "Assembly drawing, not to scale")}: ${named}`}>
      {parts.map((line) => <g key={line.part} className={fresh(line.part)} data-part={line.part}>{DRAW[line.part](line)}</g>)}
      <path className="guide" d={parts.map(({ part }) => PLACE[part].line).join("")} />
      {parts.map(({ part, shape }) => {
        const { at, small } = PLACE[part];
        const [x, y] = shape === "small" && small ? small : at;
        return <g key={part} className={`balloon ${fresh(part) ?? ""}`} data-balloon={part}>{fresh(part) && <circle className="ring" cx={x} cy={y} r="24" />}<circle cx={x} cy={y} r="19" /><text x={x} y={y} dy=".36em">{numbers.get(part)}</text></g>;
      })}
    </svg>
  );
}
