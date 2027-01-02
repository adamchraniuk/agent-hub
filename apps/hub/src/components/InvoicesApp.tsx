"use client";

import { AgentApp } from "./AgentApp";
import { InvoicesFrame } from "./InvoicesFrame";

export function InvoicesApp({ parcelAgent, invoicesAgent }: { parcelAgent: string; invoicesAgent: string }) {
  return <AgentApp app="invoices" parcelAgent={parcelAgent} invoicesAgent={invoicesAgent} screen={(given) => <InvoicesFrame inApp agent={invoicesAgent} onEscape={() => {}} {...given} />} />;
}
