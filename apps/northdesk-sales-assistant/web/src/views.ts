import { say } from "language";

export type View = "sales" | "backoffice" | "quality" | "scenarios" | "flow";

export const VIEWS: { id: View; name: string }[] = [
  { id: "sales", name: say("Asystent zamówień", "Order assistant") },
  { id: "backoffice", name: say("Zaplecze", "Back office") },
  { id: "quality", name: say("Jakość", "Quality") },
  { id: "scenarios", name: say("Scenariusze", "Scenarios") },
  { id: "flow", name: say("Przepływ", "Flow") },
];
