"use client";

import { useSay } from "language/react";
import { type FormEvent, useState } from "react";
import { api, messageOf } from "./api";
import { useUnsaved } from "ui/react";
import { AGENT_IDS, agentNames, type AgentId, type RunRecord } from "@/lib/contract";

export const MAX_REASON = 300;

/** What was wrong with an answer that the user marked as bad. */
export function BadForm({ runId, agentId, review, onSaved }: { runId: string; agentId: AgentId | "hub"; review: RunRecord["review"]; onSaved: () => void }) {
  const say = useSay();
  const [reason, setReason] = useState(review?.reason ?? "");
  const [rightAgent, setRightAgent] = useState<AgentId | "hub" | "">(review?.rightAgent ?? "");
  const [problem, setProblem] = useState("");
  useUnsaved(reason.trim() !== (review?.reason ?? ""), true);
  const save = (e: FormEvent) => {
    e.preventDefault();
    api(`/api/runs/${encodeURIComponent(runId)}`, { method: "PATCH", body: { mark: "bad", reason: reason.trim(), rightAgent: rightAgent || null } }).then(onSaved, (error) => setProblem(messageOf(error)));
  };
  return (
    <form className="bad-form" onSubmit={save}>
      <label className="field">{say("Co było nie tak?", "What was wrong?")}<input autoFocus maxLength={MAX_REASON} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={say("na przykład: pominął budżet", "for example: it ignored the budget")} /></label>
      <label className="field">{say("Kto powinien odpowiedzieć?", "Who should have answered?")}<select value={rightAgent} onChange={(e) => setRightAgent(e.target.value as AgentId | "hub" | "")}><option value="">{agentId === "hub" ? say("hub, ale inaczej", "the hub, but differently") : say("ten agent", "this agent")}</option>{([...AGENT_IDS, "hub"] as const).filter((a) => a !== agentId).map((a) => <option key={a} value={a}>{agentNames(say)[a]}</option>)}</select></label>
      <button type="submit" className="main" disabled={!reason.trim() && !rightAgent}>{say("Dodaj do poprawy", "Add to the list to fix")}</button>
      {problem && <p className="problem">{problem}</p>}
    </form>
  );
}
