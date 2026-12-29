"use client";

import { useState } from "react";
import type { TextData } from "@/lib/contract";

export function TextCard({ data }: { data: TextData }) {
  const [copied, setCopied] = useState("");
  const copy = () => navigator.clipboard.writeText(data.result).then(() => setCopied("Skopiowane"), () => setCopied("Nie udało się skopiować"));
  return (
    <section className={`card ${data.warnings.length ? "warn" : ""}`} aria-label={data.title}>
      <header><span className="card-title">{data.title}</span><button type="button" onClick={() => void copy()}>{copied || "Kopiuj"}</button></header>
      <p className="written">{data.result}</p>
      {data.warnings.length > 0 && <p className="refusal">W wyniku brakuje: {data.warnings.join(", ")}.</p>}
      {data.changes.length > 0 && <details open={data.changes.length <= 5}><summary>Zmiany: {data.changes.length}</summary><ul className="lines">{data.changes.map((c, i) => (
        <li key={i}><span>{c.before && <del>{c.before}</del>} {c.after && <ins>{c.after}</ins>}{c.reason && <small>{c.reason}</small>}{c.blocked && <small className="refusal">{c.blocked}</small>}</span></li>
      ))}</ul></details>}
      {data.notes && <p className="quiet">{data.notes}</p>}
    </section>
  );
}
