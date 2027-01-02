import { type RefObject, useLayoutEffect } from "react";

/** Between two notes. */
const GAP = 12;
/** On the edge of the paper, where no words are. */
const TICK = 12;

/** Puts each note of the margin level with its place, or lower when the one before it needs the room. A moved one gets a line to the edge of the paper at its place. In a narrow sheet the notes are strips, and nothing is moved. The layout is in `paper.css`. */
export function useMargin(sheet: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const root = sheet.current!;
    const notes = [...root.querySelectorAll<HTMLElement>("[data-note]")];
    const [onPaper, onDesk] = root.querySelectorAll<SVGPathElement>(":scope > svg > path");
    const arrange = () => {
      const isBeside = !!notes[0] && getComputedStyle(notes[0]).position === "absolute";
      const at = root.getBoundingClientRect();
      const paper = root.querySelector(".doc")!.getBoundingClientRect();
      let free = 0;
      const ways: [paper: string, desk: string][] = [];
      for (const note of notes) {
        note.style.top = "";
        if (!isBeside) continue;
        const place = (root.querySelector(`[data-of="${note.dataset.note}"]`) ?? note.closest("[data-notes]")!.previousElementSibling!).getBoundingClientRect();
        const box = note.getBoundingClientRect();
        const name = note.querySelector("h3")!.getBoundingClientRect();
        const middle = name.top + name.height / 2 - box.top;
        const wanted = Math.max(0, place.top + Math.min(place.height, name.height) / 2 - at.top - middle);
        const top = Math.max(wanted, free);
        note.style.top = `${top}px`;
        free = top + box.height + GAP;
        if (top - wanted > 2) {
          const [edge, level] = [paper.right - at.left, wanted + middle];
          ways.push([`M${edge - TICK} ${level}H${edge}`, `M${edge} ${level}L${box.left - at.left} ${top + middle}`]);
        }
      }
      root.style.minHeight = isBeside ? `${free - GAP}px` : "";
      onPaper!.setAttribute("d", ways.map(([way]) => way).join(""));
      onDesk!.setAttribute("d", ways.map(([, way]) => way).join(""));
    };
    arrange();
    const seen = new ResizeObserver(arrange);
    for (const one of [root, ...notes]) seen.observe(one);
    return () => seen.disconnect();
  });
}
