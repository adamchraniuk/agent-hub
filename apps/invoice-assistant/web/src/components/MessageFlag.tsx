import { useSay } from "language/react";
import type { CompanyMessage } from "../../../shared/types";

export function MessageFlag({ sentAt, edited }: Pick<CompanyMessage, "sentAt" | "edited">) {
  const say = useSay();
  if (sentAt) return <span className="flag approved">{say("Wysłana (symulacja)", "Sent (simulated)")}</span>;
  return <span className="flag to_check">{edited ? say("Szkic, poprawiony", "Draft, edited") : say("Szkic agenta", "Draft of the agent")}</span>;
}
