"use client";

import { useSay } from "language/react";
import { type CSSProperties, type FormEvent, type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon, useUnsaved } from "ui/react";
import { AddFiles, pasteFiles, PickedFiles } from "./FilesField";
import { type Place, PLACES, SHELL } from "./places";
import { useThings } from "./Things";
import type { Files } from "./useFiles";

const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const STEP = 24;
const LEAST = { width: 380, height: 320, side: 360 };
const EDGE = 8;
/** Dropped this near to a side of the screen, the window docks there. */
const SNAP = 26;

interface Box { x: number; y: number; width: number; height: number }
const clamp = (value: number, from: number, to: number) => Math.min(Math.max(value, from), Math.max(from, to));
const inside = ({ x, y, width, height }: Box, [w, h]: [number, number]): Box => {
  const [ownWidth, ownHeight] = [clamp(width, LEAST.width, w - 2 * EDGE), clamp(height, LEAST.height, h - 2 * EDGE)];
  return { x: clamp(x, EDGE, w - ownWidth - EDGE), y: clamp(y, EDGE, h - ownHeight - EDGE), width: ownWidth, height: ownHeight };
};
const ofSplit = (split: number, [w]: [number, number]) => {
  const least = Math.max(24, (LEAST.side / w) * 100);
  return clamp(split, least, 100 - least);
};
const sizeNow = (): [number, number] => [innerWidth, innerHeight];

const SHAPES: Record<Place, ReactNode> = {
  full: <rect x="3" y="5" width="18" height="14" fill="currentColor" />,
  float: <rect x="9" y="9" width="8" height="6" fill="currentColor" />,
  left: <rect x="3" y="5" width="9" height="14" fill="currentColor" />,
  right: <rect x="12" y="5" width="9" height="14" fill="currentColor" />,
};

interface Props {
  name: string;
  title: string;
  /** Null when closed. The window stays in the page then, with its frame and the work in it. */
  place: Place | null;
  narrow: boolean;
  onPlace: (place: Place) => void;
  onClose: () => void;
  /** Where a phone goes back to when the window closes. The chat when it is not said. */
  backTo?: string;
  /** Buttons of this artifact beside the common ones. */
  tools?: ReactNode;
  /** The screen of the agent in a frame. */
  children: ReactNode;
  /** What has just happened to a result that the person saved in the window. */
  said?: ReactNode;
  field: string;
  example: string;
  /** Sends a message to the agent of this artifact. True when the hub took it. */
  onAsk: (text: string) => Promise<boolean>;
  /** Shown in place of the field, when a message would go to another artifact. */
  instead?: ReactNode;
  /** For the next message. Missing when the agent takes none. */
  files?: Files;
  /** Files are over the page, and a frame would take them. */
  dropping: boolean;
  /** What the agent does now, or its last words. Shown on the full screen, where the chat is covered. */
  note: string;
  problem: string;
}

/** One window for the artifact in hand. Its place is only CSS: a frame moved in the document loads again and loses unsaved work. */
export function ArtifactWindow({ name, title, place, narrow, onPlace, onClose, backTo, tools, children, said, field, example, onAsk, instead, files, dropping, note, problem }: Props) {
  const say = useSay();
  const names: Record<Place, string> = { full: say("Pełny ekran", "Full screen"), float: say("Okno", "Window"), left: say("Z lewej", "On the left"), right: say("Z prawej", "On the right") };
  const heading = useRef<HTMLHeadingElement>(null);
  const [screen, setScreen] = useState(sizeNow);
  const [asked, setBox] = useState<Box>(() => ({ x: innerWidth * 0.3, y: innerHeight * 0.08, width: Math.min(900, innerWidth * 0.62), height: innerHeight * 0.82 }));
  const [askedSplit, setSplit] = useState(46);
  const [snap, setSnap] = useState<"left" | "right" | null>(null);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ what: "move" | "size" | "split"; x: number; y: number; from: Box } | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  useUnsaved(!!draft.trim(), true);
  const box = inside(asked, screen);
  const split = ofSplit(askedSplit, screen);
  const full = place === "full";

  useEffect(() => {
    const look = () => setScreen(sizeNow());
    window.addEventListener("resize", look);
    return () => window.removeEventListener("resize", look);
  }, []);
  useLayoutEffect(() => {
    const [root, shell] = [document.documentElement, document.getElementById(SHELL)!];
    root.style.setProperty("--split", `${split}%`);
    if (place) root.dataset.window = place;
    shell.inert = full;
    return () => { delete root.dataset.window; shell.inert = false; };
  }, [place, full, split]);
  const opened = place !== null;
  const { foundWaiting } = useThings();
  useEffect(() => { if (opened) return () => foundWaiting(null); }, [opened]);
  useEffect(() => { if (opened) heading.current?.focus({ preventScroll: true }); }, [opened]);

  const grab = (what: "move" | "size" | "split") => (e: PointerEvent<HTMLElement>) => {
    if (e.button || (what === "move" && (place !== "float" || (e.target as Element).closest("button:not(.grip), a")))) return;
    drag.current = { what, x: e.clientX, y: e.clientY, from: box };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const pull = (e: PointerEvent) => {
    const now = drag.current;
    if (!now) return;
    const [dx, dy] = [e.clientX - now.x, e.clientY - now.y];
    if (now.what === "split") return setSplit((e.clientX / innerWidth) * 100);
    if (now.what === "size") return setBox({ ...now.from, width: Math.min(now.from.width + dx, innerWidth - EDGE - now.from.x), height: Math.min(now.from.height + dy, innerHeight - EDGE - now.from.y) });
    setBox({ ...now.from, x: now.from.x + dx, y: now.from.y + dy });
    setSnap(e.clientX < SNAP ? "left" : e.clientX > innerWidth - SNAP ? "right" : null);
  };
  const letGo = (kept: boolean) => () => {
    const now = drag.current;
    if (!now) return;
    drag.current = null;
    setDragging(false);
    setSnap(null);
    if (snap || !kept) setBox(now.from);
    if (snap && kept) onPlace(snap);
  };
  const pulls = { onPointerMove: pull, onPointerUp: letGo(true), onPointerCancel: letGo(false) };

  const moveByKey = (e: KeyboardEvent) => {
    const way = KEYS[e.key];
    if (!way) return;
    e.preventDefault();
    const [dx, dy] = way.map((d) => d * STEP) as [number, number];
    setBox(e.shiftKey ? { ...box, width: box.width + dx, height: box.height + dy } : { ...box, x: box.x + dx, y: box.y + dy });
  };
  const splitByKey = (e: KeyboardEvent) => {
    const way = KEYS[e.key]?.[0];
    if (!way) return;
    e.preventDefault();
    setSplit(split + way * (e.shiftKey ? 10 : 2));
  };
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if ((!draft.trim() && !files?.ready) || sending) return;
    setSending(true);
    if (await onAsk(draft)) setDraft("");
    setSending(false);
  };

  const spot = { "--x": `${box.x}px`, "--y": `${box.y}px`, "--w": `${box.width}px`, "--h": `${box.height}px` } as CSSProperties;
  return createPortal(
    <div className={`desk ${dragging ? "dragging" : ""} ${dropping ? "dropping" : ""}`} data-place={place ?? "closed"} style={spot}>
      {snap && <div className="snap" data-side={snap} />}
      <section className="window" role="dialog" aria-modal={full} aria-label={name}>
        <header onPointerDown={grab("move")} {...pulls}>
          <h2 ref={heading} tabIndex={-1}>{title}</h2>
          {tools}
          {place === "float" && <button type="button" className="grip" onKeyDown={moveByKey} title={say("Strzałki przesuwają okno, Shift i strzałki zmieniają rozmiar", "Arrows move the window, Shift with arrows resizes it")} aria-label={say("Przesuń okno strzałkami, a z Shift zmień rozmiar", "Move the window with arrows, and with Shift resize it")}><Icon name="move" /></button>}
          {!narrow && <span className="seg where" role="group" aria-label={say("Położenie okna", "Place of the window")}>{PLACES.map((one) => (
            <button type="button" key={one} aria-pressed={place === one} aria-label={names[one]} title={names[one]} onClick={() => onPlace(one)}><svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" />{SHAPES[one]}</svg></button>
          ))}</span>}
          <button type="button" className="shut" onClick={onClose} aria-label={say("Zamknij okno", "Close the window")}>{narrow ? backTo ?? say("Do czatu", "To the chat") : <><Icon name="close" /><span>{say("Zamknij", "Close")}</span></>}</button>
        </header>
        <div className="said" role="status">{said}</div>
        <div className="inside">{children}</div>
        {full && (
          <form className="ask" onSubmit={send}>
            <p className={problem ? "problem" : "quiet"} role="status">{problem || note}</p>
            {files && <PickedFiles files={files} />}
            {instead || <div className="composer-box">{files && <AddFiles files={files} />}<input aria-label={field} maxLength={4000} value={draft} placeholder={example} onChange={(e) => setDraft(e.target.value)} onPaste={files && pasteFiles(files)} />
              <button type="submit" className="main" disabled={(!draft.trim() && !files?.ready) || sending}>{say("Wyślij", "Send")}</button></div>}
          </form>
        )}
        {place === "float" && <div className="size" aria-hidden="true" onPointerDown={grab("size")} {...pulls} />}
      </section>
      {(place === "left" || place === "right") && <div className="sep" role="separator" tabIndex={0} aria-orientation="vertical" aria-label={say("Podział ekranu", "Division of the screen")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(split)} onKeyDown={splitByKey} onPointerDown={grab("split")} {...pulls} />}
    </div>,
    document.body,
  );
}
