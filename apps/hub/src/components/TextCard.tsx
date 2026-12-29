"use client";

import { say } from "language";
import { useState } from "react";
import type { TextData } from "@/lib/contract";

export function TextCard({ data }: { data: TextData }) {
  const [copied, setCopied] = useState("");
  const copy = () => navigator.clipboard.writeText(data.result).then(() => setCopied(say("Skopiowane", "Copied")), () => setCopied(say("Nie udało się skopiować", "Could not copy")));
  return (
    <section className={`card ${data.warnings.length ? "warn" : ""}`} aria-label={data.title}>
      <header><span className="card-title">{data.title}</span><button type="button" onClick={() => void copy()}>{copied || say("Kopiuj", "Copy")}</button></header>
      <p className="written">{data.result}</p>
      {data.warnings.length > 0 && <p className="refusal">{say("W wyniku brakuje:", "The result lacks:")} {data.warnings.join(", ")}.</p>}
      {data.changes.length > 0 && <details open={data.changes.length <= 5}><summary>{say("Zmiany:", "Changes:")} {data.changes.length}</summary><ul className="lines">{data.changes.map((c, i) => (
        <li key={i}><span>{c.before && <del>{c.before}</del>} {c.after && <ins>{c.after}</ins>}{c.reason && <small>{c.reason}</small>}{c.blocked && <small className="refusal">{c.blocked}</small>}</span></li>
      ))}</ul></details>}
      {data.notes && <p className="quiet">{data.notes}</p>}
    </section>
  );
}
