"use client";

import { useSay } from "language/react";
import { type CSSProperties, type ReactNode, type Ref, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import type { Place, ValueKind } from "@/lib/trail/moments";

interface Box { l: number; r: number; t: number; b: number }
interface Drawn { boxes: Box[]; holes: [number, number][]; lines: { d: string; dotted?: boolean }[]; links: string[]; loose: string[] }
const NOTHING: Drawn = { boxes: [], holes: [], lines: [], links: [], loose: [] };
/** Farther than this from the edge of its paper, the thread goes under the words and not across them. */
const FAR = 46;

export interface StageHandle { show: (at: number) => void }
interface Props {
  ref: Ref<StageHandle>;
  papers: { key: string; name: string; time: string; content: ReactNode }[];
  value: ValueKind;
  places: Place[];
  near: boolean;
  /** Changes when the words on the papers do. */
  state: string;
  /** The moment at the left edge. At the end of the way a later one may be the chosen one, because it cannot come to the edge. */
  onAt: (at: number, isEnd: boolean) => void;
}

/** The documents side by side, and over them the thread through one value. The thread is only drawn: the same is said in words under it. */
export function Stage({ ref, papers, value, places, near, state, onAt }: Props) {
  const say = useSay();
  const stage = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const [{ scale, width, height }, setSize] = useState({ scale: 1, width: 0, height: 0 });
  const [drawn, setDrawn] = useState(NOTHING);

  const moments = () => [...line.current!.querySelectorAll<HTMLElement>(":scope > .moment")];
  useImperativeHandle(ref, () => ({
    show(at) {
      const [box, moment] = [stage.current!, moments()[at]];
      if (moment) box.scrollTo({ left: box.scrollLeft + moment.getBoundingClientRect().left - box.getBoundingClientRect().left - 24, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    },
  }), []);

  useLayoutEffect(() => {
    const measure = () => {
      const [w, h] = [line.current!.offsetWidth, line.current!.offsetHeight];
      const now = near ? 1 : Math.min(1, stage.current!.clientWidth / w);
      setSize((was) => (was.scale === now && was.width === w && was.height === h ? was : { scale: now, width: w, height: h }));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(stage.current!);
    watch.observe(line.current!);
    return () => watch.disconnect();
  }, [near]);

  const links = places.map(({ moment, same }) => `${moment.key} ${same}`).join();
  useLayoutEffect(() => {
    const from = line.current!.getBoundingClientRect();
    const real = from.width / line.current!.offsetWidth || 1;
    const boxOf = (element: Element): Box => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { l: (left - from.left) / real, r: (right - from.left) / real, t: (top - from.top) / real, b: (bottom - from.top) / real };
    };
    const found = places.flatMap(({ moment, same }) => {
      const paper = moments().find((one) => one.dataset.key === moment.key)?.querySelector(".doc");
      const marks = [...(paper?.querySelectorAll(`[data-v="${value}"]`) ?? [])].map(boxOf);
      return paper && marks.length ? [{ paper: boxOf(paper), marks, same }] : [];
    });
    const next: Drawn = { boxes: found.flatMap(({ marks }) => marks), holes: [], lines: [], links: [], loose: [] };
    const ends = found.map(({ paper, marks }, at) => {
      const side = (mark: Box, isLeft: boolean) => {
        const edge = isLeft ? paper.l + 8 : paper.r - 8;
        const word = isLeft ? mark.l : mark.r;
        const far = Math.abs(word - edge) > FAR;
        const y = far ? mark.b + 4 : (mark.t + mark.b) / 2;
        next.holes.push([edge, y]);
        next.lines.push({ d: `M${edge} ${y}H${far ? word + (isLeft ? 8 : -8) : word + (isLeft ? -6 : 6)}`, dotted: far });
        return y;
      };
      return { paper, in: at > 0 ? side(marks[0]!, true) : 0, out: at < found.length - 1 ? side(marks.at(-1)!, false) : 0 };
    });
    for (const [at, { same }] of found.entries()) {
      if (!at) continue;
      const [a, b] = [ends[at - 1]!, ends[at]!];
      const gap = b.paper.l - a.paper.r;
      if (same) next.links.push(`M${a.paper.r - 8} ${a.out}C${a.paper.r + gap * 0.6} ${a.out} ${b.paper.l - gap * 0.6} ${b.in} ${b.paper.l + 8} ${b.in}`);
      else next.loose.push(`M${a.paper.r - 8} ${a.out}q16 0 22 14`, `M${b.paper.l + 8} ${b.in}q-16 0 -22 -14`);
    }
    setDrawn(next);
    // `links` stands for `places`, which is a new list at each drawing.
  }, [value, links, state, scale, width, height, near]);

  const seen = () => {
    if (!near) return;
    const box = stage.current!;
    const left = box.getBoundingClientRect().left + 24;
    const far = moments().map((moment) => Math.abs(moment.getBoundingClientRect().left - left));
    onAt(far.indexOf(Math.min(...far)), box.scrollLeft + box.clientWidth >= box.scrollWidth - 4);
  };
  const size = { "--scale": scale, "--w": `${width}px`, "--h": `${height}px` } as CSSProperties;
  return (
    <div className={`stage ${near ? "near" : ""}`} ref={stage} tabIndex={0} role="region" aria-label={say("Dokumenty nici", "Documents of the trail")} style={size} onScroll={seen}>
      <div className="fits"><div className="line" ref={line}>
        <svg className="back" aria-hidden="true"><g key={value}>{drawn.links.map((d) => <path key={d} className="sew" pathLength={1} d={d} />)}</g>{drawn.loose.map((d) => <path key={d} d={d} />)}</svg>
        {papers.map(({ key, name, time, content }) => <section key={key} data-key={key} className="moment" aria-label={`${name}, ${time}`}>{content}</section>)}
        <svg className="front" aria-hidden="true">
          {drawn.boxes.map(({ l, r, t, b }, at) => <rect key={at} x={l - 6} y={t - 4} width={r - l + 12} height={b - t + 8} rx="13" />)}
          {drawn.lines.map(({ d, dotted }, at) => <path key={at} d={d} strokeDasharray={dotted ? "2 8" : undefined} />)}
          {drawn.holes.map(([x, y], at) => <circle key={at} cx={x} cy={y} r="3" />)}
        </svg>
      </div></div>
    </div>
  );
}
