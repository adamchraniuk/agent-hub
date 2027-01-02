"use client";

import { useSay } from "language/react";
import { useState } from "react";
import type { TextData } from "@/lib/contract";

export function CopyText({ text, isMain = true }: { text: string; isMain?: boolean }) {
  const say = useSay();
  const [copied, setCopied] = useState<{ text: string; done: boolean } | null>(null);
  const copy = () => navigator.clipboard.writeText(text).then(() => setCopied({ text, done: true }), () => setCopied({ text, done: false }));
  return <button type="button" className={isMain ? "main" : undefined} onClick={() => void copy()}><span aria-live="polite">{copied?.text !== text ? say("Kopiuj", "Copy") : copied.done ? say("Skopiowane", "Copied") : say("Nie udało się skopiować", "Could not copy")}</span></button>;
}

export function Lacking({ warnings }: Pick<TextData, "warnings">) {
  const say = useSay();
  return warnings.length > 0 && <p className="issue bad">{say("W wyniku brakuje:", "The result lacks:")} {warnings.join(", ")}.</p>;
}

export function TextCard({ data, onOpen }: { data: TextData; onOpen: () => void }) {
  const say = useSay();
  const blocked = data.changes.filter((c) => c.blocked).length;
  const own = data.changes.filter((c) => c.left).length;
  const made = data.changes.length - blocked - own;
  return (
    <section className="card text-card" aria-label={data.title}>
      <header><span className="card-title">{data.title}</span>{data.changes.length > 0 && <span className="quiet">{say("Poprawki:", "Fixes:")} {made}{own > 0 && say(`, Twoje: ${own}`, `, yours: ${own}`)}</span>}</header>
      <p className="written">{data.result}</p>
      <Lacking warnings={data.warnings} />
      {blocked > 0 && <p className="issue">{say("Zmiany pominięte, bo coś by zniknęło:", "Changes left out, because something would be lost:")} {blocked}</p>}
      <div className="actions"><CopyText text={data.result} /><button type="button" onClick={onOpen}>{data.changes.length ? say("Przejrzyj poprawki", "Review the fixes") : say("Otwórz tekst", "Open the text")}</button></div>
    </section>
  );
}
