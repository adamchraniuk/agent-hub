import { say } from "language";
import type { OrderRequest } from "../../shared/types.ts";

export const STATUS: Record<OrderRequest["status"], { name: string; tone: string }> = {
  open: { name: say("otwarta", "open"), tone: "warn" },
  accepted: { name: say("przyjęta", "accepted"), tone: "ok" },
  rejected: { name: say("odrzucona", "rejected"), tone: "bad" },
  cancelled: { name: say("wycofana", "withdrawn"), tone: "" },
};
