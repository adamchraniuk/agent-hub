"use client";

import { useSay } from "language/react";
import { type CSSProperties, type ReactNode, type Ref, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import type { Place, ValueKind } from "@/lib/trail/moments";
import { type Box, ringOf, wayTo } from "./route";

interface Drawn { boxes: Box[]; holes: [number, number][]; lines: { d: string; dotted?: boolean }[]; links: string[]; loose: string[] }
const NOTHING: Drawn = { boxes: [], holes: [], lines: [], links: [], loose: [] };

/** The letters of a line are lower than its box, which has room above and below them. */
const LETTERS = 0.16;
/** Where the words of a paper are, line by line, and a stamp with its frame. */
function wordsOn(paper: Element, boxOf: (rect: DOMRect) => Box): (Box & { of: Element | null })[] {
  const walk = document.createTreeWalker(paper, NodeFilter.SHOW_TEXT);
  const found = [...paper.querySelectorAll(".stamp")].map((stamp) => ({ ...boxOf(stamp.getBoundingClientRect()), of: null as Element | null }));
  const range = document.createRange();
  while (walk.nextNode()) {
    range.selectNodeContents(walk.currentNode);
    for (const rect of range.getClientRects()) {
      const box = boxOf(rect);
      const spare = (box.b - box.t) * LETTERS;
      if (rect.width > 1) found.push({ ...box, t: box.t + spare, b: box.b - spare, of: walk.currentNode.parentElement!.closest("[data-v]") });
    }
  }
  return found;
}

export interface StageHandle { show: (at: number) => void }
interface Props {
  ref: Ref<StageHandle>;
  papers: { key: string; name: string; time: string; content: ReactNode }[];
  value: ValueKind;
  places: Place[];
  near: boolean;
  /** Changes when the words on the papers do. */
  state: string;
  at: number;
  onAt: (at: number) => void;
}

/** The documents side by side, and over them the thread through one value. The thread is only drawn: the same is said in words under it. */
export function Stage({ ref, papers, value, places, near, state, at: marked, onAt }: Props) {
  const say = useSay();
  const stage = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const [{ scale, width, height }, setSize] = useState({ scale: 1, width: 0, height: 0 });
  const [drawn, setDrawn] = useState(NOTHING);

  const moments = () => [...line.current!.querySelectorAll<HTMLElement>(":scope > .moment")];
  /** The moment that the person chose. The last ones cannot come to the left edge, so the place of the scroll does not tell which it is. */
  const aim = useRef<number | null>(null);
  const goTo = (at: number, behavior: ScrollBehavior) => {
    const [box, moment] = [stage.current!, moments()[at]];
    aim.current = at;
    if (moment) box.scrollTo({ left: box.scrollLeft + moment.getBoundingClientRect().left - box.getBoundingClientRect().left - 24, behavior });
  };
  useImperativeHandle(ref, () => ({ show: (at) => goTo(at, matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth") }), []);
  const latest = useRef(marked);
  latest.current = marked;
  useEffect(() => {
    if (!near) return;
    const turned = () => goTo(aim.current ?? latest.current, "auto");
    window.addEventListener("resize", turned);
    return () => window.removeEventListener("resize", turned);
  }, [near]);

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
    const boxOf = ({ left, right, top, bottom }: DOMRect): Box => {
      return { l: (left - from.left) / real, r: (right - from.left) / real, t: (top - from.top) / real, b: (bottom - from.top) / real };
    };
    const found = places.flatMap(({ moment, same }) => {
      const paper = moments().find((one) => one.dataset.key === moment.key)?.querySelector(".doc");
      const marks = [...(paper?.querySelectorAll(`[data-v="${value}"]`) ?? [])].map((element) => ({ element, ring: ringOf(boxOf(element.getBoundingClientRect())) }));
      return paper && marks.length ? [{ paper: boxOf(paper.getBoundingClientRect()), words: wordsOn(paper, boxOf), marks, same }] : [];
    });
    const next: Drawn = { boxes: found.flatMap(({ marks }) => marks.map(({ ring }) => ring)), holes: [], lines: [], links: [], loose: [] };
    const ends = found.map(({ paper, words, marks }, at) => {
      const side = (which: "left" | "right") => {
        const { element, ring } = which === "left" ? marks[0]! : marks.at(-1)!;
        const way = wayTo(paper, ring, words.filter((word) => word.of !== element), which);
        if (!way) return (ring.t + ring.b) / 2;
        next.holes.push(way.hole);
        next.lines.push({ d: way.d, dotted: !way.isStraight });
        return way.hole[1];
      };
      return { paper, in: at > 0 ? side("left") : 0, out: at < found.length - 1 ? side("right") : 0 };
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
    const first = far.indexOf(Math.min(...far));
    const isEnd = box.scrollLeft + box.clientWidth >= box.scrollWidth - 4;
    onAt(isEnd ? Math.max(first, aim.current ?? 0) : first);
  };
  const byHand = () => { aim.current = null; };
  const size = { "--scale": scale, "--w": `${width}px`, "--h": `${height}px` } as CSSProperties;
  return (
    <div className={`stage ${near ? "near" : ""}`} ref={stage} tabIndex={0} role="region" aria-label={say("Dokumenty nici", "Documents of the trail")} style={size} onScroll={seen} onWheel={byHand} onPointerDown={byHand} onTouchStart={byHand} onKeyDown={byHand}>
      <div className="fits"><div className="line" ref={line}>
        <svg className="back" aria-hidden="true"><g key={value}>{drawn.links.map((d) => <path key={d} className="sew" pathLength={1} d={d} />)}</g>{drawn.loose.map((d) => <path key={d} d={d} />)}</svg>
        {papers.map(({ key, name, time, content }) => <section key={key} data-key={key} className="moment" aria-label={`${name}, ${time}`}>{content}</section>)}
        <svg className="front" aria-hidden="true">
          {drawn.boxes.map(({ l, r, t, b }, at) => <rect key={at} x={l} y={t} width={r - l} height={b - t} rx="11" />)}
          {drawn.lines.map(({ d, dotted }, at) => <path key={at} d={d} strokeDasharray={dotted ? "2 8" : undefined} />)}
          {drawn.holes.map(([x, y], at) => <circle key={at} cx={x} cy={y} r="3" />)}
        </svg>
      </div></div>
    </div>
  );
}
