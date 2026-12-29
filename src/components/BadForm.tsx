"use client";

import { type FormEvent, useState } from "react";
import { api, messageOf } from "./api";
import { AGENT_IDS, AGENT_NAMES, type AgentId, type RunRecord } from "@/lib/contract";

export const MAX_REASON = 300;

/** What was wrong with an answer that the user marked as bad. */
export function BadForm({ runId, agentId, review, onSaved }: { runId: string; agentId: AgentId | "hub"; review: RunRecord["review"]; onSaved: () => void }) {
  const [reason, setReason] = useState(review?.reason ?? "");
  const [rightAgent, setRightAgent] = useState<AgentId | "hub" | "">(review?.rightAgent ?? "");
  const [problem, setProblem] = useState("");
  const save = (e: FormEvent) => {
    e.preventDefault();
    api(`/api/runs/${encodeURIComponent(runId)}`, { method: "PATCH", body: { mark: "bad", reason: reason.trim(), rightAgent: rightAgent || null } }).then(onSaved, (error) => setProblem(messageOf(error)));
  };
  return (
    <form className="bad-form" onSubmit={save}>
      <label className="field">Co było nie tak?<input autoFocus maxLength={MAX_REASON} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="na przykład: pominął budżet" /></label>
      <label className="field">Kto powinien odpowiedzieć?<select value={rightAgent} onChange={(e) => setRightAgent(e.target.value as AgentId | "hub" | "")}><option value="">{agentId === "hub" ? "hub, ale inaczej" : "ten agent"}</option>{([...AGENT_IDS, "hub"] as const).filter((a) => a !== agentId).map((a) => <option key={a} value={a}>{AGENT_NAMES[a]}</option>)}</select></label>
      <button type="submit" className="primary" disabled={!reason.trim() && !rightAgent}>Dodaj do poprawy</button>
      {problem && <p className="problem">{problem}</p>}
    </form>
  );
}
